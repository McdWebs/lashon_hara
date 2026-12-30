import * as Sentry from "@sentry/node";
import { Resend } from "resend";
import { env } from "../config/env.js";

/** Only the subject and the reason are recorded: the body holds people's details. */
function reportFailure(subject: string, reason: string) {
  console.error(`[mail] failed subject=${subject} reason=${reason}`);
  Sentry.captureMessage(`Inbox email failed: ${reason}`, { level: "error", extra: { subject } });
}

/** Never throws: what was sent is already saved, so a mail problem must not look like a failed request. */
export async function notifyInbox(subject: string, body: string): Promise<void> {
  if (!env.contactInbox) {
    console.warn("CONTACT_INBOX is empty; skipping email", subject);
    return;
  }

  if (!env.resend.apiKey) {
    console.info(`[inbox fallback] to=${env.contactInbox} subject=${subject}\n${body}`);
    return;
  }

  try {
    const resend = new Resend(env.resend.apiKey);
    // Resend reports a refused email in `error` instead of throwing.
    const { error } = await resend.emails.send({
      from: env.resend.from,
      to: env.contactInbox,
      subject,
      text: body,
    });
    if (error) reportFailure(subject, `${error.name}: ${error.message}`);
  } catch (err) {
    reportFailure(subject, err instanceof Error ? err.message : "unknown");
  }
}
