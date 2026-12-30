import { createContext, useContext, type ReactNode } from "react";

export const ERRORS: Record<string, string> = {
  wrong_password: "הסיסמה שגויה.",
  too_many_attempts: "יותר מדי ניסיונות. נסו שוב בעוד רבע שעה.",
  storage_not_configured: "האחסון עדיין לא מחובר.",
  unsupported_type: "סוג הקובץ לא נתמך.",
  too_large: "הקובץ גדול מדי.",
  upload_failed: "ההעלאה נכשלה. נסו שוב.",
  unauthorized: "פג תוקף הכניסה. יש להיכנס מחדש.",
  invalid_payload: "חלק מהפרטים לא תקינים. בדקו את השדות ונסו שוב.",
  database_unavailable: "מסד הנתונים לא זמין כרגע.",
  calendar_url_invalid: "הקישור ליומן לא תקין. צריך קישור https ציבורי.",
  calendar_unreachable: "לא הצלחנו לקרוא את היומן. בדקו את הקישור.",
  store_read_only: "מפתח ה-API של החנות הוא לקריאה בלבד. צריך מפתח עם הרשאת קריאה/כתיבה.",
  store_unauthorized: "החנות לא אישרה את הבקשה. בדקו את מפתח ה-API.",
  store_unavailable: "החנות לא זמינה כרגע. נסו שוב עוד רגע.",
  category_exists: "כבר יש קטגוריה בשם הזה.",
  last_category: "זו הקטגוריה היחידה של המוצר. הוסיפו אותו קודם לקטגוריה אחרת, ואז אפשר להוריד אותו מכאן.",
  product_not_found: "המוצר לא נמצא.",
  calendar_too_large: "קובץ היומן גדול מדי.",
};

export const errorText = (err: unknown) => ERRORS[err instanceof Error ? err.message : ""] ?? "משהו השתבש. נסו שוב.";

/* ---------- icons ---------- */
export function Ico({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export const I = {
  upload: (size?: number) => <Ico size={size}><path d="M12 16V5" /><path d="M7 10l5-5 5 5" /><path d="M5 19h14" /></Ico>,
  trash: () => <Ico><path d="M5 7h14" /><path d="M9 7V5h6v2" /><path d="M7 7l1 12h8l1-12" /></Ico>,
  close: () => <Ico><path d="M6 6l12 12" /><path d="M18 6L6 18" /></Ico>,
  play: () => <Ico size={22}><path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" /></Ico>,
  image: () => <Ico size={16}><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M5 17l5-5 4 4 2-2 3 3" /></Ico>,
  video: () => <Ico size={16}><rect x="3.5" y="6" width="12" height="12" rx="2" /><path d="M15.5 10.5l5-3v9l-5-3" /></Ico>,
  right: () => <Ico><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></Ico>,
  left: () => <Ico><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></Ico>,
  up: () => <Ico><path d="M12 19V5" /><path d="M6 11l6-6 6 6" /></Ico>,
  down: () => <Ico><path d="M12 5v14" /><path d="M6 13l6 6 6-6" /></Ico>,
  plus: () => <Ico><path d="M12 5v14" /><path d="M5 12h14" /></Ico>,
  ext: () => <Ico size={18}><path d="M14 5h5v5" /><path d="M19 5l-8 8" /><path d="M18 14v5H5V6h5" /></Ico>,
  edit: () => <Ico><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></Ico>,
  grip: () => <Ico size={18}><circle cx="9" cy="6" r="1.2" fill="currentColor" /><circle cx="15" cy="6" r="1.2" fill="currentColor" /><circle cx="9" cy="12" r="1.2" fill="currentColor" /><circle cx="15" cy="12" r="1.2" fill="currentColor" /><circle cx="9" cy="18" r="1.2" fill="currentColor" /><circle cx="15" cy="18" r="1.2" fill="currentColor" /></Ico>,
  calendar: () => <Ico size={20}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16" /><path d="M8.5 3.5v4" /><path d="M15.5 3.5v4" /></Ico>,
  star: () => <Ico size={18}><path d="M12 4.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7L12 4.5z" /></Ico>,
  eyeOff: () => <Ico><path d="M3 3l18 18" /><path d="M10.6 6a8.6 8.6 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a15 15 0 0 1-3 3.6" /><path d="M6.3 7.3A15 15 0 0 0 2.5 12S6 18.1 12 18.1a8.7 8.7 0 0 0 3.5-.8" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Ico>,
  eye: () => <Ico><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></Ico>,
  check: () => <Ico size={16}><path d="M5 12.5l4.5 4.5L19 7.5" /></Ico>,
  chevron: () => <Ico size={18}><path d="M6 9l6 6 6-6" /></Ico>,
};

/** Icons of the tabs and of the rows inside them. */
export const NAV = {
  chart: () => <Ico size={22}><path d="M5 20v-7" /><path d="M12 20V4" /><path d="M19 20v-11" /></Ico>,
  bag: () => <Ico size={22}><path d="M5.5 8h13l-1 12h-11l-1-12z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></Ico>,
  mic: () => <Ico size={22}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" /><path d="M12 18v2.5" /></Ico>,
  globe: () => <Ico size={22}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17" /><path d="M12 3.5c5 5 5 12 0 17-5-5-5-12 0-17z" /></Ico>,
  school: () => <Ico size={22}><path d="M2.5 9.500L12 5l9.500 4.500L12 14 2.500 9.500z" /><path d="M6.500 11.500v5c3 2.500 8 2.500 11 0v-5" /><path d="M21.500 9.500v5" /></Ico>,
  tag: () => <Ico size={22}><path d="M4 12.5V4h8.5l7.5 7.5-8.5 8.5L4 12.5z" /><circle cx="8.5" cy="8.5" r="1.2" /></Ico>,
  folder: () => <Ico size={22}><path d="M3.5 6.5h6l2 2h9v10h-17v-12z" /></Ico>,
  sliders: () => <Ico size={22}><path d="M4 7h9" /><path d="M17 7h3" /><circle cx="15" cy="7" r="2" /><path d="M4 17h3" /><path d="M11 17h9" /><circle cx="9" cy="17" r="2" /></Ico>,
  spark: () => <Ico size={22}><path d="M12 3.5c1 5 3.5 7.5 8.5 8.5-5 1-7.5 3.5-8.5 8.5-1-5-3.5-7.5-8.5-8.5 5-1 7.5-3.5 8.5-8.5z" /></Ico>,
  calendar: () => <Ico size={22}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16" /><path d="M8.5 3.5v4" /><path d="M15.5 3.5v4" /></Ico>,
  photo: () => <Ico size={22}><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M5 17l5-5 4 4 2-2 3 3" /></Ico>,
  people: () => <Ico size={22}><circle cx="9" cy="8.5" r="3.5" /><path d="M3 19.5c.6-3.3 3-5 6-5s5.400 1.700 6 5" /><path d="M15.500 5.300a3.500 3.500 0 0 1 0 6.400" /><path d="M17.500 14.800c2 .600 3.200 2.200 3.500 4.700" /></Ico>,
  quote: () => <Ico size={22}><path d="M4.5 5h15v11h-8l-4.500 3.500V16H4.500V5z" /><path d="M8.5 9h7" /><path d="M8.5 12h4.500" /></Ico>,
  hash: () => <Ico size={22}><path d="M9.5 4l-2 16" /><path d="M16.500 4l-2 16" /><path d="M5 9h15" /><path d="M4 15h15" /></Ico>,
  lock: () => <Ico size={22}><rect x="5" y="10.500" width="14" height="9.500" rx="2.500" /><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500" /></Ico>,
  exit: () => <Ico size={22}><path d="M10 4.500H5v15h5" /><path d="M14.500 8l4 4-4 4" /><path d="M9 12h9.500" /></Ico>,
};

export function Brand() {
  return (
    <span className="adm-brand">
      <img src="/images/site/logo.svg" alt="לשון הרע לא מדבר אליי" width="194" height="26" />
    </span>
  );
}

/* ---------- shared: toasts and errors ---------- */
export type AdminTools = {
  toast: (text: string, bad?: boolean) => void;
  /** Shows the error, or sends the person back to the sign-in when the session ended. */
  fail: (err: unknown) => void;
};

export const AdminContext = createContext<AdminTools>({ toast: () => undefined, fail: () => undefined });
export const useAdmin = () => useContext(AdminContext);

/* ---------- shared building blocks ---------- */
export function Card({ title, hint, children, actions }: { title: string; hint?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="adm-sec">
      <header className="adm-sec-h">
        <div>
          <h2>{title}</h2>
          {hint ? <p>{hint}</p> : null}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** Appears once something has been changed: save, or go back to what was saved. */
export function SaveBar({ dirty, saving, onSave, onDiscard }: { dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }) {
  if (!dirty) return null;
  return (
    <div className="adm-save" role="region" aria-label="שמירת שינויים">
      <span>יש שינויים שלא נשמרו</span>
      <span className="adm-save-b">
        <button type="button" className="adm-btn ghost" onClick={onDiscard} disabled={saving}>ביטול</button>
        <button type="button" className="adm-btn primary" onClick={onSave} disabled={saving}>{saving ? "שומרים…" : "שמירה"}</button>
      </span>
    </div>
  );
}

export function SectionHead({ title, text, onReset, resetText }: { title: string; text?: string; onReset?: () => void; resetText?: string }) {
  return (
    <div className="adm-head">
      <h1>{title}</h1>
      {text ? <p>{text}</p> : null}
      {onReset ? <button type="button" className="adm-reset" onClick={onReset}>{resetText ?? "חזרה להגדרות המקוריות"}</button> : null}
    </div>
  );
}

/** A switch with a visible label. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`adm-sw${on ? " on" : ""}`} onClick={() => onChange(!on)}>
      <span className="adm-sw-t" aria-hidden="true"><i /></span>
      <span>{label}</span>
    </button>
  );
}

export function moveItem<T>(list: T[], index: number, by: number): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ConfirmDialog({ title, text, confirmLabel = "מחיקה", onConfirm, onCancel }: { title: string; text: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="adm-modal" role="alertdialog" aria-modal="true" aria-label={title} onClick={onCancel} onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
      <div className="adm-card adm-confirm" onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <p>{text}</p>
        <div className="adm-confirm-b">
          <button type="button" className="adm-btn danger" onClick={onConfirm}>{confirmLabel}</button>
          <button type="button" className="adm-btn ghost" onClick={onCancel} autoFocus>ביטול</button>
        </div>
      </div>
    </div>
  );
}
