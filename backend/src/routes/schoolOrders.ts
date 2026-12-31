import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Submission } from "../models/Submission.js";
import { verifyCaptcha } from "../services/captcha.js";
import { formEmail } from "../services/formEmail.js";
import { notifyInbox } from "../services/mail.js";
import { createSchoolOrder, deliveryOptions } from "../services/schoolOrder.js";
import { warmPayment } from "./pay.js";

/** A school's bracelet order: the bracelets are free and the delivery is paid by card, as a normal order of the store. */
export const schoolOrdersRouter = Router();

schoolOrdersRouter.get("/delivery", async (_req, res) => {
  try {
    res.json({ options: (await deliveryOptions()).map(({ id, title, price }) => ({ id, title, price })) });
  } catch (err) {
    console.error("school delivery options failed", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "store_unavailable" });
  }
});

const line = (max: number) => z.string().trim().min(1).max(max);
const orderSchema = z.object({
  sourcePath: z.string().max(200).optional(),
  captchaToken: z.string().max(4096).optional(),
  delivery: z.enum(["pickup", "courier"]),
  /** Sent when an earlier try saved the request but the store did not answer, so it is not saved twice. */
  requestId: z.string().refine((v) => mongoose.isValidObjectId(v)).optional(),
  details: z.object({
    name: line(120), role: line(120), phone: line(20), email: z.string().trim().email().max(200),
    school: line(200), street: line(200), city: line(120),
    classes: line(20), staff: line(20), students: line(20), gender: z.enum(["boys", "girls", "mixed"]), ages: line(120),
    bracelets: line(20), distribution: line(3000),
    lectureInterest: z.boolean().optional(),
    noLectureReason: z.string().trim().max(1000).optional(),
  }),
});

schoolOrdersRouter.post("/", async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_payload", details: parsed.error.flatten() });
    return;
  }
  const { details, delivery: deliveryId, sourcePath, captchaToken, requestId } = parsed.data;

  if (!(await verifyCaptcha(captchaToken, req.ip))) {
    res.status(403).json({ error: "captcha_failed" });
    return;
  }
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ error: "database_unavailable" });
    return;
  }

  // Saved before the store is asked, so the team sees the school even if it never gets to pay.
  const payload = { ...details, delivery: deliveryId };
  const earlier = requestId ? await Submission.findOneAndUpdate({ _id: requestId, kind: "school_order", orderId: { $exists: false } }, { payload }) : null;
  const saved = earlier ?? (await Submission.create({ kind: "school_order", sourcePath, payload }));
  // One email per request, sent once it is known whether the store has an order for it.
  const tellTeam = (notice: string) => {
    if (!earlier) void notifyInbox(formEmail("school_order", payload, notice));
  };

  try {
    const delivery = (await deliveryOptions()).find((d) => d.id === deliveryId);
    if (!delivery) throw new Error("delivery_not_offered");
    const order = await createSchoolOrder(details, delivery);
    await Submission.updateOne({ _id: saved._id }, { orderId: order.id });
    res.status(201).json({ orderId: order.id, orderKey: order.key });
    tellTeam(`המשלוח עדיין לא שולם (הזמנה ${order.id}, ₪${Number(delivery.price)}). לפני ששולחים צמידים, בדקו בניהול שהתשלום התקבל.`);
    void warmPayment(order.id, order.key);
  } catch (err) {
    console.error("school order failed", err instanceof Error ? err.message : err);
    tellTeam("לא נוצרה הזמנה בחנות בגלל תקלה, ולכן המשלוח לא שולם. ייתכן שבית הספר ינסה שוב. המצב המעודכן מופיע בניהול.");
    res.status(502).json({ error: "store_unavailable", requestId: String(saved._id) });
  }
});
