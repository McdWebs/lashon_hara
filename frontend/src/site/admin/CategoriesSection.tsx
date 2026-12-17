import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { adminCategories, type AdminCategory, type AdminProduct, type StoredConfig } from "../../lib/adminConfig";
import { decodeHtmlEntities } from "../../lib/html";
import { DEFAULT_SHOP } from "../../lib/siteConfig";
import { Dropdown } from "../Dropdown";
import { priceText } from "./ProductsSection";
import { ConfirmDialog, I, NAV, SectionHead, errorText, useAdmin } from "./ui";

const KEY = ["admin-categories-full"] as const;
const clean = (c: AdminCategory) => ({ ...c, name: decodeHtmlEntities(c.name) });

const productsKey = (id: number) => ["admin-category-products", id];

/** A category as a tile: its cover is made of its own products' photos. The photos load once the tile is on screen. */
function CategoryTile({ category, onOpen }: { category: AdminCategory; onOpen: () => void }) {
  const el = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el.current) return;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        watch.disconnect();
      }
    }, { rootMargin: "200px" });
    watch.observe(el.current);
    return () => watch.disconnect();
  }, []);
  const list = useQuery({ queryKey: productsKey(category.id), queryFn: () => adminCategories.products(category.id), enabled: seen && category.count > 0, staleTime: 5 * 60_000 });
  const photos = (list.data ?? []).flatMap((p) => (p.images[0] ? [p.images[0].src] : [])).slice(0, 4);
  const shown = photos.length >= 4 ? photos : photos.slice(0, 1);
  return (
    <button ref={el} type="button" className="adm-ctile" onClick={onOpen}>
      <span className={`cover n${shown.length}`} aria-hidden="true">
        {shown.length ? shown.map((src, i) => <img key={`${src}${i}`} src={src} alt="" loading="lazy" />) : <span className="none">{NAV.folder()}</span>}
      </span>
      <span className="t">
        <b dir="auto">{category.name}</b>
        <small>{category.count === 1 ? "מוצר אחד" : `${category.count} מוצרים`}{category.hiddenOnSite ? " · מוסתרת באתר" : ""}</small>
      </span>
    </button>
  );
}

/** A category opened up: the products in it, the categories under it, and what can be done with it. */
function CategorySheet({ category, all, tabs, onOpen, onEdit, onDelete, onClose }: { category: AdminCategory; all: AdminCategory[]; tabs: string[]; onOpen: (id: number) => void; onEdit: () => void; onDelete: () => void; onClose: () => void }) {
  const { toast, fail } = useAdmin();
  const client = useQueryClient();
  const [removing, setRemoving] = useState<AdminProduct | null>(null);
  const key = productsKey(category.id);
  const list = useQuery({ queryKey: key, queryFn: () => adminCategories.products(category.id), staleTime: 0 });
  const children = all.filter((c) => c.parent === category.id);
  const parent = all.find((c) => c.id === category.parent);

  async function remove(p: AdminProduct) {
    setRemoving(null);
    await client.cancelQueries({ queryKey: key });
    client.setQueryData<AdminProduct[]>(key, (items) => items?.filter((x) => x.id !== p.id));
    try {
      await adminCategories.removeProduct(category.id, p.id);
      toast("המוצר הורד מהקטגוריה");
      void client.invalidateQueries({ queryKey: KEY });
      void client.invalidateQueries({ queryKey: ["admin-products"] });
    } catch (err) {
      fail(err);
      void client.invalidateQueries({ queryKey: key });
    }
  }

  return (
    <>
      <div className="adm-modal adm-sheet" role="dialog" aria-modal="true" aria-label={category.name} onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <div className="adm-card adm-pform adm-csheet" onClick={(e) => e.stopPropagation()}>
          <header className="adm-pf-h">
            <div className="adm-csheet-t">
              {parent ? <button type="button" className="up" onClick={() => onOpen(parent.id)}>{I.right()}<span dir="auto">{parent.name}</span></button> : null}
              <h2 dir="auto">{category.name}</h2>
              <small>{category.count === 1 ? "מוצר אחד" : `${category.count} מוצרים`}{category.hiddenOnSite ? " · מוסתרת באתר" : ""}{tabs.length ? ` · בלשונית ${tabs.join(", ")}` : ""}</small>
            </div>
            <button type="button" className="adm-ib" onClick={onClose} aria-label="סגירה" autoFocus>{I.close()}</button>
          </header>
          <div className="adm-pf-body">
            {children.length ? (
              <div className="adm-csubs">
                {children.map((c) => (
                  <button key={c.id} type="button" onClick={() => onOpen(c.id)}><span dir="auto">{c.name}</span><b>{c.count}</b></button>
                ))}
              </div>
            ) : null}
            {list.isError ? <p className="adm-err" role="alert">{errorText(list.error)}</p> : null}
            {!list.data && !list.isError ? (
              <ul className="adm-cgoods" aria-busy="true" aria-label="טוענים מוצרים">
                {Array.from({ length: 4 }, (_, i) => <li key={i} aria-hidden="true"><span className="adm-sk ph" /><span className="adm-sk adm-sk-line" style={{ width: "70%" }} /></li>)}
              </ul>
            ) : null}
            {list.data?.length === 0 ? <p className="adm-hint adm-cnone">אין עדיין מוצרים בקטגוריה הזאת. מוסיפים אותם מתוך המוצר עצמו.</p> : null}
            {list.data?.length ? (
              <ul className="adm-cgoods">
                {list.data.map((p) => (
                  <li key={p.id}>
                    {p.images[0] ? <img className="ph" src={p.images[0].src} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true">{I.image()}</span>}
                    <b dir="auto">{decodeHtmlEntities(p.name)}</b>
                    <small><span>{priceText(p)}</span>{p.status !== "publish" ? <em>לא באתר</em> : null}{p.stockStatus === "outofstock" ? <em>אזל</em> : null}</small>
                    <button type="button" className="out" onClick={() => setRemoving(p)} aria-label={`הורדת ${decodeHtmlEntities(p.name)} מהקטגוריה`} title="הורדה מהקטגוריה">{I.close()}</button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <footer className="adm-pf-f">
            <div className="adm-csheet-f">
              <button type="button" className="adm-btn ghost" onClick={onEdit}>{I.edit()}<span>שינוי שם או מיקום</span></button>
              <button type="button" className="adm-btn ghost del" onClick={onDelete}>{I.trash()}<span>מחיקה</span></button>
            </div>
          </footer>
        </div>
      </div>
      {removing ? (
        <ConfirmDialog
          title="להוריד את המוצר מהקטגוריה?"
          text={`"${decodeHtmlEntities(removing.name)}" יוסר מ"${category.name}" ומתתי־הקטגוריות שלה. המוצר עצמו לא נמחק.`}
          confirmLabel="הורדה"
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}

/** Add or rename a category, and say which one it sits under. */
function CategoryForm({ category, all, onClose, onSaved }: { category: AdminCategory | "new"; all: AdminCategory[]; onClose: () => void; onSaved: (saved: AdminCategory, isNew: boolean) => void }) {
  const { toast, fail } = useAdmin();
  const isNew = category === "new";
  const [name, setName] = useState(isNew ? "" : decodeHtmlEntities(category.name));
  const [parent, setParent] = useState(isNew ? 0 : category.parent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // A category cannot sit under itself, so it and its own sub-categories are left out.
  const options = useMemo(() => {
    const branch = new Set(isNew ? [] : [category.id]);
    for (let size = -1; size !== branch.size; ) {
      size = branch.size;
      for (const c of all) if (branch.has(c.parent)) branch.add(c.id);
    }
    return [
      { value: "0", label: "ללא (קטגוריה ראשית)" },
      ...all.filter((c) => !branch.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, "he")).map((c) => ({ value: String(c.id), label: decodeHtmlEntities(c.name) })),
    ];
  }, [all, category, isNew]);

  async function save() {
    if (!name.trim()) return setError("צריך שם לקטגוריה.");
    setError("");
    setSaving(true);
    try {
      const body = { name: name.trim(), parent };
      const saved = isNew ? await adminCategories.create(body) : await adminCategories.update(category.id, body);
      toast(isNew ? "הקטגוריה נוספה" : "הקטגוריה נשמרה");
      onSaved(saved, isNew);
    } catch (err) {
      fail(err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label={isNew ? "קטגוריה חדשה" : "עריכת קטגוריה"} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="adm-card adm-catform">
        <div className="adm-picker-h">
          <h2>{isNew ? "קטגוריה חדשה" : "עריכת קטגוריה"}</h2>
          <button type="button" className="adm-ib" onClick={onClose} aria-label="סגירה">{I.close()}</button>
        </div>
        <div className="adm-field">
          <label htmlFor="c-name">שם הקטגוריה</label>
          <input id="c-name" className="adm-in" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} />
        </div>
        <div className="adm-field">
          <label>נמצאת תחת</label>
          <div className="adm-dd">
            <Dropdown label="נמצאת תחת" text={options.find((o) => o.value === String(parent))?.label ?? ""} value={String(parent)} options={options} onChange={(v) => setParent(Number(v))} />
          </div>
        </div>
        {error ? <p className="adm-err" role="alert">{error}</p> : null}
        <div className="adm-confirm-b">
          <button type="button" className="adm-btn primary" onClick={() => void save()} disabled={saving}>{saving ? "שומרים…" : isNew ? "הוספה" : "שמירה"}</button>
          <button type="button" className="adm-btn ghost" onClick={onClose} disabled={saving}>ביטול</button>
        </div>
      </div>
    </div>
  );
}

export function CategoriesSection({ stored }: { stored: StoredConfig }) {
  const { toast, fail } = useAdmin();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<AdminCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const list = useQuery({ queryKey: KEY, queryFn: async () => (await adminCategories.list()).items.map(clean), staleTime: 60_000 });
  const all = list.data ?? [];
  const tabs = (stored.shop ?? DEFAULT_SHOP).collections;

  /** Top-level categories, each followed by the ones under it. A search shows only what matches. */
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byName = (a: AdminCategory, b: AdminCategory) => a.name.localeCompare(b.name, "he");
    const ids = new Set(all.map((c) => c.id));
    const roots = all.filter((c) => c.parent === 0 || !ids.has(c.parent)).sort(byName);
    const out: Array<AdminCategory & { depth: number }> = [];
    const seen = new Set<number>();
    const add = (c: AdminCategory, depth: number) => {
      if (seen.has(c.id)) return;
      seen.add(c.id);
      out.push({ ...c, depth });
      for (const child of all.filter((x) => x.parent === c.id).sort(byName)) add(child, depth + 1);
    };
    for (const r of roots) add(r, 0);
    return q ? out.filter((c) => c.name.toLowerCase().includes(q)) : out;
  }, [all, search]);

  const setCache = (change: (items: AdminCategory[]) => AdminCategory[]) => client.setQueryData<AdminCategory[]>(KEY, (items) => change(items ?? []));
  // The category pickers elsewhere in the admin read the shop's own list; ask for it again next time.
  const staleOthers = () => void client.invalidateQueries({ queryKey: ["admin-categories"] });

  function saved(category: AdminCategory, isNew: boolean) {
    const fresh = clean(category);
    setCache((items) => (isNew ? [...items, fresh] : items.map((c) => (c.id === fresh.id ? { ...c, name: fresh.name, parent: fresh.parent } : c))));
    staleOthers();
    setEditing(null);
  }

  async function remove(category: AdminCategory) {
    setDeleting(null);
    const before = client.getQueryData<AdminCategory[]>(KEY);
    setCache((items) => items.filter((c) => c.id !== category.id).map((c) => (c.parent === category.id ? { ...c, parent: category.parent } : c)));
    try {
      await adminCategories.remove(category.id);
      toast("הקטגוריה נמחקה");
      staleOthers();
    } catch (err) {
      client.setQueryData(KEY, before);
      fail(err);
    }
  }

  const usedBy = (id: number) => tabs.filter((t) => t.categories.includes(id)).map((t) => t.he);
  const deleteText = (c: AdminCategory) => {
    const tabsUsing = usedBy(c.id);
    return [
      `"${c.name}" תימחק מהחנות, ואי אפשר לשחזר אותה.`,
      c.count ? `${c.count} מוצרים שהיו בה יישארו בחנות, בלי הקטגוריה הזאת.` : "",
      all.some((x) => x.parent === c.id) ? "תתי־הקטגוריות שלה יעברו לרמה שמעליה." : "",
      tabsUsing.length ? `היא משמשת בלשונית ${tabsUsing.map((n) => `"${n}"`).join(", ")} בחנות, ואחרי המחיקה הלשונית תציג פחות מוצרים.` : "",
    ].filter(Boolean).join(" ");
  };

  const opened = all.find((c) => c.id === open);
  const tiles = search.trim() ? rows : rows.filter((c) => c.depth === 0);

  return (
    <div className="adm-section">
      <SectionHead title="קטגוריות" />
      <div className="adm-cbar">
        <input className="adm-in" type="search" placeholder="חיפוש קטגוריה…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="חיפוש קטגוריה" />
        <button type="button" className="adm-btn primary" onClick={() => setEditing("new")} aria-label="קטגוריה חדשה">{I.plus()}<span>חדשה</span></button>
      </div>
      {list.isError ? <p className="adm-err" role="alert">{errorText(list.error)}</p> : null}
      {list.isLoading ? (
        <div className="adm-ctiles" aria-busy="true" aria-label="טוענים קטגוריות">
          {Array.from({ length: 6 }, (_, i) => <span key={i} className="adm-sk adm-ctile-sk" aria-hidden="true" />)}
        </div>
      ) : null}
      <div className="adm-ctiles">
        {tiles.map((c) => <CategoryTile key={c.id} category={c} onOpen={() => setOpen(c.id)} />)}
      </div>
      {list.data && tiles.length === 0 ? <p className="adm-hint">לא נמצאו קטגוריות.</p> : null}

      {opened ? (
        <CategorySheet
          key={opened.id}
          category={opened}
          all={all}
          tabs={usedBy(opened.id)}
          onOpen={setOpen}
          onEdit={() => setEditing(opened)}
          onDelete={() => setDeleting(opened)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {editing !== null ? <CategoryForm category={editing} all={all} onClose={() => setEditing(null)} onSaved={saved} /> : null}
      {deleting ? <ConfirmDialog title="למחוק את הקטגוריה?" text={deleteText(deleting)} onConfirm={() => void remove(deleting)} onCancel={() => setDeleting(null)} /> : null}
    </div>
  );
}
