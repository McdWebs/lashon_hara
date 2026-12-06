import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { ImageDraft } from "../models/ImageDraft.js";
import { adminGetProduct, adminSetImages, adminSetVariationImage, adminVariations, WcAdminError } from "../services/wcAdmin.js";
import { hiddenImages, hiddenSet, saveHiddenImages } from "../services/hiddenImages.js";
import { deleteObject, r2Configured } from "../services/r2.js";
import { purgeCatalog } from "./catalog.js";

/**
 * Upgraded product photos waiting for approval. A draft changes nothing in the store;
 * confirming it puts the new photo in the place of the old one. Mounted under the admin router, after it checks the login.
 */
export const adminImageDraftsRouter = Router();
adminImageDraftsRouter.use("/image-drafts", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ error: "database_unavailable" });
    return;
  }
  next();
});

type Draft = NonNullable<Awaited<ReturnType<typeof ImageDraft.findOne>>>;

const view = (d: Draft) => ({
  id: String(d._id),
  productId: d.productId,
  productName: d.productName,
  index: d.index,
  oldSrc: d.oldSrc,
  newUrl: d.newUrl,
  createdAt: d.createdAt,
});

adminImageDraftsRouter.get("/image-drafts", async (_req, res) => {
  const items = await ImageDraft.find({ status: "pending" }).sort({ productName: 1, index: 1 });
  res.json({ items: items.map(view) });
});

/** Registers an upgraded photo (already uploaded to the image storage) as a draft for one photo of a product. */
const register = z.object({
  productId: z.number().int().positive(),
  /** 0 = the product's first photo. */
  index: z.number().int().min(0).max(29),
  url: z.string().url().max(1000),
  key: z.string().max(300).default(""),
});

adminImageDraftsRouter.post("/image-drafts", async (req, res) => {
  const parsed = register.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_payload" });
    return;
  }
  const { productId, index, url, key } = parsed.data;
  try {
    const product = await adminGetProduct(String(productId));
    const old = product.images[index];
    if (!old) {
      res.status(404).json({ error: "photo_not_found" });
      return;
    }
    // One waiting draft per photo: a newer one replaces the older.
    const before = await ImageDraft.findOneAndDelete({ productId, index, status: "pending" });
    if (before?.key && before.key !== key && r2Configured()) await deleteObject(before.key).catch(() => undefined);
    const draft = await ImageDraft.create({ productId, productName: product.name, index, oldImageId: old.id, oldSrc: old.src, newUrl: url, key });
    res.json(view(draft));
  } catch (err) {
    if (err instanceof WcAdminError) res.status(err.status).json({ error: err.code });
    else {
      console.error(err);
      res.status(502).json({ error: "store_unavailable" });
    }
  }
});

/** Puts the approved photos into the store. Several photos of one product go in a single save. */
async function applyProduct(productId: number, drafts: Array<Draft>) {
  const product = await adminGetProduct(String(productId));
  const images: Array<{ id?: number; src?: string; alt?: string }> = product.images.map((i) => ({ id: i.id }));
  const done: Array<Draft> = [];
  const skipped: Array<Draft> = [];
  for (const d of drafts) {
    // Only when the photo is still where it was: if the team changed the product meanwhile, the draft is left alone.
    if (product.images[d.index]?.id === d.oldImageId) {
      images[d.index] = { src: d.newUrl, alt: product.images[d.index].alt };
      done.push(d);
    } else skipped.push(d);
  }
  if (done.length === 0) return { done, skipped };

  const saved = await adminSetImages(productId, images);

  // An option (a color) that showed the old photo shows the new one.
  const variations = await adminVariations(productId).catch(() => []);
  for (const d of done) {
    const fresh = saved.images[d.index]?.id;
    if (!fresh) continue;
    for (const v of variations.filter((x) => x.imageId === d.oldImageId)) await adminSetVariationImage(productId, v.id, fresh).catch(() => undefined);
  }

  // A photo the team had hidden stays hidden after it is replaced.
  const hidden = hiddenSet(await hiddenImages(), productId);
  if (done.some((d) => hidden.ids.has(d.oldImageId))) {
    const replacedOld = new Set(done.map((d) => d.oldImageId));
    const keep = saved.images.flatMap((img, i) => {
      const was = product.images[i]?.id;
      const stays = was !== undefined && hidden.ids.has(was) && (replacedOld.has(was) ? done.some((d) => d.index === i) : true);
      return stays && img.id !== undefined ? [{ id: img.id, src: img.src }] : [];
    });
    await saveHiddenImages(productId, keep);
  }
  return { done, skipped };
}

const pick = z.object({ ids: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(1000).optional() });

/** Confirms the chosen drafts, or all of them when no list is sent. */
adminImageDraftsRouter.post("/image-drafts/apply", async (req, res) => {
  const parsed = pick.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_payload" });
    return;
  }
  const filter = { status: "pending" as const, ...(parsed.data.ids ? { _id: { $in: parsed.data.ids } } : {}) };
  const drafts = await ImageDraft.find(filter);
  const byProduct = new Map<number, Array<Draft>>();
  for (const d of drafts) byProduct.set(d.productId, [...(byProduct.get(d.productId) ?? []), d]);

  let applied = 0;
  let skipped = 0;
  const failed: number[] = [];
  for (const [productId, list] of byProduct) {
    try {
      const r = await applyProduct(productId, list);
      if (r.done.length) await ImageDraft.updateMany({ _id: { $in: r.done.map((d) => d._id) } }, { status: "applied" });
      applied += r.done.length;
      skipped += r.skipped.length;
    } catch (err) {
      console.error(err);
      failed.push(productId);
    }
  }
  if (applied > 0) purgeCatalog();
  res.json({ applied, skipped, failedProducts: failed });
});

/** Throws the chosen drafts away, or all of them when no list is sent. The store is not touched. */
adminImageDraftsRouter.post("/image-drafts/cancel", async (req, res) => {
  const parsed = pick.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_payload" });
    return;
  }
  const filter = { status: "pending" as const, ...(parsed.data.ids ? { _id: { $in: parsed.data.ids } } : {}) };
  const drafts = await ImageDraft.find(filter);
  if (r2Configured()) await Promise.all(drafts.filter((d) => d.key).map((d) => deleteObject(d.key).catch(() => undefined)));
  await ImageDraft.updateMany({ _id: { $in: drafts.map((d) => d._id) } }, { status: "cancelled" });
  res.json({ cancelled: drafts.length });
});
