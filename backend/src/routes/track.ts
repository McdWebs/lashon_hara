import { Router } from "express";
import { z } from "zod";
import { clientIp, rateLimit } from "../middleware/rateLimit.js";
import { recordVisit, STEPS } from "../services/visits.js";

/** Counts a visit step. Public, answers nothing, and keeps no cookie or personal detail. */
export const trackRouter = Router();

trackRouter.use(rateLimit({ name: "track", windowMs: 60_000, max: 120 }));

const body = z.object({
  s: z.enum(STEPS),
  p: z.string().max(200).optional(),
  r: z.string().max(100).optional(),
  m: z.string().max(60).optional(),
});

trackRouter.post("/", async (req, res) => {
  res.status(204).end();
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return;
  const country = req.header("x-vercel-ip-country") ?? req.header("cf-ipcountry") ?? undefined;
  try {
    await recordVisit({
      step: parsed.data.s,
      ip: clientIp(req),
      ua: req.header("user-agent") ?? "",
      country,
      path: parsed.data.p,
      referrer: parsed.data.r,
      campaign: parsed.data.m,
    });
  } catch (err) {
    console.error("track failed", err instanceof Error ? err.message : err);
  }
});
