import { useCallback, useEffect, useState } from "react";
import { adminStats, type Count, type LeftOrder, type Stats } from "../../lib/adminStats";
import { Card, Ico, SectionHead, useAdmin } from "./ui";

const RANGES = [
  { days: 7, label: "7 ימים" },
  { days: 30, label: "30 ימים" },
  { days: 90, label: "90 ימים" },
] as const;

const nf = new Intl.NumberFormat("he-IL");
const money = (n: number) => `${nf.format(n)} ₪`;
const dayLabel = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const COUNTRIES = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["he"], { type: "region" }) : null;
const country = (code: string) => {
  try {
    return COUNTRIES?.of(code) ?? code;
  } catch {
    return code;
  }
};
const DEVICES: Record<string, string> = { mobile: "נייד", desktop: "מחשב", tablet: "טאבלט" };
const PAGES: Record<string, string> = { "/": "דף הבית", "/shop": "החנות", "/cart": "עגלה", "/checkout": "קופה", "/order-confirmation": "אישור הזמנה", "/activity": "פעילות", "/who-we-are": "מי אנחנו", "/join": "הצטרפות", "/stories": "סיפורים", "/terms": "תקנון", other: "אחר" };
const pageLabel = (p: string) => PAGES[p] ?? (p.startsWith("/shop/product/") ? `מוצר ${p.split("/").pop()}` : p);
const STATUS: Record<LeftOrder["status"], string> = { inprogress: "באמצע תשלום", declined: "כרטיס נדחה", cancelled: "בוטלה", left: "עזבו לפני תשלום" };

function ago(min: number) {
  if (min < 60) return `לפני ${min} דק׳`;
  if (min < 1440) return `לפני ${Math.round(min / 60)} שע׳`;
  return `לפני ${Math.round(min / 1440)} ימים`;
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" }) {
  return (
    <div className={`adm-kpi${tone ? ` ${tone}` : ""}`}>
      <span>{label}</span>
      <b>{value}</b>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

type Metric = "revenue" | "orders" | "visitors";
const METRICS: Array<{ key: Metric; label: string; show: (n: number) => string }> = [
  { key: "revenue", label: "הכנסות", show: money },
  { key: "orders", label: "הזמנות", show: (n) => nf.format(n) },
  { key: "visitors", label: "מבקרים", show: (n) => nf.format(n) },
];

/** One number per day, one kind at a time. Sliding a finger or the mouse over the bars reads out that day. */
function Daily({ data }: { data: Stats }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [at, setAt] = useState<number | null>(null);
  const days = data.perDay;
  const options = METRICS.filter((m) => m.key !== "visitors" || days.some((d) => d.visitors));
  const current = options.find((m) => m.key === metric) ?? options[0];
  const max = Math.max(1, ...days.map((d) => d[current.key]));
  const day = at === null ? null : days[at] ?? null;
  const k = data.kpi;
  const total = { revenue: k.revenue, orders: k.orders, visitors: k.visitors }[current.key];
  const note = { revenue: `${nf.format(k.units)} פריטים`, orders: `ממוצע ${money(k.avgOrder)} להזמנה`, visitors: `${nf.format(k.pageViews)} צפיות בעמודים` }[current.key];

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - box.left) / box.width) * days.length))));
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const by = e.key === "ArrowRight" ? 1 : -1;
    setAt((i) => Math.max(0, Math.min(days.length - 1, i === null ? days.length - 1 : i + by)));
  };

  return (
    <section className="adm-rev">
      <div className="adm-rev-tabs" role="group" aria-label="מה להציג בגרף">
        {options.map((m) => (
          <button key={m.key} type="button" className={m.key === current.key ? "on" : ""} aria-pressed={m.key === current.key} onClick={() => setMetric(m.key)}>{m.label}</button>
        ))}
      </div>
      <div className="adm-rev-n" aria-live="polite">
        <b>{current.show(day ? day[current.key] : total)}</b>
        <small>{day ? `ביום ${dayLabel(day.date)}` : note}</small>
      </div>
      <div
        className={`adm-bars${day ? " reading" : ""}`}
        dir="ltr"
        tabIndex={0}
        role="slider"
        aria-label={`${current.label} לפי יום`}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, days.length - 1)}
        aria-valuenow={at ?? days.length - 1}
        aria-valuetext={day ? `${dayLabel(day.date)}: ${current.show(day[current.key])}` : undefined}
        style={{ gap: days.length > 45 ? 1 : 3 }}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        {days.map((d, i) => (
          <span key={d.date} className={i === at ? "on" : ""}>
            <i style={{ height: `${(d[current.key] / max) * 100}%` }} />
          </span>
        ))}
      </div>
      {days.length ? (
        <div className="adm-bars-x" dir="ltr" aria-hidden="true">
          <span>{dayLabel(days[0].date)}</span>
          <span>{dayLabel(days[Math.floor(days.length / 2)].date)}</span>
          <span>{dayLabel(days[days.length - 1].date)}</span>
        </div>
      ) : null}
    </section>
  );
}

/** The way to a purchase, step by step: how many got there, how many went on, and the step that loses the most. */
function Funnel({ steps }: { steps: Stats["funnel"] }) {
  const first = steps[0]?.count ?? 0;
  const kept = steps.map((f, i) => (i && steps[i - 1].count ? Math.min(1, f.count / steps[i - 1].count) : null));
  const rates = kept.filter((r): r is number => r !== null);
  const worst = rates.length > 1 ? kept.indexOf(Math.min(...rates)) : -1;
  const last = steps[steps.length - 1];
  const bought = first && last ? (last.count / first) * 100 : null;
  return (
    <>
      {bought !== null ? (
        <p className="adm-fun-sum">מתוך כל 100 מבקרים, <b>{bought > 0 && bought < 1 ? "פחות מאחד" : Math.round(bought)}</b> משלמים.</p>
      ) : null}
      <ol className="adm-fun">
        {steps.map((f, i) => {
          const rate = kept[i];
          return (
            <li key={f.key}>
              {rate !== null ? (
                <p className={`go${i === worst ? " worst" : ""}`}>
                  <span><b>{Math.round(rate * 100)}%</b> המשיכו</span>
                  <span>{nf.format(Math.max(0, steps[i - 1].count - f.count))} עזבו</span>
                  {i === worst ? <em>זה השלב הכי חלש</em> : null}
                </p>
              ) : null}
              <div className={`step${i === steps.length - 1 ? " end" : ""}`}>
                <span>{f.label}</span>
                <b>{nf.format(f.count)}</b>
                <i aria-hidden="true"><i style={{ width: `${first ? Math.min(100, (f.count / first) * 100) : 0}%` }} /></i>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Ranked({ rows, empty, label }: { rows: Count[]; empty: string; label?: (name: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="adm-st-empty">{empty}</p>;
  return (
    <ul className="adm-rank">
      {rows.map((r) => (
        <li key={r.name}>
          <span className="n" title={r.name}>{label ? label(r.name) : r.name}</span>
          <span className="t"><i style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <b>{nf.format(r.count)}</b>
        </li>
      ))}
    </ul>
  );
}

const SK_BARS = [38, 52, 30, 64, 46, 72, 58, 40, 80, 62, 48, 70, 34, 56, 88, 60, 44, 76, 52, 66];

/** The shape of the page while the numbers load, so nothing jumps when they arrive. */
function StatsSkeleton() {
  return (
    <div className="adm-st adm-st-sk" role="status" aria-label="טוענים נתונים">
      <section className="adm-rev" aria-hidden="true">
        <div className="adm-rev-tabs"><span className="adm-sk" /></div>
        <div className="adm-rev-n"><span className="adm-sk big" /><span className="adm-sk note" /></div>
        <div className="adm-bars" style={{ gap: 3 }}>
          {SK_BARS.map((h, i) => <span key={i}><i style={{ height: `${h}%` }} /></span>)}
        </div>
        <div className="adm-bars-x"><span className="adm-sk" /><span className="adm-sk" /><span className="adm-sk" /></div>
      </section>
      <div className="adm-kpis" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="adm-kpi"><span className="adm-sk l" /><span className="adm-sk v" /><span className="adm-sk h" /></div>
        ))}
      </div>
      <section className="adm-sec" aria-hidden="true">
        <span className="adm-sk title" />
        {[0, 1, 2, 3].map((i) => <span key={i} className="adm-sk step" />)}
      </section>
      <div className="adm-st-2" aria-hidden="true">
        {[0, 1].map((c) => (
          <section key={c} className="adm-sec">
            <span className="adm-sk title" />
            {[0, 1, 2, 3, 4].map((i) => <span key={i} className="adm-sk row" style={{ width: `${100 - i * 11}%` }} />)}
          </section>
        ))}
      </div>
    </div>
  );
}

export function StatsSection() {
  const { fail } = useAdmin();
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<Stats | null>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(
    async (n: number) => {
      setBusy(true);
      try {
        setData(await adminStats.get(n));
      } catch (err) {
        fail(err);
      } finally {
        setBusy(false);
      }
    },
    [fail],
  );

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const k = data?.kpi;
  const tracked = Boolean(data?.tracking.live && data.tracking.since);
  const firstFull = data && k && (data.funnel[0]?.count ?? 0) > 0 ? data.funnel[0].count : 0;

  return (
    <div className="adm-section">
      <SectionHead title="סטטיסטיקות"  />

      <div className="adm-tabs" role="tablist" aria-label="טווח זמן">
        {RANGES.map((r) => (
          <button key={r.days} type="button" role="tab" aria-selected={days === r.days} className={`adm-tab${days === r.days ? " on" : ""}`} onClick={() => setDays(r.days)}>{r.label}</button>
        ))}
      </div>

      {!data ? (busy ? <StatsSkeleton /> : <p className="adm-loading">לא הצלחנו לטעון את הנתונים. נסו לרענן.</p>) : null}

      {data && k ? (
        <div className={`adm-st${busy ? " busy" : ""}`}>
          {!tracked ? (
            <p className="adm-st-note">ספירת הכניסות רק התחילה. עד שיצטברו כמה ימים יוצגו כאן בעיקר ההזמנות וההכנסות. כל מבקר נספר פעם אחת ביום, בלי עוגיות ובלי פרטים אישיים.</p>
          ) : data.tracking.since! > data.from ? (
            <p className="adm-st-note">ספירת הכניסות התחילה ב-{dayLabel(data.tracking.since!)}. לפני כן יש רק הזמנות והכנסות.</p>
          ) : null}

          <Daily data={data} />

          <div className="adm-kpis">
            <Kpi label="הזמנות ששולמו" value={nf.format(k.orders)} hint={`ממוצע ${money(k.avgOrder)} להזמנה`} />
            <Kpi label="מבקרים" value={firstFull ? nf.format(k.visitors) : "—"} hint={firstFull ? `${nf.format(k.pageViews)} צפיות בעמודים` : "עדיין נאסף"} />
            <Kpi label="מבקרים שקנו" value={k.conversion === null ? "—" : `${k.conversion}%`} hint="הזמנות ששולמו מתוך מבקרים" />
            <Kpi label="עזבו לפני תשלום" value={nf.format(k.lost)} hint={k.lost ? `${money(k.lostValue)} שלא נסגרו` : "אין כרגע"} tone={k.lost ? "bad" : undefined} />
          </div>

          <Card title="מהכניסה ועד התשלום">
            <Funnel steps={data.funnel} />
          </Card>

          <Card title="עזבו לפני תשלום" hint="הזמנות שנפתחו ולא שולמו: כרטיס שנדחה, או לקוח שעזב. אפשר לחזור אליהם בטלפון.">
            {data.left.length ? (
              <ul className="adm-calls">
                {data.left.map((o) => (
                  <li key={o.id} className={o.status === "inprogress" ? "dim" : ""}>
                    <span className="who">
                      <b>{o.name || o.email || "—"}</b>
                      <span>{o.items}</span>
                      <small><span className={`adm-pill ${o.status}`}>{STATUS[o.status]}</span>{ago(o.ageMin)}</small>
                    </span>
                    <span className="sum">{money(o.total)}</span>
                    {o.phone ? <a className="call" href={`tel:${o.phone}`} aria-label={`שיחה אל ${o.name || o.phone}`}><Ico><path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A16 16 0 0 1 4.500 5.500a2 2 0 0 1 2-2z" /></Ico><span dir="ltr">{o.phone}</span></a> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-st-empty">אף אחד לא עזב באמצע בטווח הזה.</p>
            )}
          </Card>

          <div className="adm-st-2">
            <Card title="המוצרים הנמכרים">
              {data.products.length ? (
                <ul className="adm-rank">
                  {data.products.map((p) => (
                    <li key={p.name}>
                      <span className="n" title={p.name}>{p.name}</span>
                      <span className="t"><i style={{ width: `${(p.revenue / Math.max(1, data.products[0].revenue)) * 100}%` }} /></span>
                      <b>{p.qty}×</b>
                      <small>{money(p.revenue)}</small>
                    </li>
                  ))}
                </ul>
              ) : <p className="adm-st-empty">אין עדיין הזמנות ששולמו בטווח הזה.</p>}
            </Card>
            <Card title="לאן שולחים">
              <Ranked rows={data.cities} empty="אין עדיין הזמנות." />
              {data.coupons.length ? (<><h3 className="adm-st-h">קופונים שנוצלו</h3><Ranked rows={data.coupons} empty="" /></>) : null}
            </Card>
          </div>

          <div className="adm-st-2">
            <Card title="מאיפה מגיעים" hint="האתר שהמבקר הגיע ממנו, ושם הקמפיין אם יש.">
              <Ranked rows={data.traffic.referrers} empty="עדיין אין מספיק נתונים. כניסה ישירה לא נספרת כאן." />
              {data.traffic.campaigns.length ? (<><h3 className="adm-st-h">קמפיינים</h3><Ranked rows={data.traffic.campaigns} empty="" /></>) : null}
            </Card>
            <Card title="העמודים הנצפים">
              <Ranked rows={data.traffic.pages} empty="עדיין אין מספיק נתונים." label={pageLabel} />
            </Card>
          </div>

          <div className="adm-st-2">
            <Card title="מכשירים">
              <Ranked rows={data.traffic.devices} empty="עדיין אין מספיק נתונים." label={(n) => DEVICES[n] ?? n} />
            </Card>
            <Card title="מדינות">
              <Ranked rows={data.traffic.countries} empty="עדיין אין מספיק נתונים." label={country} />
            </Card>
          </div>

          <Card title="באיזו שעה נכנסים" hint="שעון ישראל, כל הכניסות בטווח.">
            <div className="adm-hours" role="img" aria-label="כניסות לפי שעה">
              {data.traffic.hours.map((n, h) => {
                const max = Math.max(1, ...data.traffic.hours);
                return (
                  <span key={h} title={`${String(h).padStart(2, "0")}:00 — ${n}`}>
                    <i style={{ height: `${(n / max) * 100}%` }} />
                    {h % 3 === 0 ? <em>{String(h).padStart(2, "0")}</em> : null}
                  </span>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
