import { useCallback, useEffect, useMemo, useState } from "react";
import { imageDraftsApi, type ImageDraft } from "../../lib/media";
import { Card, ConfirmDialog, I, SectionHead, errorText, useAdmin } from "./ui";

/**
 * Upgraded product photos waiting for approval, each next to the photo it would replace.
 * Nothing changes in the store until the team confirms: all of them, only the chosen ones, or none (cancel).
 */
export function ImageDraftsSection() {
  const { toast, fail } = useAdmin();
  const [items, setItems] = useState<ImageDraft[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"all" | "cancel" | "chosen" | null>(null);
  const [viewing, setViewing] = useState<ImageDraft | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await imageDraftsApi.list()).items);
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!viewing) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setViewing(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing]);

  const groups = useMemo(() => {
    const map = new Map<number, ImageDraft[]>();
    for (const d of items ?? []) map.set(d.productId, [...(map.get(d.productId) ?? []), d]);
    return [...map.values()];
  }, [items]);

  const toggle = (id: string) =>
    setChosen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function run(kind: "all" | "cancel" | "chosen") {
    setBusy(true);
    setAsk(null);
    try {
      const ids = kind === "chosen" ? [...chosen] : undefined;
      if (kind === "cancel") {
        const r = await imageDraftsApi.cancel();
        toast(`בוטלו ${r.cancelled} טיוטות. החנות לא השתנתה`);
      } else {
        const r = await imageDraftsApi.apply(ids);
        const parts = [`${r.applied} תמונות הוחלפו`];
        if (r.skipped) parts.push(`${r.skipped} דולגו כי התמונה במוצר השתנתה`);
        if (r.failedProducts.length) parts.push(`${r.failedProducts.length} מוצרים נכשלו`);
        toast(parts.join(" · "), r.failedProducts.length > 0);
      }
      setChosen(new Set());
      setSelecting(false);
      await load();
    } catch (err) {
      fail(err);
      toast(errorText(err), true);
    } finally {
      setBusy(false);
    }
  }

  const total = items?.length ?? 0;
  const dialog = {
    all: { title: "לאשר את כל התמונות?", text: `${total} תמונות יחליפו את התמונות הקיימות בחנות. התמונות הישנות נשארות בספריית המדיה.`, label: "אישור הכול" },
    chosen: { title: "לאשר את התמונות שנבחרו?", text: `${chosen.size} תמונות יחליפו את התמונות הקיימות בחנות.`, label: "אישור הנבחרות" },
    cancel: { title: "לבטל את כל הטיוטות?", text: `${total} טיוטות יימחקו. החנות לא תשתנה והתמונות המקוריות נשארות.`, label: "ביטול הכול" },
  } as const;

  return (
    <>
      <SectionHead title="אישור תמונות מוצרים" text="תמונות חדשות שעוצבו מחדש ממתינות כאן. שום דבר לא משתנה בחנות עד שמאשרים." />
      {items === null ? <p className="adm-loading">טוענים…</p> : null}
      {items && total === 0 ? <p className="adm-loading">אין תמונות שממתינות לאישור.</p> : null}
      {total > 0 ? (
        <>
          <div className="adm-drafts-bar" role="region" aria-label="פעולות על כל התמונות">
            <button type="button" className="adm-btn primary" disabled={busy} onClick={() => setAsk("all")}>אישור כל השינויים ({total})</button>
            <button type="button" className={`adm-btn ghost${selecting ? " on" : ""}`} disabled={busy} aria-pressed={selecting} onClick={() => { setSelecting((v) => !v); setChosen(new Set()); }}>
              {selecting ? "יציאה מבחירה" : "בחירה מה לאשר"}
            </button>
            <button type="button" className="adm-btn ghost" disabled={busy} onClick={() => setAsk("cancel")}>ביטול כל השינויים</button>
          </div>
          {selecting ? (
            <div className="adm-drafts-sel">
              <span>{chosen.size} נבחרו מתוך {total}</span>
              <button type="button" className="adm-link" onClick={() => setChosen(new Set((items ?? []).map((d) => d.id)))}>בחירת הכול</button>
              <button type="button" className="adm-link" onClick={() => setChosen(new Set())}>ניקוי</button>
              <button type="button" className="adm-btn primary" disabled={busy || chosen.size === 0} onClick={() => setAsk("chosen")}>אישור הנבחרות ({chosen.size})</button>
            </div>
          ) : null}
          <Card title="לפני ואחרי" hint="לחיצה על תמונה פותחת אותה בגדול">
            <ul className="adm-drafts">
              {groups.map((list) => (
                <li key={list[0].productId} className="adm-draft-p">
                  <span className="adm-draft-n">{list[0].productName}</span>
                  {list.map((d) => (
                    <div key={d.id} className={`adm-draft${chosen.has(d.id) ? " on" : ""}`}>
                      {selecting ? (
                        <label className="adm-draft-c">
                          <input type="checkbox" checked={chosen.has(d.id)} onChange={() => toggle(d.id)} />
                          <span>לאשר תמונה {d.index + 1}</span>
                        </label>
                      ) : <span className="adm-draft-c plain">תמונה {d.index + 1}</span>}
                      <button type="button" className="adm-draft-f" onClick={() => setViewing(d)} aria-label="הגדלה">
                        <figure><img src={d.oldSrc} alt="" loading="lazy" /><figcaption>לפני</figcaption></figure>
                        <figure><img src={d.newUrl} alt="" loading="lazy" /><figcaption>אחרי</figcaption></figure>
                      </button>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}
      {ask ? <ConfirmDialog title={dialog[ask].title} text={dialog[ask].text} confirmLabel={dialog[ask].label} onConfirm={() => void run(ask)} onCancel={() => setAsk(null)} /> : null}
      {viewing ? (
        <div className="adm-modal" role="dialog" aria-modal="true" aria-label="לפני ואחרי" onClick={() => setViewing(null)}>
          <button type="button" className="adm-x" onClick={() => setViewing(null)} aria-label="סגירה">{I.close()}</button>
          <div className="adm-view adm-view2" onClick={(e) => e.stopPropagation()}>
            <figure><img src={viewing.oldSrc} alt="" /><figcaption>לפני</figcaption></figure>
            <figure><img src={viewing.newUrl} alt="" /><figcaption>אחרי</figcaption></figure>
          </div>
        </div>
      ) : null}
    </>
  );
}
