import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { adminProducts, type AdminProduct, type ProductInput, type ProductList, type StoredConfig } from "../../lib/adminConfig";
import { fetchAllCategories } from "./categories";
import { MAX_PHOTO, uploadProductImage } from "../../lib/media";
import { decodeHtmlEntities } from "../../lib/html";
import { BulkEdit } from "./BulkEdit";
import { CategoryPicker } from "./ShopSection";
import { ShopOrder } from "./ShopOrder";
import { Card, ConfirmDialog, ERRORS, I, SectionHead, Switch, errorText, useAdmin } from "./ui";

const MAX_IMAGES = 30;

/** How a photo is told apart in the form: by its store id, or by its link while it has none yet. */
const keyOf = (img: { id?: number; src: string }) => (img.id ? `id:${img.id}` : `src:${img.src}`);
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const EMPTY: ProductInput = {
  name: "",
  status: "publish",
  regularPrice: "",
  salePrice: "",
  stockStatus: "instock",
  sku: "",
  shortDescription: "",
  description: "",
  categories: [],
  images: [],
};

const fromProduct = (p: AdminProduct): ProductInput => ({
  name: decodeHtmlEntities(p.name),
  regularPrice: p.regularPrice,
  salePrice: p.salePrice,
  stockStatus: p.stockStatus === "outofstock" ? "outofstock" : "instock",
  sku: p.sku,
  shortDescription: p.shortDescription,
  description: p.description,
  categories: p.categories.map((c) => c.id),
  images: p.images.map((i) => ({ id: i.id, src: i.src, alt: i.alt, hidden: Boolean(i.hidden) })),
});

const STATUS_LABEL: Record<string, string> = { publish: "מפורסם", draft: "טיוטה", private: "פרטי", pending: "ממתין", trash: "באשפה" };

export function priceText(p: AdminProduct) {
  if (p.salePrice) return <><s>₪{p.regularPrice}</s> ₪{p.salePrice}</>;
  if (p.regularPrice) return `₪${p.regularPrice}`;
  if (p.price) return p.type === "variable" ? `החל מ־₪${p.price}` : `₪${p.price}`;
  return "ללא מחיר";
}

function ProductForm({ id, onClose, onSaved }: { id: number | "new"; onClose: () => void; onSaved: (product: AdminProduct) => void }) {
  const { toast, fail } = useAdmin();
  const [draft, setDraft] = useState<ProductInput | null>(id === "new" ? EMPTY : null);
  /** The status the product came with. It is sent back only if the switch ends up somewhere else. */
  const [loadedStatus, setLoadedStatus] = useState("");
  /** Products with sizes or colours are priced per variation in the store, not here. */
  const [simple, setSimple] = useState(true);
  const [picking, setPicking] = useState(false);
  const [newImage, setNewImage] = useState("");
  const [uploading, setUploading] = useState<Array<{ key: string; preview: string; progress: number }>>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  /** The photo whose actions are showing. */
  const [sel, setSel] = useState(0);
  /** The product's options (colors, sizes), and which photo each one shows: option id to the photo's key. */
  const [variations, setVariations] = useState<NonNullable<AdminProduct["variations"]>>([]);
  const [links, setLinks] = useState<Record<number, string>>({});
  const categories = useQuery({ queryKey: ["admin-categories"], queryFn: fetchAllCategories, staleTime: 5 * 60_000 });
  const names = new Map((categories.data ?? []).map((c) => [c.id, c.name]));

  useEffect(() => {
    if (id === "new") return;
    adminProducts.get(id).then((p) => {
      setSimple(p.type === "simple");
      setLoadedStatus(p.status);
      const next = fromProduct(p);
      const options = p.variations ?? [];
      // An option can have a photo that is not in the product's own list; it is shown too, so it can be seen and moved.
      const known = new Set(next.images.map((i) => i.id));
      for (const v of options) {
        if (v.imageId && v.imageSrc && !known.has(v.imageId)) {
          known.add(v.imageId);
          next.images.push({ id: v.imageId, src: v.imageSrc, alt: "", hidden: false });
        }
      }
      setVariations(options);
      setLinks(Object.fromEntries(options.filter((v) => v.imageId).map((v) => [v.id, `id:${v.imageId}`])));
      setDraft(next);
    }).catch((err) => { fail(err); onClose(); });
  }, [id, fail, onClose]);

  if (!draft) {
    return (
      <div className="adm-modal adm-sheet" role="dialog" aria-modal="true" aria-busy="true" aria-label="טוענים מוצר">
        <div className="adm-card adm-pform" aria-hidden="true" style={{ padding: 22, gap: 18 }}>
          <span className="adm-sk adm-sk-line" style={{ width: "40%", height: 28 }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="adm-field">
              <span className="adm-sk adm-sk-line short" />
              <span className="adm-sk adm-sk-field" style={i === 4 ? { height: 110 } : undefined} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  const set = (patch: Partial<ProductInput>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const money = (text: string) => text.replace(/[^\d.]/g, "");

  /** Photos from the computer go to the image storage; the store copies them into its library when the product is saved. */
  function addFiles(files: File[]) {
    const room = Math.max(0, MAX_IMAGES - draft!.images.length - uploading.length);
    const picked = files.slice(0, room);
    setError(files.length > picked.length ? `אפשר עד ${MAX_IMAGES} תמונות למוצר.` : "");
    for (const file of picked) {
      if (!IMAGE_TYPES.includes(file.type)) { setError(ERRORS.unsupported_type); continue; }
      if (file.size > MAX_PHOTO) { setError(ERRORS.too_large); continue; }
      const key = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const preview = URL.createObjectURL(file);
      setUploading((u) => [...u, { key, preview, progress: 0 }]);
      uploadProductImage(file, (progress) => setUploading((u) => u.map((x) => (x.key === key ? { ...x, progress } : x))))
        .then((src) => setDraft((d) => (d ? { ...d, images: [...d.images, { src, alt: d.name }] } : d)))
        .catch((err) => { fail(err); setError(errorText(err)); })
        .finally(() => { URL.revokeObjectURL(preview); setUploading((u) => u.filter((x) => x.key !== key)); });
    }
  }

  function addImage() {
    const url = newImage.trim();
    if (!/^https:\/\/\S+$/.test(url)) {
      setError("קישור לתמונה צריך להתחיל ב-https.");
      return;
    }
    setError("");
    set({ images: [...draft!.images, { src: url, alt: draft!.name }] });
    setNewImage("");
  }

  async function save() {
    const d = draft!;
    if (!d.name.trim()) return setError("צריך שם למוצר.");
    if (simple && !/^\d+(\.\d{1,2})?$/.test(d.regularPrice)) return setError("צריך מחיר תקין, למשל 25 או 24.90.");
    if (simple && d.salePrice && Number(d.salePrice) >= Number(d.regularPrice)) return setError("מחיר המבצע צריך להיות נמוך מהמחיר הרגיל.");
    setError("");
    setSaving(true);
    try {
      const variationLinks = variations.flatMap<{ variationId: number; imageIndex: number | null }>((v) => {
        if (!links[v.id]) return v.imageId ? [{ variationId: v.id, imageIndex: null }] : [];
        const at = d.images.findIndex((img) => keyOf(img) === links[v.id]);
        return at >= 0 ? [{ variationId: v.id, imageIndex: at }] : [];
      });
      const body: ProductInput = { ...d, name: d.name.trim(), images: d.images.map((i) => (i.id ? { id: i.id, hidden: Boolean(i.hidden) } as ProductInput["images"][number] : { src: i.src, alt: i.alt, hidden: Boolean(i.hidden) })), variationLinks };
      const saved = id === "new" ? await adminProducts.create(body) : await adminProducts.update(id, body);
      toast(id === "new" ? "המוצר נוסף" : "המוצר נשמר");
      onSaved(saved);
    } catch (err) {
      fail(err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="adm-modal adm-sheet" role="dialog" aria-modal="true" aria-label={id === "new" ? "מוצר חדש" : "עריכת מוצר"} onKeyDown={(e) => { if (e.key === "Escape" && !picking) onClose(); }}>
      <div className="adm-card adm-pform">
        <header className="adm-pf-h">
          <h2>{id === "new" ? "מוצר חדש" : "עריכת מוצר"}</h2>
          <button type="button" className="adm-ib" onClick={onClose} aria-label="סגירה">{I.close()}</button>
        </header>

        <div className="adm-pf-body adm-pe">
          {(() => {
            const images = draft.images;
            const at = Math.min(sel, images.length - 1);
            const img = images[at];
            const mainAt = images.findIndex((x) => !x.hidden);
            const move = (to: number) => {
              const next = [...images];
              const [one] = next.splice(at, 1);
              next.splice(to, 0, one);
              set({ images: next });
              setSel(to);
            };
            const room = images.length + uploading.length < MAX_IMAGES;
            return (
              <div
                className={`adm-pe-media${dragOver ? " over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles([...e.dataTransfer.files]); }}
              >
                <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
                <div className="adm-pe-stage">
                  {img ? (
                    <>
                      <img src={img.src} alt="" className={img.hidden ? "hid" : undefined} />
                      <span className="badge">{img.hidden ? "מוסתרת באתר" : at === mainAt ? "התמונה הראשית" : `${at + 1} מתוך ${images.length}`}</span>
                    </>
                  ) : (
                    <button type="button" className="empty" onClick={() => fileInput.current?.click()}>{I.upload(34)}<b>הוספת תמונה</b><small>JPG, PNG או WebP, עד 10MB</small></button>
                  )}
                </div>
                {img ? (
                  <div className="adm-pe-acts">
                    <button type="button" onClick={() => move(0)} disabled={at === 0 || Boolean(img.hidden)}>{I.star()}<span>ראשית</span></button>
                    <button type="button" onClick={() => move(at - 1)} disabled={at === 0}>{I.right()}<span>להקדים</span></button>
                    <button type="button" onClick={() => move(at + 1)} disabled={at === images.length - 1}>{I.left()}<span>לאחר</span></button>
                    <button type="button" onClick={() => set({ images: images.map((x, j) => (j === at ? { ...x, hidden: !x.hidden } : x)) })} disabled={img.id === undefined} title={img.id === undefined ? "אפשר להסתיר אחרי השמירה" : undefined}>{img.hidden ? I.eye() : I.eyeOff()}<span>{img.hidden ? "להציג" : "להסתיר"}</span></button>
                    <button type="button" className="del" onClick={() => { set({ images: images.filter((_, j) => j !== at) }); setSel(Math.max(0, at - 1)); }}>{I.trash()}<span>מחיקה</span></button>
                  </div>
                ) : null}
                {img && variations.length > 0 ? (
                  <div className="adm-pe-opts">
                    <small>באילו אפשרויות מוצגת התמונה הזו?</small>
                    <div>
                      {variations.map((v) => {
                        const on = links[v.id] === keyOf(img);
                        return (
                          <button key={v.id} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => setLinks((l) => { const next = { ...l }; if (on) delete next[v.id]; else next[v.id] = keyOf(img); return next; })}>{v.label}</button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                <div className="adm-pe-strip">
                  {images.map((x, i) => (
                    <button key={`${x.id ?? x.src}-${i}`} type="button" className={`${i === at ? "on" : ""}${x.hidden ? " hid" : ""}`} onClick={() => setSel(i)} aria-label={`תמונה ${i + 1}`} aria-pressed={i === at}>
                      <img src={x.src} alt="" loading="lazy" />
                    </button>
                  ))}
                  {uploading.map((u) => (
                    <span key={u.key} className="up" aria-busy="true"><img src={u.preview} alt="" /><i><i style={{ width: `${Math.round(u.progress * 100)}%` }} /></i></span>
                  ))}
                  {room ? <button type="button" className="add" onClick={() => fileInput.current?.click()} aria-label="העלאת תמונות">{I.plus()}</button> : null}
                </div>
                <details className="adm-pe-link">
                  <summary>יש לי קישור לתמונה</summary>
                  <div className="adm-pimg-add">
                    <input id="p-img-url" className="adm-in" dir="ltr" placeholder="https://…" value={newImage} onChange={(e) => setNewImage(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addImage(); } }} aria-label="קישור לתמונה" />
                    <button type="button" className="adm-btn ghost" onClick={addImage} disabled={!newImage.trim()}>הוספה</button>
                  </div>
                </details>
              </div>
            );
          })()}

          <div className="adm-pe-info">
            <textarea id="p-name" className="adm-pe-name" rows={2} value={draft.name} maxLength={200} autoFocus={id === "new"} placeholder="שם המוצר" aria-label="שם המוצר" onChange={(e) => set({ name: e.target.value.replace(/\n/g, " ") })} />

            {simple ? (
              <div className="adm-pe-prices">
                <label>
                  <span>מחיר</span>
                  <span className="v"><i>₪</i><input id="p-price" inputMode="decimal" dir="ltr" placeholder="0" value={draft.regularPrice} onChange={(e) => set({ regularPrice: money(e.target.value) })} /></span>
                </label>
                <label className={draft.salePrice ? "sale" : ""}>
                  <span>במבצע</span>
                  <span className="v"><i>₪</i><input id="p-sale" inputMode="decimal" dir="ltr" placeholder="ללא" value={draft.salePrice} onChange={(e) => set({ salePrice: money(e.target.value) })} /></span>
                </label>
              </div>
            ) : <p className="adm-hint">למוצר הזה יש מידות או גרסאות, והמחירים שלהן נערכים בחנות עצמה.</p>}

            <div className="adm-pe-rows">
              <Switch on={(draft.status ?? loadedStatus) === "publish"} onChange={(on) => set({ status: on ? "publish" : loadedStatus && loadedStatus !== "publish" ? undefined : "draft" })} label={(draft.status ?? loadedStatus) === "publish" ? "מפורסם באתר" : `${STATUS_LABEL[draft.status ?? loadedStatus] ?? "טיוטה"}, לא מוצג באתר`} />
              <Switch on={draft.stockStatus === "instock"} onChange={(on) => set({ stockStatus: on ? "instock" : "outofstock" })} label={draft.stockStatus === "instock" ? "במלאי" : "אזל מהמלאי"} />
            </div>

            <div className="adm-pe-cats">
              {draft.categories.map((cid) => (
                <span key={cid} className="adm-tagc adm-tagc-x" dir="auto">
                  {decodeHtmlEntities(names.get(cid) ?? `קטגוריה ${cid}`)}
                  <button type="button" onClick={() => set({ categories: draft.categories.filter((x) => x !== cid) })} aria-label="הסרת הקטגוריה">{I.close()}</button>
                </span>
              ))}
              <button type="button" className="add" onClick={() => setPicking(true)}>{I.plus()}<span>{draft.categories.length ? "קטגוריה" : "בחירת קטגוריות"}</span></button>
            </div>

            <div className="adm-pe-text">
              <textarea id="p-short" rows={2} value={draft.shortDescription} placeholder="משפט קצר על המוצר" aria-label="תיאור קצר" onChange={(e) => set({ shortDescription: e.target.value })} />
              <textarea id="p-desc" rows={4} value={draft.description} placeholder="התיאור המלא (אפשר HTML בסיסי)" aria-label="תיאור מלא" onChange={(e) => set({ description: e.target.value })} />
            </div>

            <details className="adm-pe-link">
              <summary>מק״ט{draft.sku ? `: ${draft.sku}` : ""}</summary>
              <input id="p-sku" className="adm-in" dir="ltr" value={draft.sku} maxLength={80} aria-label="מק״ט" onChange={(e) => set({ sku: e.target.value })} />
            </details>
          </div>
        </div>

        <footer className="adm-pf-f">
          {error ? <p className="adm-err" role="alert">{error}</p> : null}
          <div className="adm-pf-fb">
            <button type="button" className="adm-btn primary" onClick={() => void save()} disabled={saving || uploading.length > 0}>{saving ? "שומרים…" : uploading.length ? "מעלים תמונות…" : id === "new" ? "הוספת המוצר" : "שמירה"}</button>
            <button type="button" className="adm-btn ghost" onClick={onClose} disabled={saving}>ביטול</button>
          </div>
        </footer>
      </div>
      {picking ? <CategoryPicker categories={categories.data ?? []} selected={draft.categories} onChange={(ids) => set({ categories: ids })} onClose={() => setPicking(false)} /> : null}
    </div>
  );
}

export function ProductsSection({ stored, onSaved }: { stored: StoredConfig; onSaved: () => void }) {
  const { toast, fail } = useAdmin();
  const client = useQueryClient();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"list" | "order">("list");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [deleting, setDeleting] = useState<AdminProduct | null>(null);
  /** Products ticked for a bulk change. Kept across pages and searches, so a group can be gathered from several. */
  const [picked, setPicked] = useState<Map<number, AdminProduct>>(new Map());
  const [bulk, setBulk] = useState(false);
  const toggle = (p: AdminProduct) => setPicked((m) => { const next = new Map(m); if (next.has(p.id)) next.delete(p.id); else next.set(p.id, p); return next; });

  useEffect(() => {
    const t = window.setTimeout(() => { setSearch(input.trim()); setPage(1); }, 350);
    return () => window.clearTimeout(t);
  }, [input]);

  const list = useQuery({ queryKey: ["admin-products", search, page], queryFn: () => adminProducts.list({ search, status: "any", page }), placeholderData: (prev) => prev });

  // The next page is fetched quietly while this one is read, so Next is usually instant.
  const nextPage = list.data && page < list.data.totalPages ? page + 1 : 0;
  useEffect(() => {
    if (nextPage) void client.prefetchQuery({ queryKey: ["admin-products", search, nextPage], queryFn: () => adminProducts.list({ search, status: "any", page: nextPage }), staleTime: 60_000 });
  }, [client, search, nextPage]);

  const goTo = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "instant" } as ScrollToOptions);
  };
  /* The store takes a second or more to answer, and its own list can lag behind. So the screen changes at once
     and the lists already loaded are edited in place instead of being fetched again. */
  const editLists = (change: (list: ProductList, key: readonly unknown[]) => ProductList) =>
    client.setQueriesData<ProductList>({ queryKey: ["admin-products"] }, (list) => (list ? change(list, []) : list));

  async function remove(p: AdminProduct) {
    setDeleting(null);
    setPicked((m) => { if (!m.has(p.id)) return m; const next = new Map(m); next.delete(p.id); return next; });
    const before = client.getQueriesData<ProductList>({ queryKey: ["admin-products"] });
    editLists((list) => (list.items.some((i) => i.id === p.id) ? { ...list, items: list.items.filter((i) => i.id !== p.id), total: Math.max(0, list.total - 1) } : { ...list, total: Math.max(0, list.total - 1) }));
    try {
      await adminProducts.remove(p.id);
      toast("המוצר הועבר לאשפה");
    } catch (err) {
      before.forEach(([key, data]) => client.setQueryData(key, data));
      fail(err);
    }
  }

  function bulkDone(updated: AdminProduct[]) {
    setBulk(false);
    setPicked(new Map());
    const byId = new Map(updated.map((p) => [p.id, p]));
    editLists((list) => ({ ...list, items: list.items.map((i) => byId.get(i.id) ?? i) }));
  }

  function saved(product: AdminProduct) {
    setEditing(null);
    const isNew = editing === "new";
    client.getQueriesData<ProductList>({ queryKey: ["admin-products"] }).forEach(([key, list]) => {
      if (!list) return;
      const [, listSearch, listPage] = key as [string, string, number];
      if (!isNew) {
        client.setQueryData<ProductList>(key, { ...list, items: list.items.map((i) => (i.id === product.id ? product : i)) });
      } else if (listSearch === "" && listPage === 1) {
        client.setQueryData<ProductList>(key, { ...list, items: [product, ...list.items].slice(0, 20), total: list.total + 1 });
      }
    });
  }

  const data = list.data;
  /** The next page or a new search is on its way: show placeholders at once instead of leaving the old rows looking frozen. */
  const waiting = list.isLoading || list.isPlaceholderData;
  const switcher = (
    <div className="adm-vsw" role="tablist" aria-label="תצוגה">
      <button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => setView("list")}>כל המוצרים</button>
      <button type="button" role="tab" aria-selected={view === "order"} className={view === "order" ? "on" : ""} onClick={() => setView("order")}>סדר בחנות</button>
    </div>
  );
  return (
    <div className="adm-section">
      <SectionHead title="מוצרים" />
      {view === "order" ? <ShopOrder stored={stored} onSaved={onSaved} switcher={switcher} /> : null}
      {view === "list" ? (
      <div className="adm-shelfwrap">
      <Card
        title={data ? `${data.total} מוצרים` : "מוצרים"}
        actions={<div className="adm-hact one">{switcher}<button type="button" className="adm-btn primary" onClick={() => setEditing("new")} aria-label="מוצר חדש">{I.plus()}<span className="adm-btn-t">מוצר חדש</span></button></div>}
      >
        <div className="adm-ptools">
          <input className="adm-in" type="search" placeholder="חיפוש מוצר…" value={input} onChange={(e) => setInput(e.target.value)} aria-label="חיפוש מוצר" />
        </div>
        {list.isError ? <p className="adm-err" role="alert">{errorText(list.error)}</p> : null}
        {waiting ? (
          <ul className="adm-rows flat adm-plist" aria-busy="true" aria-label="טוענים מוצרים">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="adm-prow" aria-hidden="true">
                <span className="adm-sk adm-sk-img" />
                <div className="adm-pinfo">
                  <span className="adm-sk adm-sk-line" style={{ width: `${70 - (i % 3) * 14}%` }} />
                  <span className="adm-sk adm-sk-line short" />
                </div>
                <span className="adm-sk adm-sk-btn" />
                <span className="adm-sk adm-sk-btn" />
              </li>
            ))}
          </ul>
        ) : null}
        {data && data.items.length > 0 && !waiting ? (() => {
          const all = data.items.every((p) => picked.has(p.id));
          return (
            <label className={`adm-pick adm-pick-all${all ? " on" : ""}`}>
              <input type="checkbox" checked={all} onChange={() => setPicked((m) => { const next = new Map(m); data.items.forEach((p) => (all ? next.delete(p.id) : next.set(p.id, p))); return next; })} />
              <span className="adm-cb" aria-hidden="true">{I.check()}</span>
              <span>בחירת כל המוצרים בעמוד</span>
            </label>
          );
        })() : null}
        <ul className="adm-rows flat adm-plist" hidden={waiting}>
          {data?.items.map((p) => (
            <li key={p.id} className={`adm-prow${picked.has(p.id) ? " picked" : ""}`}>
              <label className={`adm-pick${picked.has(p.id) ? " on" : ""}`}>
                <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p)} aria-label={`בחירת ${decodeHtmlEntities(p.name)}`} />
                <span className="adm-cb" aria-hidden="true">{I.check()}</span>
              </label>
              {p.images[0] ? <img src={p.images[0].src} alt="" loading="lazy" /> : <span className="adm-pnoimg" aria-hidden="true">{I.image()}</span>}
              <div className="adm-pinfo">
                <button type="button" className="adm-plink" dir="auto" onClick={() => setEditing(p.id)}>{decodeHtmlEntities(p.name)}</button>
                <small>
                  <span className="price">{priceText(p)}</span>
                  {p.status !== "publish" ? <span className="st">{STATUS_LABEL[p.status] ?? p.status}</span> : null}
                  {p.stockStatus === "outofstock" ? <span className="st out">אזל מהמלאי</span> : null}
                </small>
              </div>
              <span className="adm-acc-a">
                <button type="button" className="adm-ib" onClick={() => setEditing(p.id)} aria-label={`עריכת ${p.name}`}>{I.edit()}</button>
                <button type="button" className="adm-ib danger" onClick={() => setDeleting(p)} aria-label={`מחיקת ${p.name}`}>{I.trash()}</button>
              </span>
            </li>
          ))}
          {data && data.items.length === 0 ? <li className="adm-hint">לא נמצאו מוצרים.</li> : null}
        </ul>
        {data && data.totalPages > 1 ? (
          <div className="adm-pager">
            <button type="button" className="adm-btn ghost small" disabled={page <= 1 || waiting} onClick={() => goTo(page - 1)}>הקודם</button>
            <span>עמוד {page} מתוך {data.totalPages}</span>
            <button type="button" className="adm-btn ghost small" disabled={page >= data.totalPages || waiting} onClick={() => goTo(page + 1)}>הבא</button>
          </div>
        ) : null}
      </Card>
      </div>
      ) : null}
      {view === "list" && picked.size > 0 ? (
        <div className="adm-save adm-bulkbar" role="region" aria-label="פעולות על המוצרים שנבחרו">
          <span>{picked.size === 1 ? "מוצר אחד נבחר" : `${picked.size} מוצרים נבחרו`}</span>
          <div className="adm-save-b">
            <button type="button" className="adm-btn ghost" onClick={() => setPicked(new Map())}>ניקוי</button>
            <button type="button" className="adm-btn primary" onClick={() => setBulk(true)}>{I.edit()}<span>עריכה מרובה</span></button>
          </div>
        </div>
      ) : null}

      {bulk ? <BulkEdit products={[...picked.values()]} onClose={() => setBulk(false)} onDone={bulkDone} /> : null}
      {editing !== null ? <ProductForm id={editing} onClose={() => setEditing(null)} onSaved={saved} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="למחוק את המוצר?"
          text={`"${decodeHtmlEntities(deleting.name)}" יוסר מהאתר ויועבר לאשפה בחנות, משם אפשר לשחזר אותו.`}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
