import { useEffect, useMemo, useState } from "react";
import { adminConfig, type CalendarTest, type StoredConfig } from "../../lib/adminConfig";
import { DEFAULT_CALENDAR, type CalendarSettings } from "../../lib/siteConfig";
import { Card, ConfirmDialog, I, SaveBar, SectionHead, errorText, same, useAdmin } from "./ui";

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const DEFAULT: CalendarSettings = { icsUrl: "", closedWeekdays: DEFAULT_CALENDAR.closedWeekdays, monthsAhead: DEFAULT_CALENDAR.monthsAhead, blockedDates: [] };

const SHORT_DAYS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** The booking calendar as visitors will see it. Tapping a day blocks it, tapping it again frees it. */
function Month({ taken, draft, today, onToggle }: { taken: string[]; draft: CalendarSettings; today: string; onToggle: (iso: string) => void }) {
  const [offset, setOffset] = useState(0);
  const takenSet = useMemo(() => new Set(taken), [taken]);
  const base = new Date(`${today}T12:00:00`);
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  const count = new Date(y, m + 1, 0).getDate();
  const last = new Date(base.getFullYear(), base.getMonth() + draft.monthsAhead, base.getDate()).toISOString().slice(0, 10);
  const cells: Array<number | null> = [...Array.from({ length: first.getDay() }, () => null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const blocked = new Set(draft.blockedDates);

  function state(iso: string, weekday: number) {
    if (iso <= today) return "off";
    if (blocked.has(iso)) return "blocked";
    if (iso > last) return "off later";
    if (takenSet.has(iso)) return "taken";
    if (draft.closedWeekdays.includes(weekday)) return "closed";
    return "free";
  }

  return (
    <div className="adm-cal">
      <div className="adm-cal-h">
        <button type="button" onClick={() => setOffset((o) => o - 1)} disabled={offset <= 0} aria-label="החודש הקודם">{I.right()}</button>
        <b>{first.toLocaleDateString("he-IL", { month: "long", year: "numeric" })}</b>
        <button type="button" onClick={() => setOffset((o) => o + 1)} disabled={offset >= 12} aria-label="החודש הבא">{I.left()}</button>
      </div>
      <div className="adm-cal-g" key={offset}>
        {SHORT_DAYS.map((d) => <span key={d} className="adm-cal-w">{d}</span>)}
        {cells.map((day, i) => {
          if (day === null) return <span key={`e${i}`} />;
          const iso = isoOf(y, m, day);
          const st = state(iso, (first.getDay() + day - 1) % 7);
          return (
            <button key={iso} type="button" className={`adm-cal-d ${st}`} disabled={iso <= today} aria-pressed={blocked.has(iso)} aria-label={dayLabel(iso)} onClick={() => onToggle(iso)}>
              {day}
            </button>
          );
        })}
      </div>
      <ul className="adm-cal-key">
        <li><i className="free" />פנוי</li>
        {taken.length ? <li><i className="taken" />תפוס ביומן</li> : null}
        <li><i className="blocked" />חסמתם</li>
        <li><i className="closed" />יום סגור</li>
      </ul>
    </div>
  );
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("he-IL", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

export function CalendarSection({ stored, onSaved }: { stored: StoredConfig | null; onSaved: () => void }) {
  const { toast, fail } = useAdmin();
  const custom = Boolean(stored?.calendar);
  const saved: CalendarSettings = stored?.calendar ?? DEFAULT;
  const [draft, setDraft] = useState<CalendarSettings>(saved);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<CalendarTest | null>(null);
  const [testError, setTestError] = useState("");
  /** Days the connected calendar already fills, so the month shows them as taken. */
  const [taken, setTaken] = useState<string[]>([]);
  const savedUrl = saved.icsUrl;
  useEffect(() => {
    if (!savedUrl) return;
    let live = true;
    adminConfig.testCalendar(savedUrl).then((t) => { if (live) setTaken(t.days ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [savedUrl]);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");

  const dirty = !same(draft, saved);
  const set = (patch: Partial<CalendarSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const today = new Date().toISOString().slice(0, 10);

  async function check() {
    setTesting(true);
    setTest(null);
    setTestError("");
    try {
      setTest(await adminConfig.testCalendar(draft.icsUrl.trim()));
    } catch (err) {
      setTestError(errorText(err));
    } finally {
      setTesting(false);
    }
  }

  async function save() {
    setError("");
    setSaving(true);
    try {
      await adminConfig.save("calendar", { ...draft, icsUrl: draft.icsUrl.trim(), blockedDates: [...new Set(draft.blockedDates)].sort() });
      toast("היומן נשמר");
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
      await adminConfig.reset("calendar");
      setDraft(DEFAULT);
      setTest(null);
      toast("חזרנו להגדרות המקוריות");
      onSaved();
    } catch (err) {
      fail(err);
    }
  }

  function toggleDay(index: number, closed: boolean) {
    set({ closedWeekdays: closed ? [...draft.closedWeekdays, index].sort() : draft.closedWeekdays.filter((d) => d !== index) });
  }

  function toggleDate(iso: string) {
    setDraft((d) => ({ ...d, blockedDates: d.blockedDates.includes(iso) ? d.blockedDates.filter((x) => x !== iso) : [...d.blockedDates, iso].sort() }));
  }

  const upcoming = draft.blockedDates.filter((d) => d >= today);
  const past = draft.blockedDates.filter((d) => d < today);

  return (
    <div className="adm-section">
      <SectionHead
        title="יומן ותאריכים"
        text="נוגעים ביום כדי לחסום אותו, ונוגעים שוב כדי לפתוח."
        onReset={custom ? () => setResetting(true) : undefined}
      />

      <div className="adm-calgrid">
        <section className="adm-sec adm-calcard">
          <Month taken={test?.days ?? (draft.icsUrl.trim() === savedUrl ? taken : [])} draft={draft} today={today} onToggle={toggleDate} />
          {upcoming.length ? (
            <ul className="adm-chips">
              {upcoming.map((d) => (
                <li key={d}>
                  <span>{dayLabel(d)}</span>
                  <button type="button" onClick={() => toggleDate(d)} aria-label={`הסרת החסימה: ${dayLabel(d)}`}>{I.close()}</button>
                </li>
              ))}
            </ul>
          ) : null}
          {past.length ? <button type="button" className="adm-reset" onClick={() => set({ blockedDates: upcoming })}>ניקוי תאריכים שכבר עברו ({past.length})</button> : null}
        </section>

        <div className="adm-section">
          <Card title="באילו ימים בשבוע לא מרצים">
            <div className="adm-week">
              {DAYS.map((name, i) => (
                <button key={name} type="button" className={draft.closedWeekdays.includes(i) ? "on" : ""} aria-pressed={draft.closedWeekdays.includes(i)} aria-label={name} title={name} onClick={() => toggleDay(i, !draft.closedWeekdays.includes(i))}>{SHORT_DAYS[i]}</button>
              ))}
            </div>
          </Card>

          <Card title="עד כמה קדימה אפשר להזמין">
            <div className="adm-step">
              <button type="button" onClick={() => set({ monthsAhead: draft.monthsAhead - 1 })} disabled={draft.monthsAhead <= 1} aria-label="חודש פחות">−</button>
              <span aria-live="polite"><b>{draft.monthsAhead}</b>{draft.monthsAhead === 1 ? "חודש" : "חודשים"}</span>
              <button type="button" onClick={() => set({ monthsAhead: draft.monthsAhead + 1 })} disabled={draft.monthsAhead >= 12} aria-label="חודש נוסף">+</button>
            </div>
          </Card>

          <Card title={savedUrl ? "היומן מחובר" : "חיבור ליומן שלכם"} hint="ימים שיש בהם אירוע ביומן יופיעו באתר כתפוסים.">
            <div className="adm-field">
              <label htmlFor="adm-ics">קישור iCal ‎(.ics)</label>
              <input id="adm-ics" className="adm-in" dir="ltr" placeholder="https://calendar.google.com/…/basic.ics" value={draft.icsUrl} onChange={(e) => { set({ icsUrl: e.target.value }); setTest(null); setTestError(""); }} />
              <button type="button" className="adm-btn ghost" onClick={() => void check()} disabled={testing || !draft.icsUrl.trim()}>{testing ? "בודקים…" : "בדיקת החיבור"}</button>
            </div>
            {test ? <div className="adm-ok" role="status"><span><b>עובד.</b> {test.events} אירועים, {test.totalDays} ימים תפוסים. הם מסומנים בלוח.</span></div> : null}
            {testError ? <p className="adm-err" role="alert">{testError}</p> : null}
            <details className="adm-help">
              <summary>איפה מוצאים את הקישור?</summary>
              <div>
                <p><b>Google Calendar:</b> בדפדפן, לוחצים על שלוש הנקודות ליד היומן ← <i>הגדרות ושיתוף</i> ← <i>שילוב יומן</i> ← מעתיקים את <i>הכתובת הסודית בפורמט iCal</i>.</p>
                <p><b>Apple Calendar:</b> לוחצים על סמל השיתוף ליד היומן ← <i>יומן ציבורי</i> ← מעתיקים את הקישור. קישור שמתחיל ב‎-webcal מתאים גם הוא.</p>
                <p>הקישור הסודי של גוגל נותן גישה לקריאת היומן, ולכן אל תשתפו אותו עם אחרים.</p>
              </div>
            </details>
          </Card>
        </div>
      </div>

      {error ? <p className="adm-err" role="alert">{error}</p> : null}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => { setDraft(saved); setTest(null); setError(""); }} />
      {resetting ? <ConfirmDialog title="לחזור להגדרות המקוריות?" text="החיבור ליומן והתאריכים החסומים יימחקו. שישי ושבת יחזרו להיות סגורים, ויהיה אפשר להזמין שלושה חודשים קדימה." confirmLabel="חזרה" onConfirm={() => void reset()} onCancel={() => setResetting(false)} /> : null}
    </div>
  );
}
