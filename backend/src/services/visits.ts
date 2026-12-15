import crypto from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Seen, StatDay } from "../models/StatDay.js";

/** Israel's calendar, so a day in the statistics matches the shop's day. */
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false });
export const dayKey = (d: Date | number = new Date()) => dayFmt.format(d);
const hourOf = (d = new Date()) => Number(hourFmt.format(d)) % 24;

/** Steps a visitor can take on the way to an order. The last step, paid, is read from the store's orders. */
export const STEPS = ["view", "product", "cart", "checkout", "pay"] as const;
export type Step = (typeof STEPS)[number];

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|uptime|curl|wget|python|node-fetch|axios|facebookexternalhit|whatsapp|telegram/i;

export const deviceOf = (ua: string) => (/ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop");

/** A key that is safe inside a Mongo counter path. */
const safe = (text: string) => text.replace(/\./g, "%2E").replace(/[$\s]/g, "_").slice(0, 60);
export const unsafe = (key: string) => key.replace(/%2E/g, ".");

/** Only the shape of the page: the shop, a product, the cart. Anything else is "other". */
export function pageKey(path: string): string {
  const clean = path.split(/[?#]/)[0].replace(/^\/en(?=\/|$)/, "") || "/";
  if (/^\/shop\/product\/\d{1,10}\/?$/.test(clean)) return clean.replace(/\/$/, "");
  const known = ["/", "/shop", "/cart", "/checkout", "/order-confirmation", "/activity", "/who-we-are", "/join", "/stories", "/terms"];
  const trimmed = clean.length > 1 ? clean.replace(/\/$/, "") : clean;
  if (known.includes(trimmed)) return trimmed;
  if (/^\/activity\/[a-z-]{1,30}$/.test(trimmed)) return trimmed;
  return "other";
}

export type Visit = {
  step: Step;
  ip: string;
  ua: string;
  country?: string;
  path?: string;
  /** The site the visitor came from, only on the first page of a visit. */
  referrer?: string;
  campaign?: string;
};

export async function recordVisit(v: Visit): Promise<void> {
  if (mongoose.connection.readyState !== 1 || !v.ua || BOT.test(v.ua)) return;
  const now = new Date();
  const day = dayKey(now);
  const who = crypto.createHash("sha256").update(`${v.ip}|${v.ua}|${day}|${env.admin.tokenSecret}`).digest("hex").slice(0, 24);

  const inc: Record<string, number> = {};
  if (v.step === "view") {
    inc["e.view"] = 1;
    inc[`h.${hourOf(now)}`] = 1;
    if (v.path) inc[`p.${safe(pageKey(v.path))}`] = 1;
  } else {
    inc[`e.${v.step}`] = 1;
  }

  // The first time this visitor takes this step today: count them once.
  let first = false;
  try {
    await Seen.create({ day, who, step: v.step });
    first = true;
  } catch {
    /* already counted today */
  }
  if (first) {
    inc[`u.${v.step}`] = 1;
    if (v.step === "view") {
      inc[`d.${deviceOf(v.ua)}`] = 1;
      if (v.country && /^[A-Za-z]{2}$/.test(v.country)) inc[`c.${v.country.toUpperCase()}`] = 1;
      if (v.referrer) inc[`r.${safe(v.referrer.toLowerCase())}`] = 1;
      if (v.campaign) inc[`m.${safe(v.campaign.toLowerCase())}`] = 1;
    }
  }
  await StatDay.updateOne({ day }, { $inc: inc }, { upsert: true });
}

export type DayCounters = {
  day: string;
  e?: Record<string, number>;
  u?: Record<string, number>;
  h?: Record<string, number>;
  p?: Record<string, number>;
  d?: Record<string, number>;
  c?: Record<string, number>;
  r?: Record<string, number>;
  m?: Record<string, number>;
};

export async function readCounters(from: string, to: string): Promise<DayCounters[]> {
  if (mongoose.connection.readyState !== 1) return [];
  return (await StatDay.find({ day: { $gte: from, $lte: to } }).lean()) as unknown as DayCounters[];
}

export async function firstTrackedDay(): Promise<string | null> {
  if (mongoose.connection.readyState !== 1) return null;
  const first = await StatDay.findOne().sort({ day: 1 }).lean();
  return (first as { day?: string } | null)?.day ?? null;
}
