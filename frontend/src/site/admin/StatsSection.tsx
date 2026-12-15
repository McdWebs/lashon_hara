import { useCallback, useEffect, useState } from "react";
import { adminStats, type Count, type LeftOrder, type Stats } from "../../lib/adminStats";
import { Card, SectionHead, useAdmin } from "./ui";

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

/** Daily revenue as bars, visitors as a line over them. Plain SVG: nothing to load. */
function DayChart({ data }: { data: Stats["perDay"] }) {
  const W = 760;
  const H = 220;
  const pad = { l: 8, r: 8, t: 14, b: 26 };
  const maxRev = Math.max(1, ...data.map((d) => d.revenue));
  const maxVis = Math.max(1, ...data.map((d) => d.visitors));
  const step = (W - pad.l - pad.r) / data.length;
  const bw = Math.max(3, step * 0.62);
  const y = (v: number, max: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const line = data.map((d, i) => `${i ? "L" : "M"}${(pad.l + step * (i + 0.5)).toFixed(1)},${y(d.visitors, maxVis).toFixed(1)}`).join(" ");
  const every = Math.ceil(data.length / 8);
  return (
    <div className="adm-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="הכנסות וכניסות לפי יום" preserveAspectRatio="none">
        {data.map((d, i) => (
          <g key={d.date}>
            <rect x={pad.l + step * i + (step - bw) / 2} y={y(d.revenue, maxRev)} width={bw} height={Math.max(0, H - pad.b - y(d.revenue, maxRev))} rx="3" className="st-bar">
              <title>{`${dayLabel(d.date)}: ${money(d.revenue)}, ${d.orders} הזמנות, ${d.visitors} מבקרים`}</title>
            </rect>
            {i % every === 0 ? <text x={pad.l + step * (i + 0.5)} y={H - 8} textAnchor="middle">{dayLabel(d.date)}</text> : null}
          </g>
        ))}
        {data.some((d) => d.visitors) ? <path d={line} className="st-line" fill="none" vectorEffect="non-scaling-stroke" /> : null}
      </svg>
      <p className="adm-chart-k"><i className="k st-bar" /> הכנסות (שולם) <i className="k st-line" /> מבקרים ביום</p>
    </div>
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
  const firstFull = data && k && data.funnel[0].count > 0 ? data.funnel[0].count : 0;

  return (
    <div className="adm-section">
      <SectionHead title="סטטיסטיקות" text="הזמנות והכנסות מהחנות, ומה שקרה באתר עד שהתשלום הושלם. המספרים מתעדכנים בכל כניסה לכאן." />

      <div className="adm-tabs" role="tablist" aria-label="טווח זמן">
        {RANGES.map((r) => (
          <button key={r.days} type="button" role="tab" aria-selected={days === r.days} className={`adm-tab${days === r.days ? " on" : ""}`} onClick={() => setDays(r.days)}>{r.label}</button>
        ))}
      </div>

      {!data ? <p className="adm-loading">{busy ? "טוענים…" : "לא הצלחנו לטעון את הנתונים. נסו לרענן."}</p> : null}

      {data && k ? (
        <div className={`adm-st${busy ? " busy" : ""}`}>
          {!tracked ? (
            <p className="adm-st-note">ספירת הכניסות רק התחילה. עד שיצטברו כמה ימים יוצגו כאן בעיקר ההזמנות וההכנסות. כל מבקר נספר פעם אחת ביום, בלי עוגיות ובלי פרטים אישיים.</p>
          ) : data.tracking.since! > data.from ? (
            <p className="adm-st-note">ספירת הכניסות התחילה ב-{dayLabel(data.tracking.since!)}. לפני כן יש רק הזמנות והכנסות.</p>
          ) : null}

          <div className="adm-kpis">
            <Kpi label="הכנסות" value={money(k.revenue)} hint={`${nf.format(k.units)} פריטים`} />
            <Kpi label="הזמנות ששולמו" value={nf.format(k.orders)} hint={`ממוצע ${money(k.avgOrder)} להזמנה`} />
            <Kpi label="מבקרים" value={firstFull ? nf.format(k.visitors) : "—"} hint={firstFull ? `${nf.format(k.pageViews)} צפיות בעמודים` : "עדיין נאסף"} />
            <Kpi label="מבקרים שקנו" value={k.conversion === null ? "—" : `${k.conversion}%`} hint="הזמנות ששולמו מתוך מבקרים" />
            <Kpi label="עזבו לפני תשלום" value={nf.format(k.lost)} hint={k.lost ? `${money(k.lostValue)} שלא נסגרו` : "אין כרגע"} tone={k.lost ? "bad" : undefined} />
          </div>

          <Card title="לפי יום" hint="עמודות: הכנסות מהזמנות ששולמו. קו: כמה מבקרים היו.">
            <DayChart data={data.perDay} />
          </Card>

          <Card title="מהכניסה ועד התשלום" hint="כמה מבקרים הגיעו לכל שלב. כל מבקר נספר פעם אחת ביום.">
            <ul className="adm-funnel">
              {data.funnel.map((f, i) => {
                const first = data.funnel[0].count;
                const prev = i ? data.funnel[i - 1].count : 0;
                return (
                  <li key={f.key}>
                    <span className="n">{f.label}</span>
                    <span className="t"><i style={{ width: `${first ? Math.min(100, (f.count / first) * 100) : f.key === "paid" ? 100 : 0}%` }} /></span>
                    <b>{nf.format(f.count)}</b>
                    <small>{i && prev ? `${Math.round((f.count / prev) * 100)}% מהשלב הקודם` : ""}</small>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="עזבו לפני תשלום" hint="הזמנות שנפתחו ולא שולמו: כרטיס שנדחה, או לקוח שעזב. אפשר לחזור אליהם בטלפון.">
            {data.left.length ? (
              <div className="adm-st-scroll">
                <table className="adm-st-table">
                  <thead><tr><th>לקוח</th><th>טלפון</th><th>מה בהזמנה</th><th>סכום</th><th>מצב</th><th>מתי</th></tr></thead>
                  <tbody>
                    {data.left.map((o) => (
                      <tr key={o.id} className={o.status === "inprogress" ? "dim" : ""}>
                        <td>{o.name || o.email || "—"}</td>
                        <td dir="ltr">{o.phone ? <a href={`tel:${o.phone}`}>{o.phone}</a> : "—"}</td>
                        <td className="w">{o.items}</td>
                        <td>{money(o.total)}</td>
                        <td><span className={`adm-pill ${o.status}`}>{STATUS[o.status]}</span></td>
                        <td>{ago(o.ageMin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
