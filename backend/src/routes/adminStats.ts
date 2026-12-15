import mongoose from "mongoose";
import { Router } from "express";
import { adminListOrders, WcAdminError } from "../services/wcAdmin.js";
import { dayKey, firstTrackedDay, readCounters, unsafe, type DayCounters } from "../services/visits.js";

/** The shop's numbers for the team: orders and revenue from the store, visits from our own counters. */
export const adminStatsRouter = Router();

const PAID = new Set(["processing", "completed"]);
const LEFT = new Set(["pending", "failed", "cancelled"]);
const DAY_MS = 86_400_000;

type Raw = Record<string, any>;
type Cache = { at: number; value: unknown };
const cache = new Map<number, Cache>();

const num = (v: unknown) => Number(v) || 0;

/**
 * The lecture seat sales run on their own page but through the same store. Their orders are not this shop's
 * sales, so they are left out. Set STATS_EXCLUDE_PRODUCT_IDS (comma separated) to change which products.
 */
const OTHER_SALES = new Set(
  (process.env.STATS_EXCLUDE_PRODUCT_IDS ?? "50061")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter(Boolean),
);

/** The order without the other page's products, or null when nothing of this shop is left in it. */
function shopPart(o: Raw): Raw | null {
  const lines = (o.line_items ?? []) as Raw[];
  const other = lines.filter((l) => OTHER_SALES.has(num(l.product_id)));
  if (!other.length) return o;
  if (other.length === lines.length) return null;
  const removed = other.reduce((s, l) => s + num(l.total) + num(l.total_tax), 0);
  return { ...o, line_items: lines.filter((l) => !OTHER_SALES.has(num(l.product_id))), total: String(Math.max(0, num(o.total) - removed)) };
}
const top = (map: Record<string, number>, n = 8, decode = false) =>
  Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([name, count]) => ({ name: decode ? unsafe(name) : name, count }));

function sumInto(target: Record<string, number>, source?: Record<string, number>) {
  for (const [key, value] of Object.entries(source ?? {})) target[key] = (target[key] ?? 0) + num(value);
}

const orderDay = (o: Raw) => dayKey(Date.parse(`${o.date_created_gmt}Z`));
const net = (o: Raw) => num(o.total) + (Array.isArray(o.refunds) ? o.refunds.reduce((s: number, r: Raw) => s + num(r.total), 0) : 0);

async function build(days: number) {
  const today = new Date();
  const dates = Array.from({ length: days }, (_, i) => dayKey(today.getTime() - (days - 1 - i) * DAY_MS));
  const from = dates[0];
  const to = dates[days - 1];
  // A little before the first day, so the shop's day boundary never cuts an order off.
  const orders = (await adminListOrders(new Date(today.getTime() - (days + 1) * DAY_MS).toISOString().slice(0, 19))).map(shopPart)
    .filter((o): o is Raw => o !== null && dates.includes(orderDay(o)));
  const counters = await readCounters(from, to);
  const trackedSince = await firstTrackedDay();

  const paid = orders.filter((o) => PAID.has(o.status));
  const revenue = paid.reduce((s, o) => s + net(o), 0);

  const perDay = dates.map((date) => {
    const mine = paid.filter((o) => orderDay(o) === date);
    const c = counters.find((x: DayCounters) => x.day === date);
    return { date, revenue: Math.round(mine.reduce((s, o) => s + net(o), 0)), orders: mine.length, visitors: c ? num(c.u?.view) : 0 };
  });

  const sum = (pick: (c: DayCounters) => Record<string, number> | undefined) => {
    const out: Record<string, number> = {};
    for (const c of counters) sumInto(out, pick(c));
    return out;
  };
  const unique = sum((c) => c.u);
  const events = sum((c) => c.e);
  const visitors = num(unique.view);
  // Visits are only counted since the counters started, so compare them with the orders of those same days.
  const paidWhileCounted = trackedSince ? paid.filter((o) => orderDay(o) >= trackedSince).length : 0;

  const funnel = [
    { key: "view", label: "ביקרו באתר", count: visitors },
    { key: "product", label: "צפו במוצר", count: num(unique.product) },
    { key: "cart", label: "הוסיפו לעגלה", count: num(unique.cart) },
    { key: "checkout", label: "התחילו קופה", count: num(unique.checkout) },
    { key: "pay", label: "הגיעו לתשלום", count: num(unique.pay) },
    { key: "paid", label: "שילמו", count: paidWhileCounted },
  ];

  const hours = Array.from({ length: 24 }, (_, h) => num(sum((c) => c.h)[String(h)]));

  const items = new Map<string, { name: string; qty: number; revenue: number }>();
  const cities: Record<string, number> = {};
  const coupons: Record<string, number> = {};
  for (const o of paid) {
    for (const line of (o.line_items ?? []) as Raw[]) {
      const name = String(line.name ?? "").replace(/\s+-\s+.*$/, "").trim() || "ללא שם";
      const row = items.get(name) ?? { name, qty: 0, revenue: 0 };
      row.qty += num(line.quantity);
      row.revenue += num(line.total);
      items.set(name, row);
    }
    const city = String(o.shipping?.city || o.billing?.city || "").trim();
    if (city) cities[city] = (cities[city] ?? 0) + 1;
    for (const coupon of (o.coupon_lines ?? []) as Raw[]) coupons[String(coupon.code)] = (coupons[String(coupon.code)] ?? 0) + 1;
  }

  // People who reached payment and did not finish: a card that was declined, or an order left waiting.
  const now = Date.now();
  const left = orders
    .filter((o) => LEFT.has(o.status))
    .map((o) => {
      const ageMin = Math.round((now - Date.parse(`${o.date_created_gmt}Z`)) / 60_000);
      return {
        id: o.id as number,
        name: `${o.billing?.first_name ?? ""} ${o.billing?.last_name ?? ""}`.trim(),
        phone: String(o.billing?.phone ?? ""),
        email: String(o.billing?.email ?? ""),
        total: num(o.total),
        items: ((o.line_items ?? []) as Raw[]).map((l) => `${String(l.name).replace(/\s+-\s+.*$/, "")} ×${l.quantity}`).join(", "),
        createdAt: new Date(Date.parse(`${o.date_created_gmt}Z`)).toISOString(),
        ageMin,
        // Still within the time a customer needs to pay: not yet abandoned.
        status: o.status === "pending" && ageMin < 30 ? "inprogress" : o.status === "failed" ? "declined" : o.status === "cancelled" ? "cancelled" : "left",
      };
    })
    .filter((o) => o.name || o.phone || o.email)
    .slice(0, 40);
  const lostOrders = left.filter((o) => o.status !== "inprogress");

  return {
    days,
    from,
    to,
    tracking: { live: mongoose.connection.readyState === 1, since: trackedSince },
    kpi: {
      revenue: Math.round(revenue),
      orders: paid.length,
      avgOrder: paid.length ? Math.round(revenue / paid.length) : 0,
      units: paid.reduce((s, o) => s + ((o.line_items ?? []) as Raw[]).reduce((n, l) => n + num(l.quantity), 0), 0),
      visitors,
      pageViews: num(events.view),
      conversion: visitors > 0 ? Math.round((paidWhileCounted / visitors) * 1000) / 10 : null,
      lost: lostOrders.length,
      lostValue: Math.round(lostOrders.reduce((s, o) => s + o.total, 0)),
      declined: left.filter((o) => o.status === "declined").length,
    },
    perDay,
    funnel,
    traffic: {
      hours,
      devices: top(sum((c) => c.d)),
      countries: top(sum((c) => c.c)),
      referrers: top(sum((c) => c.r), 8, true),
      campaigns: top(sum((c) => c.m), 8, true),
      pages: top(sum((c) => c.p), 10, true),
    },
    products: [...items.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((p) => ({ ...p, revenue: Math.round(p.revenue) })),
    cities: top(cities),
    coupons: top(coupons),
    left,
  };
}

adminStatsRouter.get("/stats", async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  res.set("Cache-Control", "no-store");
  try {
    const kept = cache.get(days);
    if (kept && Date.now() - kept.at < 60_000) {
      res.json(kept.value);
      return;
    }
    const value = await build(days);
    cache.set(days, { at: Date.now(), value });
    res.json(value);
  } catch (err) {
    if (err instanceof WcAdminError) {
      res.status(err.status).json({ error: err.code });
      return;
    }
    console.error("stats failed", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "store_unavailable" });
  }
});
