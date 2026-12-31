import { useQuery } from "@tanstack/react-query";

export type SchoolDelivery = { id: string; title: string; price: string };

/** How a school can get its bracelets, with the store's current prices. */
export function useSchoolDelivery() {
  return useQuery({
    queryKey: ["school-delivery"],
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<SchoolDelivery[]> => {
      const res = await fetch("/api/school-orders/delivery");
      if (!res.ok) throw new Error("store_unavailable");
      return ((await res.json()) as { options: SchoolDelivery[] }).options;
    },
  });
}

// A request that was saved while the store did not answer: the next try continues it instead of saving another.
let unfinished: string | undefined;

/** Saves the request and creates its store order. Returns the address of the payment page, where the delivery is paid. */
export async function startSchoolOrder(details: Record<string, unknown>, delivery: string, sourcePath: string, captchaToken: string): Promise<string> {
  const res = await fetch("/api/school-orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ details, delivery, sourcePath, captchaToken: captchaToken || undefined, requestId: unfinished }),
  });
  const data = (await res.json().catch(() => ({}))) as { orderId?: number; orderKey?: string; error?: string; requestId?: string };
  if (!res.ok || !data.orderId || !data.orderKey) {
    if (data.requestId) unfinished = data.requestId;
    throw new Error(data.error ?? "request_failed");
  }
  unfinished = undefined;
  return `/order-pay/${data.orderId}?key=${encodeURIComponent(data.orderKey)}`;
}
