import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { adminProducts, type AdminProduct, type BulkProductChange } from "../../lib/adminConfig";
import { fetchAllCategories } from "./categories";
import { decodeHtmlEntities } from "../../lib/html";
import { CategoryPicker } from "./ShopSection";
import { I, errorText, useAdmin } from "./ui";

type Choice<T extends string> = { value: T | ""; label: string };

function Segmented<T extends string>({ label, value, choices, onChange }: { label: string; value: T | ""; choices: Choice<T>[]; onChange: (v: T | "") => void }) {
  return (
    <div className="adm-field">
      <label>{label}</label>
      <div className="adm-vsw adm-bulk-seg" role="radiogroup" aria-label={label}>
        {choices.map((c) => (
          <button key={c.value || "same"} type="button" role="radio" aria-checked={value === c.value} className={value === c.value ? "on" : ""} onClick={() => onChange(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One change for all the chosen products: add or remove categories, publish or hide, in or out of stock. Anything left on "no change" stays as it is. */
export function BulkEdit({ products, onClose, onDone }: { products: AdminProduct[]; onClose: () => void; onDone: (updated: AdminProduct[]) => void }) {
  const { toast, fail } = useAdmin();
  const categories = useQuery({ queryKey: ["admin-categories"], queryFn: fetchAllCategories, staleTime: 5 * 60_000 });
  const names = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
  const [add, setAdd] = useState<number[]>([]);
  const [remove, setRemove] = useState<number[]>([]);
  const [status, setStatus] = useState<"publish" | "draft" | "">("");
  const [stock, setStock] = useState<"instock" | "outofstock" | "">("");
  const [picking, setPicking] = useState<"add" | "remove" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  /** Only the categories the chosen products are in can be removed from them. */
  const present = new Map<number, string>();
  for (const p of products) for (const c of p.categories) present.set(c.id, c.name);
  const removable = (categories.data ?? []).filter((c) => present.has(c.id));

  const nothing = !add.length && !remove.length && !status && !stock;
  const nameOf = (id: number) => decodeHtmlEntities(names.get(id) ?? present.get(id) ?? `קטגוריה ${id}`);

  async function save() {
    if (nothing) return setError("בחרו מה לשנות.");
    setError("");
    setSaving(true);
    const change: BulkProductChange = { addCategories: add, removeCategories: remove.filter((id) => !add.includes(id)), ...(status ? { status } : {}), ...(stock ? { stockStatus: stock } : {}) };
    try {
      const result = await adminProducts.bulk({ ids: products.map((p) => p.id), ...change });
      if (result.failed.length) toast(`${result.updated.length} מוצרים עודכנו, ${result.failed.length} לא עודכנו`, true);
      else toast(result.updated.length === 1 ? "המוצר עודכן" : `${result.updated.length} מוצרים עודכנו`);
      onDone(result.updated);
    } catch (err) {
      fail(err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const chips = (ids: number[], set: (ids: number[]) => void) =>
    ids.map((id) => (
      <span key={id} className="adm-tagc adm-tagc-x" dir="auto">
        {nameOf(id)}
        <button type="button" onClick={() => set(ids.filter((x) => x !== id))} aria-label="הסרה מהרשימה">{I.close()}</button>
      </span>
    ));

  return (
    <div className="adm-modal adm-sheet" role="dialog" aria-modal="true" aria-label="עריכה מרובה" onKeyDown={(e) => { if (e.key === "Escape" && !picking) onClose(); }}>
      <div className="adm-card adm-pform adm-bulk">
        <header className="adm-pf-h">
          <h2>עריכת {products.length} מוצרים</h2>
          <button type="button" className="adm-ib" onClick={onClose} aria-label="סגירה">{I.close()}</button>
        </header>

        <div className="adm-pf-body">
          <ul className="adm-bulk-faces" aria-label="המוצרים שנבחרו">
            {products.map((p) => (
              <li key={p.id} title={decodeHtmlEntities(p.name)}>{p.images[0] ? <img src={p.images[0].src} alt={decodeHtmlEntities(p.name)} /> : <span>{I.image()}</span>}</li>
            ))}
          </ul>

          <section className="adm-pf-g">
            <h3>קטגוריות</h3>
            <div className="adm-field">
              <label>הוספה לקטגוריות</label>
              <div className="adm-cats">
                {chips(add, setAdd)}
                <button type="button" className="adm-btn ghost small" onClick={() => setPicking("add")}>{I.plus()}<span>{add.length ? "עוד קטגוריות" : "בחירת קטגוריות"}</span></button>
              </div>
              <small>הקטגוריות הקיימות של כל מוצר נשארות.</small>
            </div>
            <div className="adm-field">
              <label>הסרה מקטגוריות</label>
              <div className="adm-cats">
                {chips(remove, setRemove)}
                <button type="button" className="adm-btn ghost small" onClick={() => setPicking("remove")} disabled={!removable.length}>{I.plus()}<span>{remove.length ? "עוד קטגוריות" : "בחירת קטגוריות"}</span></button>
              </div>
            </div>
          </section>

          <section className="adm-pf-g">
            <h3>פרסום ומלאי</h3>
            <Segmented label="מצב באתר" value={status} onChange={setStatus} choices={[{ value: "", label: "ללא שינוי" }, { value: "publish", label: "מפורסם" }, { value: "draft", label: "טיוטה" }]} />
            <Segmented label="מלאי" value={stock} onChange={setStock} choices={[{ value: "", label: "ללא שינוי" }, { value: "instock", label: "במלאי" }, { value: "outofstock", label: "אזל" }]} />
          </section>

        </div>

        <footer className="adm-pf-f">
          {error ? <p className="adm-err" role="alert">{error}</p> : null}
          <div className="adm-pf-fb">
            <button type="button" className="adm-btn primary" onClick={() => void save()} disabled={saving || nothing}>{saving ? "מעדכנים…" : `עדכון ${products.length} מוצרים`}</button>
            <button type="button" className="adm-btn ghost" onClick={onClose} disabled={saving}>ביטול</button>
          </div>
        </footer>
      </div>
      {picking === "add" ? <CategoryPicker categories={categories.data ?? []} selected={add} onChange={setAdd} onClose={() => setPicking(null)} /> : null}
      {picking === "remove" ? <CategoryPicker categories={removable} selected={remove} onChange={setRemove} onClose={() => setPicking(null)} /> : null}
    </div>
  );
}
