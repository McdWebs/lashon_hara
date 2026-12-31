import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { t, Link, useNavigate } from "../i18n";
import { Dialog } from "@mui/material";
import { Check, Choice, Field, FormShell, Panel, Reveal, Toggle, useSiteForm } from "../forms";
import { useContact } from "../contact";
import { startSchoolOrder } from "../../lib/schoolOrder";
import { SchoolDeliveryField } from "../SchoolDeliveryField";
import { clearSchoolDraft, loadSchoolDraft, saveSchoolDraft } from "../schoolDraft";
import { useSiteConfig } from "../../lib/siteConfig";
import { useSlotImages } from "../../lib/siteImages";
import { Icon, Title, usePageTitle } from "../ui";

function DonateForm() {
  const { openDonate } = useContact();
  return (
    <div className="don-card">
      <p>{t("בוחרים סכום, ממלאים פרטים ומשלמים באתר מאובטח.")}</p>
      <button type="button" className="btn btn-red" onClick={openDonate}><span>{t("לתרומה")}</span><Icon.arrow /></button>
    </div>
  );
}

function AmbassadorForm() {
  const form = useSiteForm(
    {
      name: { required: true },
      age: { required: true, kind: "num" },
      city: { required: true },
      phone: { required: true, kind: "tel" },
      email: { required: true, kind: "email" },
      why: {},
      parentConsent: { required: true, kind: "check", active: (v) => Number(v.age) > 0 && Number(v.age) < 18 },
    },
    { kind: "ambassador" },
  );
  const minor = Number(form.values.age) > 0 && Number(form.values.age) < 18;
  return (
    <FormShell form={form} submitLabel={t("להצטרפות")} thanksTitle={t("ברוכים הבאים לצוות!")} thanksText={t("קיבלנו את הפרטים. שלחנו לכם מייל פתיחה.")}>
      <div className="two">
        <Field f={form.field("name")} label={t("שם")} auto="name" />
        <Field f={form.field("age")} label={t("גיל")} mode="numeric" />
      </div>
      <Field f={form.field("city")} label={t("עיר")} auto="address-level2" />
      <div className="two">
        <Field f={form.field("phone")} label={t("טלפון")} type="tel" mode="tel" auto="tel" dir="ltr" />
        <Field f={form.field("email")} label={t("כתובת מייל")} type="email" mode="email" auto="email" dir="ltr" />
      </div>
      <Field f={form.field("why")} label={t("למה תרצו להצטרף")} rows={3} />
      <Reveal open={minor}>
        <Check f={form.field("parentConsent")}>{t("אישור הורה: אני ההורה/האפוטרופוס ומאשר/ת את ההצטרפות")}</Check>
      </Reveal>
    </FormShell>
  );
}

function StoryForm() {
  const [fileName, setFileName] = useState("");
  const form = useSiteForm(
    { name: {}, hideName: {}, story: { required: true }, publish: { required: true, kind: "check" } },
    { kind: "story", toPayload: (v) => ({ ...v, attachmentName: fileName || undefined }) },
  );
  return (
    <FormShell form={form} submitLabel={t("לשליחת הסיפור")} thanksTitle={t("תודה ששיתפתם.")} thanksText={t("קיבלנו את הסיפור. הצוות יעבור עליו.")}>
      <Field f={form.field("name")} label={t("שם")} auto="name" />
      <Toggle f={form.field("hideName")}>{t("לא להציג את השם שלי")}</Toggle>
      <Field f={form.field("story")} label={t("הסיפור")} rows={6} />
      <label className="file">
        <input type="file" accept="image/*,video/*" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
        <span className="file-b"><Icon.upload /><span>{fileName || t("הוספת תמונה או סרטון (לא חובה)")}</span></span>
      </label>
      <Check f={form.field("publish")}>{t("אני מאשר/ת לפרסם את הסיפור")}</Check>
    </FormShell>
  );
}

/** The lecture video, played inside the window. */
const LECTURE_VIDEO = { src: "/videos/lecture.mp4", poster: "/videos/lecture-poster.jpg", title: "ההרצאה של לשון הרע לא מדבר אליי" };

function LectureVideo() {
  return (
    <div className="ask-v">
      <video src={LECTURE_VIDEO.src} poster={LECTURE_VIDEO.poster} controls playsInline preload="metadata" disablePictureInPicture aria-label={t(LECTURE_VIDEO.title)} />
    </div>
  );
}

/**
 * A school's bracelet request. When it is complete, a window asks whether they would like a lecture too:
 * yes takes them to the lecture calendar (nothing is sent yet), bracelets only sends the request.
 * The bracelets are free; sending goes on to the payment page, where the delivery is paid.
 */
function SchoolForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  // Schools that want only bracelets say why they do not want a lecture.
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState(false);
  // "Are you sure?" after choosing bracelets only.
  const [confirming, setConfirming] = useState(false);
  // How the request is sent: bracelets only, or with a note that they would like a lecture too.
  const interestedNow = useRef(false);
  const form = useSiteForm(
    {
      name: { required: true },
      role: { required: true },
      phone: { required: true, kind: "tel" },
      email: { required: true, kind: "email" },
      school: { required: true },
      street: { required: true },
      city: { required: true },
      classes: { required: true, kind: "num" },
      staff: { required: true, kind: "num" },
      students: { required: true, kind: "num" },
      gender: { required: true, kind: "choice" },
      ages: { required: true },
      bracelets: { required: true, kind: "num" },
      distribution: { required: true },
      delivery: { required: true, kind: "choice" },
    },
    {
      initial: { gender: "mixed", ...loadSchoolDraft()?.values },
      captcha: true,
      send: async ({ delivery, ...v }, captchaToken) => {
        const details = interestedNow.current ? { ...v, lectureInterest: true } : { ...v, noLectureReason: reason.trim() };
        try {
          const payPage = await startSchoolOrder(details, delivery, window.location.pathname, captchaToken);
          clearSchoolDraft();
          onClose();
          navigate(payPage);
        } catch (err) {
          const code = err instanceof Error ? err.message : "";
          throw new Error(code === "captcha_failed" ? t("אימות אנושי לא נטען. נסו לרענן את הדף.") : t("השליחה לא הצליחה. מה שכתבתם נשמר — נסו שוב."), { cause: err });
        }
      },
      gate: () => { setAsking(true); return true; },
    },
  );

  // What they type is kept as they go, so leaving and coming back finds it as it was.
  useEffect(() => {
    if (!form.done && Object.values(form.values).some((v) => v && v !== "mixed")) saveSchoolDraft(form.values);
  }, [form.values, form.done]);

  function lecture() {
    saveSchoolDraft(form.values, true);
    setAsking(false);
    onClose();
    navigate("/activity");
  }
  function interest() {
    interestedNow.current = true;
    setAsking(false);
    void form.submitNow();
  }
  // Bracelets only needs a reason, then one more confirmation.
  function braceletsOnly() {
    if (!reason.trim()) {
      setReasonError(true);
      document.getElementById("no-lecture-reason")?.focus();
      return;
    }
    setConfirming(true);
  }
  function confirmSend() {
    interestedNow.current = false;
    setConfirming(false);
    setAsking(false);
    void form.submitNow();
  }

  return (
    <>
      <FormShell form={form} submitLabel={t("המשך")}>
        <div className="two">
          <Field f={form.field("name")} label={t("שם מלא")} auto="name" />
          <Field f={form.field("role")} label={t("תפקיד")} />
        </div>
        <div className="two">
          <Field f={form.field("phone")} label={t("טלפון")} type="tel" mode="tel" auto="tel" dir="ltr" />
          <Field f={form.field("email")} label={t("כתובת מייל")} type="email" mode="email" auto="email" dir="ltr" />
        </div>
        <Field f={form.field("school")} label={t("שם בית הספר")} />
        <div className="two">
          <Field f={form.field("street")} label={t("רחוב")} auto="street-address" />
          <Field f={form.field("city")} label={t("עיר")} auto="address-level2" />
        </div>
        <div className="two">
          <Field f={form.field("classes")} label={t("מספר כיתות")} mode="numeric" />
          <Field f={form.field("students")} label={t("מספר תלמידים")} mode="numeric" />
        </div>
        <div className="two">
          <Field f={form.field("staff")} label={t("מספר אנשי צוות")} mode="numeric" />
          <Field f={form.field("bracelets")} label={t("מספר הצמידים המבוקש")} mode="numeric" />
        </div>
        <Choice
          f={form.field("gender")}
          label={t("בנים/בנות")}
          options={[{ value: "boys", label: t("בנים") }, { value: "girls", label: t("בנות") }, { value: "mixed", label: t("מעורב") }]}
        />
        <Field f={form.field("ages")} label={t("גילאים")} note={t("למשל: י׳–י״ב")} />
        <Field f={form.field("distribution")} label={t("איך חשבתם לחלק את הצמידים?")} rows={3} />
        <SchoolDeliveryField {...form.field("delivery")} />
      </FormShell>

      <Dialog open={asking} onClose={() => setAsking(false)} disablePortal slotProps={{ paper: { className: "ask-paper", role: "dialog", "aria-label": t("הזמנת הרצאה") } }}>
        <button className="iconbtn ask-x" onClick={() => setAsking(false)} aria-label={t("סגירה")}><Icon.close /></button>
        <h3 className="ask-h disp">{t("רגע לפני שליחה")}</h3>
        <div className="ask-g">
          <div className="ask-r">
            <p className="ask-p">{t("רוצים להזמין גם הרצאה לבית הספר?")}</p>
            <button type="button" className="btn btn-red" onClick={lecture}><span>{t("להזמין הרצאה")}</span><Icon.arrow /></button>
            <p className="ask-s">{t("נעבור ללוח ההרצאות לבחירת תאריך. הפרטים שמילאתם נשמרים ויופיעו מוכנים בבקשה להרצאה.")}</p>
            <div className="ask-or">{t("או")}</div>
            <div className="ask-b">
              <button type="button" className="btn btn-ink" onClick={interest}><span>{t("נשמח להרצאה, חזרו אלינו")}</span></button>
              <p className="ask-s">{t("נשלח את בקשת הצמידים ונסמן שאתם מעוניינים גם בהרצאה. נעבור לתשלום על המשלוח, ונחזור אליכם לתיאום תאריך.")}</p>
              <div className="ask-or">{t("או")}</div>
              <div className={`fld${reasonError ? " bad" : ""}`}>
                <label htmlFor="no-lecture-reason">{t("למה לא הרצאה?")}<span className="req" aria-hidden="true"> *</span></label>
                <textarea
                  id="no-lecture-reason"
                  rows={2}
                  value={reason}
                  aria-required="true"
                  aria-invalid={reasonError || undefined}
                  onChange={(e) => { setReason(e.target.value); if (e.target.value.trim()) setReasonError(false); }}
                />
                <span className="err" role="alert">{reasonError ? t("שדה חובה") : ""}</span>
              </div>
              <button type="button" className="btn btn-line" onClick={braceletsOnly}><span>{t("שליחת בקשת הצמידים בלי הרצאה")}</span></button>
            </div>
          </div>
          <div className="ask-vc">
            <b>{t("עדיין לא בטוחים? כך נראית הרצאה")}</b>
            <LectureVideo />
          </div>
        </div>
      </Dialog>

      <Dialog open={confirming} onClose={() => setConfirming(false)} disablePortal slotProps={{ paper: { className: "ask-paper ask-confirm", role: "alertdialog", "aria-label": t("אישור שליחה בלי הרצאה") } }}>
        <h3 className="ask-h disp">{t("בטוחים שלא רוצים הרצאה?")}</h3>
        <p className="ask-p">{t("הבקשה תישלח עם הצמידים בלבד, ונעבור לתשלום על המשלוח.")}</p>
        <button type="button" className="btn btn-ink" onClick={confirmSend}><span>{t("כן, לשלוח בלי הרצאה")}</span></button>
        <button type="button" className="btn btn-red" onClick={() => { setConfirming(false); lecture(); }}><span>{t("להזמין הרצאה")}</span><Icon.arrow /></button>
        <button type="button" className="btn btn-line" onClick={() => setConfirming(false)}><span>{t("חזרה")}</span></button>
      </Dialog>
    </>
  );
}

type PanelKey = "ambassadors" | "story" | "school";

const WAYS: Array<{ title: string; line: string; button: string; panel?: PanelKey; contact?: boolean; to?: string; image?: string; focus?: string }> = [
  { title: "להצטרף לצוות השגרירים", line: "להפיץ את המסר בקהילה, בכיתה או ברשת.", button: "להצטרפות", panel: "ambassadors", image: "join-ambassadors", focus: "50% 4%" },
  { title: "לחלק צמידים בעצמכם", line: "צמידי שגרירים מהחנות, לחלוקה בעצמכם.", button: "לצמידים", to: "/shop?collection=bracelets", image: "join-bracelets" },
  { title: "להביא את זה לבית הספר", line: "הרצאות וחלוקת צמידים לתלמידים.", button: "לבתי ספר", panel: "school", image: "join-school" },
  { title: "לשתף את הסיפור שלכם", line: "ספרו לנו איך המסר נגע בכם.", button: "לשיתוף", panel: "story", image: "join-story" },
  { title: "צרו קשר", line: "WhatsApp, מייל או טופס קצר.", button: "ליצירת קשר", contact: true, image: "join-contact", focus: "50% 55%" },
];

const PANEL_TITLES: Record<PanelKey, string> = { ambassadors: "להצטרף לשגרירים", story: "לשתף סיפור", school: "להביא את זה לבית הספר" };

export function JoinPage() {
  const img = useSlotImages();
  usePageTitle(t("הצטרפו"));
  const [params, setParams] = useSearchParams();
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const { openContact } = useContact();
  const { config } = useSiteConfig();

  // The footer's contact icon opens the contact panel directly.
  useEffect(() => {
    const wanted = params.get("panel");
    if (wanted === "story" || wanted === "ambassadors" || wanted === "school") {
      setPanel(wanted);
      setParams({}, { replace: true, preventScrollReset: true });
    }
  }, [params, setParams]);

  return (
    <div className="page-join">
      <section className="phead">
        <div className="wrap"><Title big lead={t("כל אחד יכול לקחת חלק. בחרו איך.")}>{t("הצטרפו")}</Title></div>
      </section>

      <section id="donate" className="don">
        <div className="wrap don-in">
          <div className="don-tx rv">
            <div className="don-h"><span className="don-n disp">01</span><h2 className="disp">{t("לתרום")}</h2></div>
            <p>{t("תרומה מחזקת חינוך וחלוקה חינם של צמידים לבתי ספר ולמוסדות חינוך.")}</p>
          </div>
          <div className="don-f rv"><DonateForm /></div>
        </div>
      </section>

      <section className="wrap ways" aria-label={t("עוד דרכים לקחת חלק")}>
        {WAYS.map((way, i) => (
          <article className="way rv" key={way.title} style={{ "--d": `${(i % 3) * 0.07}s` } as React.CSSProperties}>
            <div className="way-m">
              {way.image ? <img src={img(way.image) || undefined} alt="" loading="lazy" style={way.focus ? { objectPosition: way.focus } : undefined} /> : null}
              <span className="way-n disp">0{i + 2}</span>
            </div>
            <div className="way-b">
              <h3>{t(way.title)}</h3>
              <p>{t(way.line)}</p>
              {way.panel || way.contact ? (
                <button className="btn btn-ink" onClick={() => (way.contact ? openContact() : setPanel(way.panel!))}><span>{t(way.button)}</span><Icon.arrow /></button>
              ) : (
                <Link className="btn btn-ink" to={way.to!}><span>{t(way.button)}</span><Icon.arrow /></Link>
              )}
              {way.panel === "story" && config.flags.stories ? <Link className="link" to="/activity/stories"><span>{t("לקריאת סיפורים של אחרים")}</span><Icon.arrow /></Link> : null}
            </div>
          </article>
        ))}
      </section>

      <Panel open={panel !== null} onClose={() => setPanel(null)} title={panel ? t(PANEL_TITLES[panel]) : ""}>
        {panel === "ambassadors" ? <AmbassadorForm /> : null}
        {panel === "story" ? <StoryForm /> : null}
        {panel === "school" ? <SchoolForm onClose={() => setPanel(null)} /> : null}
      </Panel>
    </div>
  );
}
