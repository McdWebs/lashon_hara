import { useCallback, useEffect, useState } from "react";
import { adminStories, type AdminStory } from "../../lib/stories";
import { ConfirmDialog, I, SectionHead, Switch, useAdmin } from "./ui";

const dateText = (iso: string) => new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" });

export function StoriesSection() {
  const { toast, fail } = useAdmin();
  const [items, setItems] = useState<AdminStory[] | null>(null);
  const [filter, setFilter] = useState<"all" | "shown" | "hidden">("all");
  const [deleting, setDeleting] = useState<AdminStory | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await adminStories.list()).items);
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setShown(story: AdminStory, shown: boolean) {
    setItems((list) => list?.map((s) => (s.id === story.id ? { ...s, shown } : s)) ?? null);
    try {
      await adminStories.show(story.id, shown);
      toast(shown ? "הסיפור יוצג באתר" : "הסיפור הוסתר");
    } catch (err) {
      setItems((list) => list?.map((s) => (s.id === story.id ? { ...s, shown: !shown } : s)) ?? null);
      fail(err);
    }
  }

  async function remove(story: AdminStory) {
    setDeleting(null);
    try {
      await adminStories.remove(story.id);
      setItems((list) => list?.filter((s) => s.id !== story.id) ?? null);
      toast("הסיפור נמחק");
    } catch (err) {
      fail(err);
    }
  }

  const visible = (items ?? []).filter((s) => (filter === "shown" ? s.shown : filter === "hidden" ? !s.shown : true));
  const shownCount = (items ?? []).filter((s) => s.shown).length;

  return (
    <div className="adm-section">
      <SectionHead title="סיפורים" text="מה ששלחו לכם. אתם בוחרים מה מוצג. את העמוד עצמו פותחים ב״חסמים״." />

      <div className="adm-seg" role="group" aria-label="סינון">
        {([["all", "הכול"], ["shown", "באתר"], ["hidden", "לא באתר"]] as const).map(([key, label]) => (
          <button key={key} type="button" className={filter === key ? "on" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}{key === "shown" && items ? ` · ${shownCount}` : ""}
          </button>
        ))}
      </div>
      {items === null ? <p className="adm-loading">טוענים…</p> : null}
      {items && visible.length === 0 ? <p className="adm-loading">{items.length === 0 ? "עדיין לא התקבלו סיפורים." : "אין סיפורים בסינון הזה."}</p> : null}
      <ul className="adm-msgs">
        {visible.map((s) => (
          <li key={s.id} className={s.shown ? "shown" : ""}>
            <header>
              <span className="av" aria-hidden="true">{(s.name || "?").trim().charAt(0)}</span>
              <span className="who">
                <b>{s.name || "ללא שם"}</b>
                <small>{dateText(s.date)}{s.hideName ? " · ביקשו לא להציג את השם" : ""}</small>
              </span>
            </header>
            <div className="bubble">
              <p>{s.story}</p>
              {s.attachmentName ? <small>צורף קובץ: {s.attachmentName} (הקובץ עצמו לא נשמר באתר)</small> : null}
            </div>
            {!s.consent ? <p className="warn">לא אישרו פרסום</p> : null}
            <footer>
              <Switch on={s.shown} onChange={(on) => void setShown(s, on)} label={s.shown ? "מוצג באתר" : "להציג באתר"} />
              <button type="button" className="adm-ib danger" onClick={() => setDeleting(s)} aria-label="מחיקת הסיפור">{I.trash()}</button>
            </footer>
          </li>
        ))}
      </ul>

      {deleting ? <ConfirmDialog title="למחוק את הסיפור?" text="הסיפור יימחק לצמיתות ולא ניתן יהיה לשחזר אותו." onConfirm={() => void remove(deleting)} onCancel={() => setDeleting(null)} /> : null}
    </div>
  );
}
