import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { adminConfig, type StoredConfig } from "../../lib/adminConfig";
import { fetchAllCategories, type PickableCategory } from "./categories";
import { DEFAULT_SHOP, SORT_CATALOG, priceLabel, type PriceRange, type ShopCollection, type ShopConfig } from "../../lib/siteConfig";
import { Card, ConfirmDialog, I, SaveBar, SectionHead, Switch, errorText, moveItem, same, useAdmin } from "./ui";

/** The home page tiles open these tabs, so they can be edited but not removed. */
const LINKED_FROM_HOME = new Set(["bracelets", "clothing", "sport", "special"]);

const newKey = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;

export function CategoryPicker({ selected, onChange, onClose, categories }: { selected: number[]; onChange: (ids: number[]) => void; onClose: () => void; categories: PickableCategory[] }) {
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => !q || c.name.toLowerCase().includes(q) || String(c.id) === q).sort((a, b) => a.name.localeCompare(b.name, "he"));
  }, [categories, search]);

  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label="בחירת קטגוריות" onClick={onClose}>
      <div className="adm-card adm-picker" onClick={(e) => e.stopPropagation()}>
        <div className="adm-picker-h">
          <h2>בחירת קטגוריות</h2>
          <button type="button" className="adm-ib" onClick={onClose} aria-label="סגירה">{I.close()}</button>
        </div>
        <input className="adm-in" type="search" placeholder="חיפוש קטגוריה…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="חיפוש קטגוריה" autoFocus />
        <ul className="adm-picker-l">
          {shown.map((c) => {
            const on = selected.includes(c.id);
            return (
              <li key={c.id}>
                <label className={on ? "on" : ""}>
                  <input type="checkbox" checked={on} onChange={() => onChange(on ? selected.filter((id) => id !== c.id) : [...selected, c.id])} />
                  <span className="adm-cb" aria-hidden="true">{I.check()}</span>
                  <span className="adm-picker-n" dir="auto">{c.name}</span>
                  <small>{c.count} מוצרים</small>
                </label>
              </li>
            );
          })}
          {shown.length === 0 ? <li className="adm-hint">לא נמצאו קטגוריות.</li> : null}
        </ul>
        <button type="button" className="adm-btn primary" onClick={onClose}>סיום ({selected.length} נבחרו)</button>
      </div>
    </div>
  );
}

export function ShopSection({ stored, onSaved }: { stored: StoredConfig | null; onSaved: () => void }) {
  const { toast, fail } = useAdmin();
  const custom = Boolean(stored?.shop);
  const saved: ShopConfig = stored?.shop ?? DEFAULT_SHOP;
  const [draft, setDraft] = useState<ShopConfig>(saved);
  const [picking, setPicking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ShopCollection | null>(null);
  const [resetting, setResetting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const categories = useQuery({ queryKey: ["admin-categories"], queryFn: fetchAllCategories, staleTime: 5 * 60_000 });
  const names = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c.name])), [categories.data]);
  const dirty = !same(draft, saved);

  const setCollection = (key: string, patch: Partial<ShopCollection>) =>
    setDraft((d) => ({ ...d, collections: d.collections.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const setPrice = (index: number, patch: Partial<PriceRange>) =>
    setDraft((d) => ({ ...d, prices: d.prices.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));

  /* sorts: the default stays first and always shown; the rest can be hidden or moved */
  const sortOrder = [...draft.sorts, ...SORT_CATALOG.map((s) => s.key).filter((k) => !draft.sorts.includes(k))];
  function toggleSort(key: string, on: boolean) {
    setDraft((d) => ({ ...d, sorts: on ? [...d.sorts, key] : d.sorts.filter((k) => k !== key) }));
  }
  function moveSort(key: string, by: number) {
    const shownOrder = draft.sorts;
    const i = shownOrder.indexOf(key);
    if (i < 1) return;
    const next = moveItem(shownOrder, i, by);
    if (next.indexOf("") !== 0) return;
    setDraft((d) => ({ ...d, sorts: next }));
  }

  function numberOrUndefined(text: string) {
    const clean = text.replace(/[^\d]/g, "");
    return clean === "" ? undefined : Number(clean);
  }

  async function save() {
    const problems: string[] = [];
    draft.collections.forEach((c) => {
      if (!c.he.trim() || !c.en.trim()) problems.push("לכל לשונית צריך שם בעברית ובאנגלית.");
      if (c.key !== "all" && c.categories.length === 0) problems.push(`ללשונית "${c.he || c.key}" לא נבחרו קטגוריות.`);
    });
    draft.prices.forEach((p) => {
      if (p.min === undefined && p.max === undefined) problems.push("בטווח מחירים צריך למלא לפחות ערך אחד.");
      if (p.min !== undefined && p.max !== undefined && p.min >= p.max) problems.push("בטווח מחירים, הערך הנמוך צריך להיות קטן מהגבוה.");
    });
    if (problems.length) {
      setError([...new Set(problems)].join(" "));
      return;
    }
    setError("");
    setSaving(true);
    try {
      await adminConfig.save("shop", {
        collections: draft.collections.map((c) => ({ key: c.key, he: c.he.trim(), en: c.en.trim(), categories: c.categories, ...(c.hidden ? { hidden: true } : {}) })),
        sorts: draft.sorts,
        prices: draft.prices,
      });
      toast("הגדרות החנות נשמרו");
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
      await adminConfig.reset("shop");
      setDraft(DEFAULT_SHOP);
      toast("חזרנו להגדרות המקוריות");
      onSaved();
    } catch (err) {
      fail(err);
    }
  }

  /** The tab whose details are open. A tab that was just added has no name yet, and opens by itself. */
  const [openTab, setOpenTab] = useState<string | null>(null);
  /** The price range being edited. */
  const [openPrice, setOpenPrice] = useState<number | null>(null);
  const pickingFor = draft.collections.find((c) => c.key === picking);

  return (
    <div className="adm-section adm-shopset">
      <SectionHead
        title="חנות: לשוניות, מיון ומחיר"
        text="מה מופיע בשורת הלשוניות של הקולקציה, איזו אפשרויות מיון יש, ואילו טווחי מחיר."
        onReset={custom ? () => setResetting(true) : undefined}
      />

      <Card title="לשוניות" hint="כל לשונית מציגה מוצרים מקטגוריות אחת או יותר בחנות. לשונית שאינה מוצגת בשורה עדיין נפתחת מקישור, למשל מאריחי עמוד הבית.">
        <div className="adm-mock" aria-hidden="true">
          {draft.collections.filter((c) => !c.hidden).map((c, i) => (
            <span key={c.key} className={i === 0 ? "on" : ""}>{c.he || "…"}</span>
          ))}
        </div>
        <ol className="adm-rows">
          {draft.collections.map((c, i) => {
            const isAll = c.key === "all";
            const linked = LINKED_FROM_HOME.has(c.key);
            const open = openTab === c.key || !c.he.trim();
            return (
              <li key={c.key} className={`adm-row-i adm-coll${open ? " open" : ""}${c.hidden ? " off" : ""}`}>
                <button type="button" className="adm-coll-h" aria-expanded={open} onClick={() => setOpenTab(open ? null : c.key)}>
                  <span className="adm-coll-t">
                    <b>{c.he || "לשונית חדשה"}</b>
                    <small>{isAll ? "כל המוצרים" : c.hidden ? "לא מוצגת בשורה" : c.categories.length === 1 ? "קטגוריה אחת" : c.categories.length ? `${c.categories.length} קטגוריות` : "לא נבחרו קטגוריות"}</small>
                  </span>
                  <span className="adm-coll-c">{I.chevron()}</span>
                </button>
                {open ? <div className="adm-coll-b">
                <div className="adm-row-top">
                  <div className="adm-pair">
                    <div className="adm-field">
                      <label htmlFor={`he-${c.key}`}>שם בעברית</label>
                      <input id={`he-${c.key}`} className="adm-in" value={c.he} maxLength={40} onChange={(e) => setCollection(c.key, { he: e.target.value })} />
                    </div>
                    <div className="adm-field">
                      <label htmlFor={`en-${c.key}`}>Name in English</label>
                      <input id={`en-${c.key}`} className="adm-in" dir="ltr" value={c.en} maxLength={40} onChange={(e) => setCollection(c.key, { en: e.target.value })} />
                    </div>
                  </div>
                  <span className="adm-acc-a">
                    <button type="button" className="adm-ib" disabled={i <= 1 || isAll} onClick={() => setDraft((d) => ({ ...d, collections: moveItem(d.collections, i, -1) }))} aria-label="להקדים">{I.up()}</button>
                    <button type="button" className="adm-ib" disabled={isAll || i === draft.collections.length - 1} onClick={() => setDraft((d) => ({ ...d, collections: moveItem(d.collections, i, 1) }))} aria-label="לאחר">{I.down()}</button>
                    <button type="button" className="adm-ib danger" disabled={isAll || linked} title={linked ? "אריחי עמוד הבית מקשרים ללשונית הזאת" : undefined} onClick={() => setDeleting(c)} aria-label="מחיקת הלשונית">{I.trash()}</button>
                  </span>
                </div>

                <div className="adm-row-b">
                  {isAll ? (
                    <p className="adm-hint">מציגה את כל המוצרים. הלשונית הראשונה, תמיד מוצגת.</p>
                  ) : (
                    <>
                      <div className="adm-cats">
                        {c.categories.map((id) => (
                          <span key={id} className="adm-tagc adm-tagc-x" dir="auto">
                            {names.get(id) ?? `קטגוריה ${id}`}
                            <button type="button" onClick={() => setCollection(c.key, { categories: c.categories.filter((x) => x !== id) })} aria-label={`הסרת ${names.get(id) ?? `קטגוריה ${id}`}`}>{I.close()}</button>
                          </span>
                        ))}
                        {c.categories.length === 0 ? <span className="adm-warn-t">לא נבחרו קטגוריות</span> : null}
                        <button type="button" className="adm-btn ghost small" onClick={() => setPicking(c.key)}>{I.plus()}<span>בחירת קטגוריות</span></button>
                      </div>
                      <Switch on={!c.hidden} onChange={(on) => setCollection(c.key, { hidden: !on })} label="מוצגת בשורת הלשוניות" />
                      {linked ? <small className="adm-hint">מקושרת מעמוד הבית.</small> : null}
                    </>
                  )}
                </div>
                </div> : null}
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="adm-btn ghost add"
          onClick={() => setDraft((d) => ({ ...d, collections: [...d.collections, { key: newKey(), he: "", en: "", categories: [] }] }))}
        >{I.plus()}<span>הוספת לשונית</span></button>
      </Card>

      <Card title="מיון" hint="ככה נראה התפריט ללקוחות. הראשון הוא ברירת המחדל.">
        <ul className="adm-menu">
          {draft.sorts.map((key, i) => {
            const s = SORT_CATALOG.find((x) => x.key === key);
            if (!s) return null;
            return (
              <li key={key || "default"}>
                <span className="n"><b>{s.he}</b><small dir="ltr">{s.en}</small></span>
                {key === "" ? <span className="def">ברירת מחדל</span> : (
                  <span className="acts">
                    <button type="button" disabled={i <= 1} onClick={() => moveSort(key, -1)} aria-label={`להקדים: ${s.he}`}>{I.up()}</button>
                    <button type="button" disabled={i === draft.sorts.length - 1} onClick={() => moveSort(key, 1)} aria-label={`לאחר: ${s.he}`}>{I.down()}</button>
                    <button type="button" onClick={() => toggleSort(key, false)} aria-label={`הסרה מהתפריט: ${s.he}`}>{I.close()}</button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {sortOrder.length > draft.sorts.length ? (
          <div className="adm-adds">
            {sortOrder.filter((key) => !draft.sorts.includes(key)).map((key) => (
              <button key={key} type="button" onClick={() => toggleSort(key, true)}>{I.plus()}<span>{SORT_CATALOG.find((x) => x.key === key)?.he}</span></button>
            ))}
          </div>
        ) : null}
      </Card>

      <Card title="סינון לפי מחיר" hint="הטווחים שלקוחות יכולים לבחור. נוגעים בטווח כדי לשנות אותו.">
        <div className="adm-ranges">
          {draft.prices.map((p, i) => (
            <button key={i} type="button" className={openPrice === i ? "on" : ""} aria-expanded={openPrice === i} onClick={() => setOpenPrice(openPrice === i ? null : i)}>
              {p.min === undefined && p.max === undefined ? "טווח חדש" : priceLabel(p, "he")}
            </button>
          ))}
          {draft.prices.length < 8 ? (
            <button type="button" className="add" onClick={() => { setOpenPrice(draft.prices.length); setDraft((d) => ({ ...d, prices: [...d.prices, {}] })); }} aria-label="הוספת טווח">{I.plus()}</button>
          ) : null}
        </div>
        {openPrice !== null && draft.prices[openPrice] ? (
          <div className="adm-range" key={openPrice}>
            <label>
              <span>מ־</span>
              <span className="v"><i>₪</i><input inputMode="numeric" dir="ltr" value={draft.prices[openPrice].min ?? ""} placeholder="ללא" onChange={(e) => setPrice(openPrice, { min: numberOrUndefined(e.target.value) })} /></span>
            </label>
            <label>
              <span>עד</span>
              <span className="v"><i>₪</i><input inputMode="numeric" dir="ltr" value={draft.prices[openPrice].max ?? ""} placeholder="ללא" onChange={(e) => setPrice(openPrice, { max: numberOrUndefined(e.target.value) })} /></span>
            </label>
            <div className="f">
              <button type="button" className="adm-btn ghost" onClick={() => { setDraft((d) => ({ ...d, prices: d.prices.filter((_, j) => j !== openPrice) })); setOpenPrice(null); }}>{I.trash()}<span>מחיקת הטווח</span></button>
              <button type="button" className="adm-btn ghost" onClick={() => setOpenPrice(null)}>סיום</button>
            </div>
          </div>
        ) : null}
      </Card>

      {error ? <p className="adm-err" role="alert">{error}</p> : null}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => { setDraft(saved); setError(""); }} />

      {pickingFor ? (
        categories.isError ? (
          <ConfirmDialog title="הקטגוריות לא נטענו" text="לא הצלחנו לקרוא את הקטגוריות מהחנות. נסו שוב עוד רגע." confirmLabel="סגירה" onConfirm={() => setPicking(null)} onCancel={() => setPicking(null)} />
        ) : (
          <CategoryPicker categories={categories.data ?? []} selected={pickingFor.categories} onChange={(ids) => setCollection(pickingFor.key, { categories: ids })} onClose={() => setPicking(null)} />
        )
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="למחוק את הלשונית?"
          text={`"${deleting.he || deleting.key}" תוסר מהקולקציה אחרי השמירה.`}
          onConfirm={() => { setDraft((d) => ({ ...d, collections: d.collections.filter((c) => c.key !== deleting.key) })); setDeleting(null); }}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
      {resetting ? <ConfirmDialog title="לחזור להגדרות המקוריות?" text="הלשוניות, המיון והמחירים יחזרו למה שהיה באתר מההתחלה." confirmLabel="חזרה" onConfirm={() => void reset()} onCancel={() => setResetting(false)} /> : null}
    </div>
  );
}
