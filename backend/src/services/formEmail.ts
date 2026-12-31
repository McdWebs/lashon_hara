import { env } from "../config/env.js";

/** One Hebrew email design for everything the site's forms send to the team's inbox. */
export type InboxEmail = {
  /** What the logs call this email. The subject holds people's names, so it stays out of them. */
  label: string;
  subject: string;
  html: string;
  text: string;
  /** The person who filled in the form, so pressing "reply" answers them. */
  replyTo?: string;
};

type Payload = Record<string, unknown>;
type Row = { label: string; value: string; long?: boolean };
type Form = {
  /** What was sent, in the team's words. Also opens the subject. */
  what: string;
  /** The field that names the sender. */
  who: string;
  fields: Array<[key: string, label: string, options?: { long?: boolean; values?: Record<string, string> }]>;
  /** The admin tab that lists these. */
  admin?: { tab: string; label: string };
};

const YES_NO = { "1": "כן", true: "כן", false: "לא" };
const GENDERS = { boys: "בנים", girls: "בנות", mixed: "בנים ובנות" };
const DELIVERY = { pickup: "איסוף מנקודת Epost", courier: "שליח עד בית הספר" };

const SCHOOL_ORDER: Form = {
  what: "בקשת צמידים",
  who: "school",
  fields: [
    ["name", "איש או אשת קשר"], ["role", "תפקיד"], ["bracelets", "מספר צמידים"], ["delivery", "משלוח", { values: DELIVERY }],
    ["street", "רחוב"], ["city", "עיר"], ["students", "תלמידים"], ["staff", "אנשי צוות"], ["classes", "כיתות"], ["ages", "גילאים"],
    ["gender", "בנים/בנות", { values: GENDERS }], ["lectureInterest", "מעוניינים בהרצאה", { values: YES_NO }],
    ["distribution", "איך יחלקו את הצמידים", { long: true }], ["noLectureReason", "למה בלי הרצאה", { long: true }],
  ],
  admin: { tab: "schoolRequests", label: "לרשימת הבקשות מבתי ספר" },
};

const FORMS: Record<string, Form> = {
  school_order: SCHOOL_ORDER,
  school: {
    what: "בקשה להרצאה",
    who: "school",
    fields: [
      ["contactName", "איש או אשת קשר"], ["role", "תפקיד"], ["lecture", "ההרצאה"], ["date", "התאריך שביקשו"], ["city", "עיר"], ["audience", "הקהל"],
      ["freeBracelets", "צמידים חינם", { values: YES_NO }], ["braceletCount", "מספר צמידים"], ["notes", "הערות", { long: true }],
    ],
    admin: SCHOOL_ORDER.admin,
  },
  contact: { what: "פנייה מהאתר", who: "name", fields: [["message", "ההודעה", { long: true }]] },
  ambassador: {
    what: "הצטרפות לשגרירים",
    who: "name",
    fields: [["age", "גיל"], ["city", "עיר"], ["parentConsent", "אישור הורה", { values: YES_NO }], ["why", "למה רוצים להצטרף", { long: true }], ["note", "הערות", { long: true }]],
  },
  story: {
    what: "סיפור חדש",
    who: "name",
    fields: [["hideName", "לא להציג את השם", { values: YES_NO }], ["publish", "אישור לפרסם", { values: YES_NO }], ["story", "הסיפור", { long: true }], ["attachmentName", "שם הקובץ שבחרו"]],
    admin: { tab: "stories", label: "לסיפורים באתר" },
  },
  commitment: { what: "חתימה על ההתחייבות", who: "firstName", fields: [["consent", "אישור", { values: YES_NO }]] },
  donate: { what: "התחלת תרומה", who: "fullName", fields: [["amount", "סכום"], ["frequency", "תדירות"]] },
  newsletter: { what: "הרשמה לעדכונים", who: "name", fields: [] },
  quote: { what: "בקשה להצעת מחיר", who: "name", fields: [["message", "ההודעה", { long: true }]] },
};

/** Shown apart from the rows, or only of use to the site itself. */
const NOT_ROWS = new Set(["phone", "email", "emailNormalized", "dateIso", "braceletRequest"]);
const MAX_VALUE = 5000;

const plain = (value: unknown): string => {
  if (value === undefined || value === null) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.replace(/\r\n?/g, "\n").trim().slice(0, MAX_VALUE);
};
const oneLine = (value: unknown) => plain(value).replace(/\s+/g, " ");
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const isEmail = (text: string) => text.length <= 200 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(text);

function rowsOf(form: Form, payload: Payload): Row[] {
  const rows: Row[] = [];
  for (const [key, label, options] of form.fields) {
    const raw = plain(payload[key]);
    if (raw) rows.push({ label, value: (options?.values && Object.hasOwn(options.values, raw) && options.values[raw]) || raw, long: options?.long });
  }
  // A field this list does not know is still shown, so nothing a person wrote is lost.
  const known = new Set([form.who, ...form.fields.map(([key]) => key)]);
  for (const key of Object.keys(payload)) {
    const value = plain(payload[key]);
    if (value && !known.has(key) && !NOT_ROWS.has(key)) rows.push({ label: key, value });
  }
  return rows;
}

/** The lecture's date in Hebrew, whatever language the visitor used. */
function hebrewDate(iso: unknown): string {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const FONT = "font-family:Arial,Helvetica,sans-serif;";
const CELL = `${FONT}font-size:16px;line-height:1.5;color:#111111;text-align:right;`;

function rowHtml({ label, value, long }: Row): string {
  const text = escape(value).replace(/\n/g, "<br>");
  if (long) {
    return `<tr><td colspan="2" dir="rtl" style="${CELL}padding:14px 0;border-top:1px solid #e6e6e6;"><div style="font-size:14px;color:#666666;padding-bottom:4px;">${escape(label)}</div><div dir="auto" style="text-align:right;word-break:break-word;">${text}</div></td></tr>`;
  }
  return `<tr><td dir="rtl" width="38%" valign="top" style="${CELL}font-size:14px;line-height:24px;color:#666666;padding:10px 0 10px 12px;border-top:1px solid #e6e6e6;">${escape(label)}</td><td dir="rtl" valign="top" style="${CELL}font-weight:bold;padding:10px 0;border-top:1px solid #e6e6e6;word-break:break-word;"><bdi>${text}</bdi></td></tr>`;
}

const tableHtml = (rows: Row[]) => (rows.length ? `<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.map(rowHtml).join("")}</table>` : "");
const textRows = (rows: Row[]) => rows.map((r) => (r.long ? `${r.label}:\n${r.value}` : `${r.label}: ${r.value}`)).join("\n");

/** `notice` is what the team must know before acting on it, such as a delivery that was not paid yet. */
export function formEmail(kind: string, payload: Payload, notice?: string): InboxEmail {
  const form = FORMS[kind] ?? { what: "טופס מהאתר", who: "name", fields: [] };
  const who = oneLine(payload[form.who]).slice(0, 120);
  const phone = oneLine(payload.phone);
  const email = oneLine(payload.email);
  const dial = phone.replace(/[^\d+]/g, "");

  const lectureDate = hebrewDate(payload.dateIso);
  const rows = rowsOf(form, lectureDate ? { ...payload, date: lectureDate } : payload);
  // A lecture request can carry the bracelet request the school had already filled in.
  const extra = payload.braceletRequest;
  const bracelets = extra && typeof extra === "object" && !Array.isArray(extra)
    ? rowsOf(SCHOOL_ORDER, extra as Payload)
    : [];
  const note = [notice, plain(payload.attachmentName) ? "הקובץ עצמו לא נשלח מהאתר. אם צריך אותו, בקשו מהשולח." : ""].filter(Boolean).join(" ");
  const when = new Date().toLocaleString("he-IL", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
  const adminUrl = form.admin ? `${env.siteUrl}/admin#${form.admin.tab}` : "";
  const heading = who || "ללא שם";

  const contact = [
    phone ? { label: "טלפון", html: dial.length >= 7 ? `<a href="tel:${escape(dial)}" style="color:#c8102e;text-decoration:underline;"><span dir="ltr">${escape(phone)}</span></a>` : escape(phone) } : null,
    email ? { label: "מייל", html: isEmail(email) ? `<a href="mailto:${escape(email.replace(/[%?&#]/g, encodeURIComponent))}" style="color:#c8102e;text-decoration:underline;"><span dir="ltr">${escape(email)}</span></a>` : escape(email) } : null,
  ].filter((c) => c !== null);

  const html = `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(form.what)}</title></head>
<body dir="rtl" style="margin:0;padding:0;background:#f3f3f3;">
<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f3f3;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;">
<tr><td dir="rtl" style="${FONT}background:#111111;padding:16px 24px;font-size:18px;font-weight:bold;color:#ffffff;text-align:right;"><span style="color:#ff4a4a;">לשון הרע</span> לא מדבר אליי</td></tr>
<tr><td dir="rtl" style="${CELL}padding:26px 24px 18px;"><div style="font-size:16px;color:#444444;">${escape(form.what)}</div><div style="font-size:26px;line-height:1.25;font-weight:bold;word-break:break-word;"><bdi>${escape(heading)}</bdi></div></td></tr>
${note ? `<tr><td dir="rtl" style="padding:0 24px 18px;"><div style="${CELL}background:#fdecec;color:#a30d24;font-weight:bold;padding:12px 14px;">${escape(note)}</div></td></tr>` : ""}
${contact.length ? `<tr><td dir="rtl" style="padding:0 24px 14px;">${contact.map((c) => `<div style="${CELL}padding:3px 0;">${c.label}: ${c.html}</div>`).join("")}</td></tr>` : ""}
<tr><td dir="rtl" style="padding:0 24px 12px;">${tableHtml(rows)}</td></tr>
${bracelets.length ? `<tr><td dir="rtl" style="${CELL}padding:14px 24px 10px;font-size:19px;font-weight:bold;">בקשת הצמידים שמילאו קודם</td></tr><tr><td dir="rtl" style="padding:0 24px 12px;">${tableHtml(bracelets)}</td></tr>` : ""}
${form.admin ? `<tr><td dir="rtl" style="padding:10px 24px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#111111;padding:12px 20px;"><a href="${escape(adminUrl)}" style="${FONT}font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;">${escape(form.admin.label)}</a></td></tr></table></td></tr>` : ""}
<tr><td dir="rtl" style="${CELL}font-size:13px;color:#666666;padding:14px 24px 20px;border-top:1px solid #e6e6e6;">נשלח מהאתר ב־${escape(when)}${isEmail(email) ? ". תשובה למייל הזה תגיע ישירות לשולח." : "."}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `${form.what}: ${heading}`,
    note,
    [phone ? `טלפון: ${phone}` : "", email ? `מייל: ${email}` : ""].filter(Boolean).join("\n"),
    textRows(rows),
    bracelets.length ? `בקשת הצמידים שמילאו קודם\n${textRows(bracelets)}` : "",
    form.admin ? `${form.admin.label}: ${adminUrl}` : "",
    `נשלח מהאתר ב־${when}`,
  ].filter(Boolean).join("\n\n");

  return { label: kind, subject: who ? `${form.what}: ${who}` : form.what, html, text, replyTo: isEmail(email) ? email : undefined };
}
