import mongoose from "mongoose";

/**
 * One document per day of counters: page views, visitors, steps, hours, devices, countries, sources and pages.
 * Counts only, never a person: nothing here says who a visitor was.
 */
const statDaySchema = new mongoose.Schema({ day: { type: String, required: true, unique: true } }, { strict: false });

export const StatDay = mongoose.model("StatDay", statDaySchema);

/**
 * Which visitor did which step on which day, kept so each is counted once. The visitor is a one-way fingerprint that
 * changes every day, so it cannot follow anyone from one day to the next. It is deleted after 45 days.
 */
const seenSchema = new mongoose.Schema({
  day: { type: String, required: true },
  who: { type: String, required: true },
  step: { type: String, required: true },
  at: { type: Date, default: Date.now, expires: 45 * 24 * 3600 },
});
seenSchema.index({ day: 1, who: 1, step: 1 }, { unique: true });

export const Seen = mongoose.model("StatSeen", seenSchema);
