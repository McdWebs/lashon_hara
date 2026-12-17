import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { adminConfig, type AdminProduct, type StoredConfig } from "../../lib/adminConfig";
import { fetchProductsByIds } from "../../lib/catalog";
import { decodeHtmlEntities } from "../../lib/html";
import { DEFAULT_NEW_COLLECTION, DEFAULT_SHOP, type NewCollectionConfig } from "../../lib/siteConfig";
import { Dropdown } from "../Dropdown";
import { ProductPicker } from "./ProductPicker";
import { ConfirmDialog, I, SaveBar, SectionHead, errorText, moveItem, same, useAdmin } from "./ui";

const MAX = 8;

/** The block on the home page that shows the new products: its title, and which products it shows. */
export function NewCollectionSection({ stored, onSaved }: { stored: StoredConfig | null; onSaved: () => void }) {
  const { toast, fail } = useAdmin();
  const custom = Boolean(stored?.newCollection);
  const saved: NewCollectionConfig = { ...(stored?.newCollection ?? DEFAULT_NEW_COLLECTION), products: stored?.newCollection?.products ?? [] };
  const [draft, setDraft] = useState<NewCollectionConfig>(saved);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  /** What was just picked, so a row can show its name before the saved list has been read back. */
  const [fresh, setFresh] = useState<Map<number, AdminProduct>>(new Map());

  const ids = draft.products ?? [];
  const current = useQuery({ queryKey: ["admin-nc-products", saved.products?.join(",")], queryFn: () => fetchProductsByIds(saved.products ?? []), enabled: (saved.products ?? []).length > 0, staleTime: 60_000 });
  const info = (id: number) => {
    const f = fresh.get(id);
    if (f) return { name: f.name, img: f.images[0]?.src };
    const c = current.data?.items.find((p) => p.id === id);
    return c ? { name: c.name, img: c.images[0]?.src } : { name: `מוצר ${id}`, img: undefined };
  };

  const collections = (stored?.shop ?? DEFAULT_SHOP).collections.filter((c) => c.key !== "all");
  const sourceOptions = [{ value: "", label: "המוצרים החדשים ביותר בחנות" }, ...collections.map((c) => ({ value: c.key, label: c.he }))];
  const dirty = !same(draft, saved);
  const valid = draft.he.trim() !== "" && draft.en.trim() !== "";

  async function save() {
    setError("");
    setSaving(true);
    try {
      const { products, ...rest } = draft;
      await adminConfig.save("newCollection", { ...rest, he: draft.he.trim(), en: draft.en.trim(), ...(products && products.length ? { products } : {}) });
      toast("הקולקציה החדשה נשמרה");
      onSaved();
    } catch (err) {
      fail(err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setResetting(false);
    try {
      await adminConfig.reset("newCollection");
      setDraft({ ...DEFAULT_NEW_COLLECTION, products: [] });
      toast("חזרנו להגדרה המקורית");
      onSaved();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <div className="adm-section">
      <SectionHead title="הקולקציה החדשה" text="כך זה בעמוד הבית. נוגעים בכותרת כדי לשנות אותה, ובפלוס כדי לבחור מוצרים." onReset={custom ? () => setResetting(true) : undefined} resetText="חזרה להגדרה המקורית" />

      <section className="adm-home">
        <input id="nc-he" className="adm-home-t" value={draft.he} maxLength={60} placeholder="הכותרת" aria-label="הכותרת בעברית" onChange={(e) => setDraft({ ...draft, he: e.target.value })} />
        <input id="nc-en" className="adm-home-en" dir="ltr" value={draft.en} maxLength={60} placeholder="Title in English" aria-label="הכותרת באנגלית" onChange={(e) => setDraft({ ...draft, en: e.target.value })} />
        <ol className="adm-slots">
          {ids.map((id, i) => {
            const m = info(id);
            return (
              <li key={id} className="full">
                {m.img ? <img src={m.img} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true">{I.image()}</span>}
                <b dir="auto">{decodeHtmlEntities(m.name)}</b>
                <span className="acts">
                  <button type="button" className="adm-ib" disabled={i === 0} onClick={() => setDraft((d) => ({ ...d, products: moveItem(ids, i, -1) }))} aria-label="להקדים">{I.right()}</button>
                  <button type="button" className="adm-ib" disabled={i === ids.length - 1} onClick={() => setDraft((d) => ({ ...d, products: moveItem(ids, i, 1) }))} aria-label="לאחר">{I.left()}</button>
                  <button type="button" className="adm-ib danger" onClick={() => setDraft((d) => ({ ...d, products: ids.filter((x) => x !== id) }))} aria-label="הסרה">{I.close()}</button>
                </span>
              </li>
            );
          })}
          {Array.from({ length: MAX - ids.length }, (_, i) => (
            <li key={`empty${i}`} className="empty">
              <button type="button" onClick={() => setPicking(true)} aria-label="בחירת מוצר">{I.plus()}</button>
            </li>
          ))}
        </ol>
        {ids.length ? (
          <p className="adm-hint">המוצרים שבחרתם. כדי שהאתר יבחר לבד, מסירים את כולם.</p>
        ) : (
          <div className="adm-field">
            <label>כל עוד לא בחרתם, האתר מציג</label>
            <div className="adm-dd">
              <Dropdown
                label="מה מוצג אוטומטית"
                text={sourceOptions.find((o) => o.value === draft.source)?.label ?? sourceOptions[0].label}
                value={draft.source}
                options={sourceOptions}
                onChange={(v) => setDraft({ ...draft, source: v })}
              />
            </div>
          </div>
        )}
        {error ? <p className="adm-err" role="alert">{error}</p> : null}
      </section>

      <SaveBar dirty={dirty && valid} saving={saving} onSave={() => void save()} onDiscard={() => { setDraft(saved); setError(""); }} />
      {picking ? (
        <ProductPicker
          selected={ids}
          max={MAX}
          onChange={(next, products) => { setDraft((d) => ({ ...d, products: next })); setFresh((m) => { const n = new Map(m); products.forEach((p) => n.set(p.id, p)); return n; }); }}
          onClose={() => setPicking(false)}
        />
      ) : null}
      {resetting ? <ConfirmDialog title="לחזור להגדרה המקורית?" text="הכותרת והקטגוריה יחזרו למה שהיה באתר מההתחלה." confirmLabel="חזרה" onConfirm={() => void reset()} onCancel={() => setResetting(false)} /> : null}
    </div>
  );
}
