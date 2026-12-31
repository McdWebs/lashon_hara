import { useCallback, useEffect, useState } from "react";
import { adminSchoolRequests, type SchoolRequest } from "../../lib/schoolRequests";
import { I, Ico, NAV, SectionHead, Switch, useAdmin } from "./ui";

const dateText = (iso: string) => new Date(iso).toLocaleString("he-IL", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long" });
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
  if (!r.payment) return { text: "לא הצלחנו לבדוק את התשלום", due: true };
  const { status, total } = r.payment;
  if (status === "processing" || status === "completed") return { text: `שולם ₪${Number(total)}`, due: false };
  if (status === "refunded") return { text: "התשלום הוחזר", due: true };
  if (status === "cancelled") return { text: "ההזמנה בוטלה", due: true };
  return { text: "עדיין לא שולם", due: true };
}

const filled = (all: Array<[string, string]>) => all.filter(([, value]) => value);

/** The short answers, shown as tiles. */
const facts = (r: SchoolRequest) => filled([
  ["תלמידים", r.students],
  ["אנשי צוות", r.staff],
  ["כיתות", r.classes],
  ["גילאים", r.ages],
  ["בנים/בנות", GENDERS[r.gender] ?? ""],
]);

/** Everything that needs a full line. */
const rows = (r: SchoolRequest) => filled([
  ["הרצאה", r.lecture],
  ["תאריך שביקשו", r.lectureDate],
  ["קהל", r.audience],
  ["כתובת", [r.street, r.city].filter(Boolean).join(", ")],
  ["משלוח", DELIVERY[r.delivery] ?? ""],
  ["הזמנה בחנות", r.orderId ? String(r.orderId) : ""],
  ["איך יחלקו", r.distribution],
  ["למה בלי הרצאה", r.noLectureReason],
  ["הערות", r.notes],
  ["נשלח", dateText(r.date)],
]);

const phoneIcon = <Ico><path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A16 16 0 0 1 4.500 5.500a2 2 0 0 1 2-2z" /></Ico>;
const mailIcon = <Ico><rect x="3.500" y="5.500" width="17" height="13" rx="2.500" /><path d="M4.500 7.500l7.500 5.500 7.500-5.500" /></Ico>;

function RequestCard({ request: r, open, onToggle, onHandled }: { request: SchoolRequest; open: boolean; onToggle: () => void; onHandled: (handled: boolean) => void }) {
  const payment = paymentText(r);
  const done = Boolean(r.handledAt);
  const tiles = facts(r);
  return (
    <li className={`adm-acc-i adm-req${open ? " open" : ""}${done ? " done" : ""}`}>
      <div className="adm-acc-h">
        <button type="button" className="adm-acc-t" aria-expanded={open} onClick={onToggle}>
          <span className="adm-req-q">{r.bracelets ? <><b>{r.bracelets}</b><small>צמידים</small></> : NAV.mic()}</span>
          <span className="adm-acc-n">
            <b>{r.school || "ללא שם בית ספר"}</b>
            <small>{[typeText(r), r.city, shortDate(r.date)].filter(Boolean).join(" · ")}</small>
            {payment ? <span className={`adm-pill${payment.due ? " declined" : ""}`}>{payment.text}</span> : null}
          </span>
          <span className="adm-acc-c">{I.chevron()}</span>
        </button>
      </div>

      {open ? (
        <div className="adm-acc-b">
          <div className="adm-req-who">
            <p><b>{r.contact || "ללא שם"}</b>{r.role ? <small>{r.role}</small> : null}</p>
            {r.phone ? <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} aria-label={`שיחה אל ${r.contact || r.phone}`}>{phoneIcon}<span dir="ltr">{r.phone}</span></a> : null}
            {r.email ? <a href={`mailto:${r.email}`} aria-label={`מייל אל ${r.contact || r.email}`}>{mailIcon}<span dir="ltr">{r.email}</span></a> : null}
          </div>
          {tiles.length ? <dl className="adm-req-n">{tiles.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
          <dl className="adm-req-d">{rows(r).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <footer>
            <Switch on={done} onChange={onHandled} label="טופל" />
            {r.handledAt ? <small>סומן ב־{dateText(r.handledAt)}</small> : null}
          </footer>
        </div>
      ) : null}
    </li>
  );
}

export function SchoolRequestsSection() {
  const { toast, fail } = useAdmin();
  const [items, setItems] = useState<SchoolRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [openId, setOpenId] = useState<string | null>(null);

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
      {items === null && !failed ? (
        <div className="adm-acc" role="status" aria-label="טוענים בקשות">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="adm-acc-i adm-req adm-req-sk" aria-hidden="true">
              <span className="adm-sk q" /><span className="t"><span className="adm-sk adm-sk-line" /><span className="adm-sk adm-sk-line short" /></span>
            </div>
          ))}
        </div>
      ) : null}
      {failed ? <button type="button" className="adm-btn ghost small" onClick={() => void load()}>לנסות שוב</button> : null}
      {items && visible.length === 0 ? <p className="adm-loading">{all.length === 0 ? "עדיין לא התקבלו בקשות." : filter === "open" ? "כל הבקשות טופלו." : "אין בקשות בסינון הזה."}</p> : null}

      <ul className="adm-acc">
        {visible.map((r) => (
          <RequestCard key={r.id} request={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onHandled={(on) => void setHandled(r, on)} />
        ))}
      </ul>
    </div>
  );
}
