import { wc } from "./wcAdmin.js";

/** The store's product for bracelets handed out to schools. It is free: a school pays only for the delivery. */
export const SCHOOLS_PRODUCT_ID = 355;

/** The store's own delivery methods for Israel. Their names and prices are read from the store, so a change there shows here. */
const ISRAEL_ZONE = 1;
const METHODS = { pickup: { instance: 4, price: "shipping_fee" }, courier: { instance: 3, price: "cost" } } as const;
export type DeliveryId = keyof typeof METHODS;
export type Delivery = { id: DeliveryId; title: string; price: string; methodId: string; instanceId: number };

type Raw = Record<string, any>;
const DELIVERY_TTL_MS = 10 * 60_000;
let kept: { at: number; value: Promise<Delivery[]> } | null = null;

async function loadDelivery(): Promise<Delivery[]> {
  const found = await Promise.all(
    (Object.keys(METHODS) as DeliveryId[]).map(async (id) => {
      const { instance, price } = METHODS[id];
      const { data } = await wc(`/shipping/zones/${ISRAEL_ZONE}/methods/${instance}`, { signal: AbortSignal.timeout(15_000) });
      const amount = Number((data.settings as Raw)?.[price]?.value);
      // Never offer a delivery whose price could not be read: it would go out as free.
      if (!data.enabled || !(amount > 0)) return null;
      return { id, title: String(data.title ?? ""), price: amount.toFixed(2), methodId: String(data.method_id), instanceId: instance };
    }),
  );
  const options = found.filter((d) => d !== null);
  if (!options.length) throw new Error("no_delivery_options");
  return options;
}

export function deliveryOptions(): Promise<Delivery[]> {
  if (kept && Date.now() - kept.at < DELIVERY_TTL_MS) return kept.value;
  const entry = { at: Date.now(), value: loadDelivery() };
  kept = entry;
  entry.value.catch(() => {
    if (kept === entry) kept = null;
  });
  return entry.value;
}

export type SchoolDetails = {
  name: string; role: string; phone: string; email: string; school: string; street: string; city: string;
  classes: string; staff: string; students: string; gender: string; ages: string; bracelets: string; distribution: string;
  lectureInterest?: boolean;
  noLectureReason?: string;
};

const GENDERS: Record<string, string> = { boys: "בנים", girls: "בנות", mixed: "בנים/בנות" };

/** Creates the unpaid store order. The school's answers sit on the product line, under the names the store's old form used. */
export async function createSchoolOrder(d: SchoolDetails, delivery: Delivery): Promise<{ id: number; key: string }> {
  const answers: Array<[string, string | undefined]> = [
    ["שם מלא", d.name],
    ["תפקיד", d.role],
    ["כתובת מייל", d.email],
    ["טלפון", d.phone],
    ["שם בית הספר", d.school],
    ["רחוב", d.street],
    ["עיר", d.city],
    ["מספר כיתות", d.classes],
    ["מספר אנשי צוות", d.staff],
    ["מספר תלמידים", d.students],
    ["בנים/בנות", GENDERS[d.gender] ?? d.gender],
    ["גילאים", d.ages],
    ["מספר הצמידים המבוקש", d.bracelets],
    ["איך חשבת לחלק את הצמידים?", d.distribution],
    ["מעוניינים בהרצאה", d.lectureInterest ? "כן" : undefined],
    ["למה בלי הרצאה", d.noLectureReason],
  ];
  const [firstName, ...rest] = d.name.split(/\s+/);
  const address = { first_name: firstName, last_name: rest.join(" "), company: d.school, address_1: d.street, city: d.city, country: "IL", phone: d.phone };
  const { data } = await wc("/orders", {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      status: "pending",
      payment_method: "yaadpay",
      payment_method_title: "כרטיס אשראי",
      billing: { ...address, email: d.email },
      shipping: address,
      line_items: [
        {
          product_id: SCHOOLS_PRODUCT_ID,
          quantity: 1,
          subtotal: "0",
          total: "0",
          meta_data: answers.filter(([, value]) => value).map(([key, value]) => ({ key, value })),
        },
      ],
      shipping_lines: [{ method_id: delivery.methodId, instance_id: String(delivery.instanceId), method_title: delivery.title, total: delivery.price }],
    }),
  });
  if (!data.id || !data.order_key) throw new Error("order_not_created");
  return { id: Number(data.id), key: String(data.order_key) };
}

export type SchoolPayment = { status: string; total: string };

/** Where each order stands now. An order the store no longer has is missing from the answer. */
export async function schoolPayments(ids: number[]): Promise<Map<number, SchoolPayment>> {
  const found = new Map<number, SchoolPayment>();
  for (let at = 0; at < ids.length; at += 100) {
    const chunk = ids.slice(at, at + 100);
    const { data } = await wc(`/orders?include=${chunk.join(",")}&per_page=100&_fields=id,status,total`, { signal: AbortSignal.timeout(15_000) });
    for (const o of data as unknown as Raw[]) found.set(Number(o.id), { status: String(o.status), total: String(o.total) });
  }
  return found;
}
