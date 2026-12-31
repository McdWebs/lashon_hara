import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Submission } from "../models/Submission.js";
import { schoolPayments, type SchoolPayment } from "../services/schoolOrder.js";
import { requireAdmin } from "../services/adminAuth.js";

const KINDS: Array<"school_order" | "school"> = ["school_order", "school"];
const truthy = (v: unknown) => v === true || v === "true" || v === "on" || v === "1" || v === 1;
const text = (v: unknown, max = 200) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const dbUp = () => mongoose.connection.readyState === 1;

/** Bracelet requests and lecture requests from schools. Mounted under the admin router, after it checks the login. */
export const adminSchoolRequestsRouter = Router();
adminSchoolRequestsRouter.use(requireAdmin);

adminSchoolRequestsRouter.get("/school-requests", async (_req, res) => {
  if (!dbUp()) {
    res.status(503).json({ error: "database_unavailable" });
    return;
  }
  const docs = await Submission.find({ kind: { $in: KINDS } }).sort({ createdAt: -1 }).limit(1000).lean();
  const orderIds = docs.flatMap((d) => (d.orderId ? [d.orderId] : []));
  // The requests still show when the store does not answer, only without their payment.
  const payments = await schoolPayments(orderIds).catch((err) => {
    console.error("school payments lookup failed", err instanceof Error ? err.message : err);
    return new Map<number, SchoolPayment>();
  });
  res.json({
    items: docs.map((d) => {
      const own = (d.payload ?? {}) as Record<string, unknown>;
      // A lecture request can carry the bracelet request the school filled in just before it.
      const p = { ...((own.braceletRequest as Record<string, unknown> | undefined) ?? {}), ...own };
      const isLecture = d.kind === "school";
      const distribution = text(p.distribution, 3000);
      const notes = text(p.notes, 3000);
      return {
        id: String(d._id),
        kind: isLecture ? "lecture" : "bracelets",
        date: d.createdAt,
        handledAt: d.handledAt ?? null,
        orderId: d.orderId ?? null,
        payment: (d.orderId && payments.get(d.orderId)) || null,
        delivery: text(p.delivery, 20),
        school: text(p.school),
        city: text(p.city),
        street: text(p.street),
        contact: text(p.contactName) || text(p.name),
        role: text(p.role),
        phone: text(p.phone, 40),
        email: text(p.email),
        bracelets: isLecture && truthy(p.freeBracelets) ? text(p.braceletCount, 20) : text(p.bracelets, 20),
        students: text(p.students, 20),
        staff: text(p.staff, 20),
        classes: text(p.classes, 20),
        gender: text(p.gender, 20),
        ages: text(p.ages),
        distribution,
        lecture: text(p.lecture),
        lectureDate: text(p.date),
        audience: text(p.audience, 500),
        lectureInterest: truthy(p.lectureInterest),
        noLectureReason: text(p.noLectureReason, 1000),
        notes: notes === distribution ? "" : notes,
      };
    }),
  });
});

adminSchoolRequestsRouter.patch("/school-requests/:id", async (req, res) => {
  const parsed = z.object({ handled: z.boolean() }).safeParse(req.body);
  if (!parsed.success || !mongoose.isValidObjectId(req.params.id)) {
    res.status(400).json({ error: "invalid_payload" });
    return;
  }
  if (!dbUp()) {
    res.status(503).json({ error: "database_unavailable" });
    return;
  }
  const handledAt = parsed.data.handled ? new Date() : null;
  const out = await Submission.updateOne({ _id: req.params.id, kind: { $in: KINDS } }, { handledAt });
  if (!out.matchedCount) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json({ handledAt });
});
