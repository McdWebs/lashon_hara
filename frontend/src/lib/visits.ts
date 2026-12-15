import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { adminToken } from "./media";

export type Step = "view" | "product" | "cart" | "checkout" | "pay";

let first = true;

/**
 * Counts one step of a visit for the shop's own statistics. No cookie and no personal detail leave the browser:
 * the server only adds one to a counter, so it needs no consent banner. The team's own visits are not counted.
 */
export function visitStep(step: Step, path?: string) {
  if (typeof window === "undefined" || adminToken.get() || window.location.pathname.startsWith("/admin")) return;
  const body: Record<string, string> = { s: step };
  if (path) body.p = path;
  if (step === "view" && first) {
    first = false;
    try {
      const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
      if (ref && ref !== window.location.hostname.replace(/^www\./, "")) body.r = ref;
    } catch {
      /* an unreadable referrer is just not counted */
    }
    const q = new URLSearchParams(window.location.search);
    const campaign = q.get("utm_campaign") || q.get("utm_source");
    if (campaign) body.m = campaign.slice(0, 60);
  }
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.("/api/t", new Blob([json], { type: "application/json" }))) return;
    void fetch("/api/t", { method: "POST", headers: { "Content-Type": "application/json" }, body: json, keepalive: true });
  } catch {
    /* counting must never get in the way of the page */
  }
}

/** One count for each page the visitor opens. */
export function usePageViews() {
  const { pathname } = useLocation();
  useEffect(() => {
    visitStep("view", pathname);
  }, [pathname]);
}
