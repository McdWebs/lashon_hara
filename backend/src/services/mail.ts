import * as Sentry from "@sentry/node";
import { Resend } from "resend";
import { env } from "../config/env.js";
import type { InboxEmail } from "./formEmail.js";

/** Only the form's kind and the reason are recorded: the subject and the body hold people's details. */
function reportFailure(label: string, reason: string) {
  console.error(`[mail] failed form=${label} reason=${reason}`);
  Sentry.captureMessage(`Inbox email failed: ${reason}`, { level: "error", extra: { form: label } });
}

/** Never throws: what was sent is already saved, so a mail problem must not look like a failed request. */
export async function notifyInbox({ label, subject, html, text, replyTo }: InboxEmail): Promise<void> {
  if (!env.contactInbox) {
    console.warn("CONTACT_INBOX is empty; skipping email", label);
    return;
  }

  if (!env.resend.apiKey) {
    console.info(`[inbox fallback] to=${env.contactInbox} subject=${subject}\n${text}`);
    return;
  }

  try {
    const resend = new Resend(env.resend.apiKey);
    // Resend reports a refused email in `error` instead of throwing.
    const { error } = await resend.emails.send({
      from: env.resend.from,
      to: env.contactInbox,
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    });
    if (error) reportFailure(label, `${error.name}: ${error.message}`);
  } catch (err) {
    reportFailure(label, err instanceof Error ? err.message : "unknown");
  }
}
