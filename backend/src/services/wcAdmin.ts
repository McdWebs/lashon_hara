import { env } from "../config/env.js";
import { isHiddenCategory } from "./categoryDedup.js";
import { isHiddenProduct } from "./woocommerce.js";

/** The store's own (write) API. Needs a WooCommerce key with Read/Write permission. */
const auth = () => Buffer.from(`${process.env.WC_CONSUMER_KEY ?? ""}:${process.env.WC_CONSUMER_SECRET ?? ""}`).toString("base64");

export class WcAdminError extends Error {
  constructor(public code: string, public status = 502) {
    super(code);
  }
}

type Raw = Record<string, any>;

export async function wc(path: string, init: RequestInit = {}) {
  const res = await fetch(`${env.wcOrigin}/wp-json/wc/v3${path}`, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "lashon-hara-bff", Authorization: `Basic ${auth()}` },
  });
  const data = (await res.json().catch(() => ({}))) as Raw;
  if (!res.ok) {
    const code = String(data.code ?? "");
    if (res.status === 401 || res.status === 403) {
      // Reading works with any key; these codes mean the key cannot change products.
      throw new WcAdminError(/cannot_(create|edit|delete|batch)|authentication_error/.test(code) ? "store_read_only" : "store_unauthorized", 502);
    }
    if (res.status === 404) throw new WcAdminError("product_not_found", 404);
    if (res.status === 400) throw new WcAdminError(code === "term_exists" ? "category_exists" : "invalid_payload", 400);
    throw new WcAdminError("store_unavailable", 502);
  }
  return { data, headers: res.headers };
}

/** What the admin list and form need from a product. */
function adminProduct(p: Raw) {
  return {
    id: p.id as number,
    name: String(p.name ?? ""),
    status: String(p.status ?? "publish"),
    type: String(p.type ?? "simple"),
    sku: String(p.sku ?? ""),
    regularPrice: String(p.regular_price ?? ""),
    salePrice: String(p.sale_price ?? ""),
    /** What the store charges now. For a product with sizes or colours this is the only price on the product itself. */
    price: String(p.price ?? ""),
    stockStatus: String(p.stock_status ?? "instock"),
    shortDescription: String(p.short_description ?? ""),
    description: String(p.description ?? ""),
    categories: ((p.categories as Raw[]) ?? []).map((c) => ({ id: c.id as number, name: String(c.name ?? "") })),
    images: ((p.images as Raw[]) ?? []).map((i) => ({ id: i.id as number, src: String(i.src ?? ""), alt: String(i.alt ?? "") })),
    link: String(p.permalink ?? ""),
    /** False for products the store keeps out of its catalogue, or this site hides on purpose. */
    onSite: p.catalog_visibility !== "hidden" && !isHiddenProduct(p.id),
  };
}
export type AdminProduct = ReturnType<typeof adminProduct>;

export async function adminListProducts(query: { search?: string; status?: string; page: number; perPage: number }) {
  const params = new URLSearchParams({ per_page: String(query.perPage), page: String(query.page), status: query.status || "any", orderby: "date", order: "desc" });
  if (query.search) params.set("search", query.search);
  const { data, headers } = await wc(`/products?${params}`);
  return {
    items: (data as unknown as Raw[]).map(adminProduct),
    total: Number(headers.get("x-wp-total") ?? 0),
    totalPages: Number(headers.get("x-wp-totalpages") ?? 1),
  };
}

export async function adminGetProduct(id: string) {
  return adminProduct((await wc(`/products/${encodeURIComponent(id)}`)).data);
}

/** The fields the form can change, in the shape the store expects. */
export type ProductInput = {
  name: string;
  /** Left out on an edit that does not touch it, so a private product stays private. */
  status?: "publish" | "draft";
  regularPrice: string;
  salePrice: string;
  stockStatus: "instock" | "outofstock";
  sku: string;
  shortDescription: string;
  description: string;
  categories: number[];
  images: Array<{ id?: number; src?: string; alt?: string }>;
};

function toStore(input: ProductInput) {
  return {
    name: input.name,
    ...(input.status ? { status: input.status } : {}),
    // Left out when empty so a product priced per variation keeps its prices.
    ...(input.regularPrice ? { regular_price: input.regularPrice, sale_price: input.salePrice } : {}),
    stock_status: input.stockStatus,
    sku: input.sku,
    short_description: input.shortDescription,
    description: input.description,
    categories: input.categories.map((id) => ({ id })),
    // Photos already in the store keep their id; a new link is fetched by the store.
    images: input.images.map((i) => (i.id ? { id: i.id } : { src: i.src, alt: i.alt ?? "" })),
  };
}

/**
 * A product saved with no category is put by WooCommerce into the store's default category (a real shop
 * category), so taking it out of that one would undo itself. Such a product goes to the general category instead.
 */
const GENERAL_CATEGORY = "כללי";

async function neverEmpty(ids: number[], leaving: Set<number> = new Set()) {
  if (ids.length) return ids;
  const general = (await adminListCategories()).find((c) => c.name.trim() === GENERAL_CATEGORY);
  if (general && leaving.has(general.id)) throw new WcAdminError("last_category", 400);
  if (general) return [general.id];
  return [(await adminCreateCategory({ name: GENERAL_CATEGORY, parent: 0 })).id];
}

export async function adminCreateProduct(input: ProductInput) {
  const categories = await neverEmpty(input.categories);
  return adminProduct((await wc("/products", { method: "POST", body: JSON.stringify({ type: "simple", ...toStore({ ...input, categories }) }) })).data);
}

export async function adminUpdateProduct(id: string, input: ProductInput) {
  const categories = await neverEmpty(input.categories);
  return adminProduct((await wc(`/products/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(toStore({ ...input, categories })) })).data);
}

export type AdminVariation = { id: number; label: string; imageId: number; imageSrc: string };

/** The options of a variable product (each color or size) with the photo each one has now. The label names only the attributes the variation fixes. */
export async function adminVariations(productId: string | number): Promise<AdminVariation[]> {
  const { data } = await wc(`/products/${encodeURIComponent(String(productId))}/variations?per_page=100`);
  return (data as unknown as Raw[]).map((v) => {
    const label = ((v.attributes as Raw[]) ?? []).map((a) => String(a.option ?? "")).filter(Boolean).join(" / ");
    return { id: Number(v.id), label: label || `#${v.id}`, imageId: Number((v.image as Raw | undefined)?.id ?? 0), imageSrc: String((v.image as Raw | undefined)?.src ?? "") };
  });
}

/** Gives one option (variation) its photo, which must already be in the store's library. With no photo (null) the option is left without one: the store clears it when it is sent an empty image. */
export async function adminSetVariationImage(productId: string | number, variationId: number, imageId: number | null) {
  await wc(`/products/${encodeURIComponent(String(productId))}/variations/${variationId}`, { method: "PUT", body: JSON.stringify({ image: imageId ? { id: imageId } : {} }) });
}

/** The photo of each variation (for example each color of a cap), by variation id. One request for all of them; empty when the store cannot say. */
export async function adminVariationImages(productId: string | number): Promise<Map<number, { id: number; src: string }>> {
  try {
    const { data } = await wc(`/products/${encodeURIComponent(String(productId))}/variations?per_page=100`);
    const found = new Map<number, { id: number; src: string }>();
    for (const v of data as unknown as Raw[]) {
      const imageId = Number((v.image as Raw | undefined)?.id ?? 0);
      if (imageId > 0) found.set(Number(v.id), { id: imageId, src: String((v.image as Raw).src ?? "") });
    }
    return found;
  } catch {
    return new Map();
  }
}

export type BulkChange = {
  addCategories: number[];
  removeCategories: number[];
  status?: "publish" | "draft";
  stockStatus?: "instock" | "outofstock";
};

/**
 * One change applied to many products at once (for example, put them all in a category). Each product's own
 * categories are read first, so adding or removing one keeps the others. The store takes up to 100 per request.
 */
export async function adminBulkUpdate(ids: number[], change: BulkChange) {
  const updated: AdminProduct[] = [];
  const failed: number[] = [];
  // Looked up once, however many products are left without a category.
  let fallback: Promise<number[]> | null = null;
  const general = () => (fallback ??= neverEmpty([], new Set(change.removeCategories)));
  for (let at = 0; at < ids.length; at += 100) {
    const chunk = ids.slice(at, at + 100);
    const { data } = await wc(`/products?${new URLSearchParams({ include: chunk.join(","), per_page: "100", status: "any" })}`);
    const update = await Promise.all((data as unknown as Raw[]).map(async (p) => {
      const now = ((p.categories as Raw[]) ?? []).map((c) => Number(c.id));
      let next = [...new Set([...now, ...change.addCategories])].filter((id) => !change.removeCategories.includes(id));
      if (!next.length && change.removeCategories.length) next = await general();
      return {
        id: p.id as number,
        ...(change.addCategories.length || change.removeCategories.length ? { categories: next.map((id) => ({ id })) } : {}),
        ...(change.status ? { status: change.status } : {}),
        ...(change.stockStatus ? { stock_status: change.stockStatus } : {}),
      };
    }));
    const found = new Set(update.map((u) => u.id));
    failed.push(...chunk.filter((id) => !found.has(id)));
    if (update.length === 0) continue;
    const result = (await wc("/products/batch", { method: "POST", body: JSON.stringify({ update }) })).data;
    for (const p of (result.update as Raw[]) ?? []) {
      if (p.error || !p.id) failed.push(Number(p.id) || 0);
      else updated.push(adminProduct(p));
    }
  }
  return { updated, failed: failed.filter(Boolean) };
}

/** To the store's trash, where it can still be restored. */
export async function adminTrashProduct(id: string) {
  await wc(`/products/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------- categories ---------- */

function adminCategory(c: Raw) {
  return {
    id: c.id as number,
    name: String(c.name ?? ""),
    parent: Number(c.parent ?? 0),
    count: Number(c.count ?? 0),
    /** Kept out of the shop's lists on purpose (old duplicates and seasonal ones). */
    hiddenOnSite: isHiddenCategory(c.id as number),
  };
}
export type AdminCategory = ReturnType<typeof adminCategory>;

/**
 * Which categories each published product is in, sub-categories resolved up to their parents. Read from the full API:
 * the public one returns some products with no categories at all, and its own category filter follows an outdated tree.
 * `direct` is what each product is tagged with itself, the most specific category first.
 */
export async function categoryMembership() {
  const categories = await adminListCategories();
  const parents = new Map(categories.map((c) => [c.id, c.parent]));
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const depth = (id: number) => {
    let d = 0;
    for (let at = parents.get(id) ?? 0; at && d < 10; at = parents.get(at) ?? 0) d += 1;
    return d;
  };
  const membership = new Map<number, Set<number>>();
  const direct = new Map<number, Array<{ id: number; name: string; slug: string }>>();
  for (let page = 1, pages = 1; page <= pages && page <= 30; page += 1) {
    const { data, headers } = await wc(`/products?status=publish&per_page=100&page=${page}&_fields=id,categories`);
    for (const p of data as unknown as Array<{ id: number; categories: Array<{ id: number }> }>) {
      const ids = new Set<number>();
      for (const c of p.categories ?? []) for (let id = c.id; id && !ids.has(id); id = parents.get(id) ?? 0) ids.add(id);
      membership.set(p.id, ids);
      direct.set(p.id, (p.categories ?? []).map((c) => ({ id: c.id, name: names.get(c.id) ?? "", slug: "" })).sort((a, b) => depth(b.id) - depth(a.id)));
    }
    pages = Number(headers.get("x-wp-totalpages") ?? 1);
  }
  return { membership, direct };
}

/** A category and everything under it, from the tree as it is now (the store's own category filter follows an outdated one). */
async function categoryBranch(id: number) {
  const all = await adminListCategories();
  const branch = new Set([id]);
  for (let size = 0; size !== branch.size; ) {
    size = branch.size;
    for (const c of all) if (branch.has(c.parent)) branch.add(c.id);
  }
  return branch;
}

/* The category view filters the whole product list, so the list is read once (short fields, pages in parallel) and shared by every category opened in the next minute. */
let productRows: { at: number; value: Promise<Array<ReturnType<typeof adminProduct>>> } | null = null;

export function forgetAdminProductRows() {
  productRows = null;
}

function allProductRows() {
  if (productRows && Date.now() - productRows.at < 60_000) return productRows.value;
  const load = async (page: number) =>
    wc(`/products?status=any&per_page=100&page=${page}&orderby=date&order=desc&_fields=id,name,status,type,sku,regular_price,sale_price,price,stock_status,categories,images,catalog_visibility,permalink`);
  const value = (async () => {
    const first = await load(1);
    const pages = Math.min(30, Number(first.headers.get("x-wp-totalpages") ?? 1));
    const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => load(i + 2)));
    return [first, ...rest].flatMap((r) => (r.data as unknown as Raw[]).map(adminProduct));
  })();
  const entry = { at: Date.now(), value };
  productRows = entry;
  value.catch(() => {
    if (productRows === entry) productRows = null;
  });
  return value;
}

/** Every product tagged with the category or one of its sub-categories, drafts included. */
export async function adminCategoryProducts(id: number) {
  const [branch, rows] = await Promise.all([categoryBranch(id), allProductRows()]);
  return rows.filter((p) => p.categories.some((c: { id: number }) => branch.has(c.id)));
}

/** Takes a product out of the category, including out of its sub-categories. Its other categories stay. */
export async function adminRemoveFromCategory(id: number, productId: number) {
  const branch = await categoryBranch(id);
  const product = await adminGetProduct(String(productId));
  const keep = product.categories.filter((c: { id: number }) => !branch.has(c.id)).map((c: { id: number }) => ({ id: c.id }));
  if (keep.length === product.categories.length) return;
  const next = await neverEmpty(keep.map((c) => c.id), branch);
  await wc(`/products/${productId}`, { method: "PUT", body: JSON.stringify({ categories: next.map((c) => ({ id: c })) }) });
}

/** The categories with how many products each really holds, sub-categories included: the number that opens under it. The store's own count follows its outdated tree. */
export async function adminListCategoriesCounted() {
  const [all, rows] = await Promise.all([adminListCategories(), allProductRows()]);
  const parents = new Map(all.map((c) => [c.id, c.parent]));
  const counts = new Map<number, number>();
  for (const p of rows) {
    const ids = new Set<number>();
    for (const c of p.categories) for (let id = c.id; id && !ids.has(id); id = parents.get(id) ?? 0) ids.add(id);
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return all.map((c) => ({ ...c, count: counts.get(c.id) ?? 0 }));
}

export async function adminListCategories() {
  const all: AdminCategory[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const { data, headers } = await wc(`/products/categories?per_page=100&page=${page}`);
    all.push(...(data as unknown as Raw[]).map(adminCategory));
    if (page >= Number(headers.get("x-wp-totalpages") ?? 1)) break;
  }
  return all;
}

export async function adminCreateCategory(input: { name: string; parent: number }) {
  return adminCategory((await wc("/products/categories", { method: "POST", body: JSON.stringify(input) })).data);
}

export async function adminUpdateCategory(id: string, input: { name: string; parent: number }) {
  return adminCategory((await wc(`/products/categories/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) })).data);
}

/** Categories have no trash: this removes it for good. The products in it stay, without it. */
export async function adminDeleteCategory(id: string) {
  await wc(`/products/categories/${encodeURIComponent(id)}?force=true`, { method: "DELETE" });
}

/** The orders created since a moment, newest first, for the statistics. Up to 1000. */
export async function adminListOrders(afterIso: string) {
  const all: Raw[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data, headers } = await wc(`/orders?after=${encodeURIComponent(afterIso)}&per_page=100&page=${page}&orderby=date&order=desc`);
    all.push(...(data as unknown as Raw[]));
    if (page >= Number(headers.get("x-wp-totalpages") ?? 1)) break;
  }
  return all;
}
