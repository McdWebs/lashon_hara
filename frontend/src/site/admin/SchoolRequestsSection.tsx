import { useCallback, useEffect, useState } from "react";
import { adminSchoolRequests, type SchoolRequest } from "../../lib/schoolRequests";
import { SectionHead, Switch, useAdmin } from "./ui";

const dateText = (iso: string) => new Date(iso).toLocaleString("he-IL", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const GENDERS: Record<string, string> = { boys: "בנים", girls: "בנות", mixed: "בנים ובנות" };

function typeText(r: SchoolRequest) {
  if (r.kind === "lecture") return r.bracelets ? "הרצאה וצמידים" : "הרצאה";
  return r.lectureInterest ? "צמידים, מעוניינים גם בהרצאה" : "צמידים";
}

const DELIVERY: Record<string, string> = { pickup: "איסוף מנקודת Epost", courier: "שליח עד בית הספר" };

/** Whether the delivery was paid. `due` is what the team should notice before sending anything. */
function paymentText(r: SchoolRequest): { text: string; due: boolean } | null {
  if (r.kind === "lecture") return null;
  if (!r.orderId) return { text: "ללא תשלום משלוח", due: true };
  const order = `הזמנה ${r.orderId}`;
  if (!r.payment) return { text: `${order}: לא הצלחנו לבדוק את התשלום`, due: true };
  const { status, total } = r.payment;
  if (status === "processing" || status === "completed") return { text: `שולם ₪${Number(total)}, ${order}`, due: false };
  if (status === "refunded") return { text: `התשלום הוחזר, ${order}`, due: true };
  if (status === "cancelled") return { text: `ההזמנה בוטלה, ${order}`, due: true };
  return { text: `עדיין לא שולם, ${order}`, due: true };
}

function rows(r: SchoolRequest): Array<[string, string]> {
  const all: Array<[string, string]> = [
    ["כתובת", [r.street, r.city].filter(Boolean).join(", ")],
    ["משלוח", DELIVERY[r.delivery] ?? ""],
    ["הרצאה", r.lecture],
    ["תאריך שביקשו", r.lectureDate],
    ["קהל", r.audience],
    ["תלמידים", r.students],
    ["אנשי צוות", r.staff],
    ["כיתות", r.classes],
    ["גילאים", r.ages],
    ["בנים/בנות", GENDERS[r.gender] ?? ""],
    ["איך יחלקו", r.distribution],
    ["למה בלי הרצאה", r.noLectureReason],
    ["הערות", r.notes],
  ];
  return all.filter(([, value]) => value);
}

export function SchoolRequestsSection() {
  const { toast, fail } = useAdmin();
  const [items, setItems] = useState<SchoolRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setItems((await adminSchoolRequests.list()).items);
    } catch (err) {
      setFailed(true);
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setHandled(request: SchoolRequest, handled: boolean) {
    const put = (handledAt: string | null) => setItems((list) => list?.map((r) => (r.id === request.id ? { ...r, handledAt } : r)) ?? null);
    put(handled ? new Date().toISOString() : null);
    try {
      put((await adminSchoolRequests.setHandled(request.id, handled)).handledAt);
      toast(handled ? "הבקשה סומנה כטופלה" : "הבקשה חזרה לטיפול");
    } catch (err) {
      put(request.handledAt);
      fail(err);
    }
  }

  const all = items ?? [];
  const openCount = all.filter((r) => !r.handledAt).length;
  const visible = all.filter((r) => (filter === "open" ? !r.handledAt : filter === "done" ? r.handledAt : true));
  const counts = { open: openCount, done: all.length - openCount, all: all.length };

  return (
    <div className="adm-section">
      <SectionHead title="בקשות מבתי ספר" text="בקשות לצמידים ולהרצאות שנשלחו מהאתר. בקשת צמידים ששולם עליה משלוח מופיעה גם בעסקאות של החנות." />

      <div className="adm-seg" role="group" aria-label="סינון">
        {([["open", "לטיפול"], ["done", "טופלו"], ["all", "הכול"]] as const).map(([key, label]) => (
          <button key={key} type="button" className={filter === key ? "on" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}{items ? ` · ${counts[key]}` : ""}
          </button>
        ))}
      </div>
      {items === null && !failed ? <p className="adm-loading">טוענים…</p> : null}
      {failed ? <button type="button" className="adm-btn ghost small" onClick={() => void load()}>לנסות שוב</button> : null}
      {items && visible.length === 0 ? <p className="adm-loading">{all.length === 0 ? "עדיין לא התקבלו בקשות." : filter === "open" ? "כל הבקשות טופלו." : "אין בקשות בסינון הזה."}</p> : null}

      <ul className="adm-reqs">
        {visible.map((r) => {
          const payment = paymentText(r);
          return (
          <li key={r.id} className={`adm-sec${r.handledAt ? " done" : ""}`}>
            <header>
              <div>
                <h2>{r.school || "ללא שם בית ספר"}</h2>
                <p>{typeText(r)}</p>
                <small>{dateText(r.date)}</small>
                {payment ? <p className={`pay${payment.due ? " due" : ""}`}>{payment.text}</p> : null}
              </div>
              {r.bracelets ? <span className="qty"><b>{r.bracelets}</b><small>צמידים</small></span> : null}
            </header>
            <div className="contact">
              <b>{[r.contact, r.role].filter(Boolean).join(", ")}</b>
              {r.phone ? <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} dir="ltr">{r.phone}</a> : null}
              {r.email ? <a href={`mailto:${r.email}`} dir="ltr">{r.email}</a> : null}
            </div>
            <dl>
              {rows(r).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <footer>
              <Switch on={Boolean(r.handledAt)} onChange={(on) => void setHandled(r, on)} label="טופל" />
              {r.handledAt ? <small>סומן ב־{dateText(r.handledAt)}</small> : null}
            </footer>
          </li>
          );
        })}
      </ul>
    </div>
  );
}
