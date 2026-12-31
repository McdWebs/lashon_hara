export type PayOrder = {
  id: number;
  status: string;
  paid: boolean;
  /** Still waiting for payment, so the card form can be shown. */
  payable: boolean;
  /** A school's bracelet order, which did not come from the cart. */
  school?: boolean;
  currency: string;
  items: Array<{ name: string; quantity: number; total: string; image?: string; options: string[] }>;
  subtotal: string;
  discount: string;
  shipping: string;
  shippingTitle?: string;
  total: string;
  shipTo: { name: string; city: string; address: string };
};

/** The order behind a payment link. The key in the link is what proves it is theirs. */
export async function fetchPayOrder(id: string, key: string): Promise<PayOrder> {
  const res = await fetch(`/api/pay/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`);
  if (res.status === 404) throw new Error("order_not_found");
  if (!res.ok) throw new Error("order_unavailable");
  return (await res.json()) as PayOrder;
}

const early = new Map<string, Promise<string>>();

async function requestPayFrame(id: string, key: string, fresh: boolean): Promise<string> {
  const res = await fetch(`/api/pay/${encodeURIComponent(id)}/frame?key=${encodeURIComponent(key)}${fresh ? "&fresh=1" : ""}`);
  if (!res.ok) throw new Error("frame_unavailable");
  return ((await res.json()) as { src: string }).src;
}

/** Asks for the card page while the order summary is still loading, so the two waits overlap. */
export function prefetchPayFrame(id: string, key: string): void {
  const request = requestPayFrame(id, key, false);
  // An order that cannot be paid is refused here; the screen shows why from the order itself.
  request.catch(() => undefined);
  early.set(`${id}:${key}`, request);
}

/** The payment company's secure card page for this order. */
export function fetchPayFrame(id: string, key: string, fresh = false): Promise<string> {
  const name = `${id}:${key}`;
  const started = early.get(name);
  early.delete(name);
  return started && !fresh ? started : requestPayFrame(id, key, fresh);
}
