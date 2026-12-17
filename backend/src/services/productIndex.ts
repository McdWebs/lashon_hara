import { listProducts } from "./woocommerce.js";
import { categoryMembership } from "./wcAdmin.js";

type Item = Awaited<ReturnType<typeof listProducts>>["items"][number];
type Page = { items: Item[]; total: number; totalPages: number };

const REFRESH_MS = 5 * 60_000;
let index: { at: number; items: Item[]; haystacks: string[]; membership: Map<number, Set<number>>; direct: Map<number, Array<{ id: number; name: string; slug: string }>>; /** Each product's place in the store's best-sellers order. */ popularity: Map<number, number> } | null = null;
let loading: Promise<void> | null = null;

/** Params the in-memory search understands; anything else goes to the live store. */
const SUPPORTED = new Set(["search", "per_page", "page", "category", "orderby", "order", "min_price", "max_price"]);

const fold = (s: string) => s.toLocaleLowerCase("he").replace(/\s+/g, " ").trim();

export async function refreshProductIndex() {
  if (loading) return loading;
  loading = (async () => {
    // Without the full API the list still works, on the categories the public one gives.
    const { membership, direct } = await categoryMembership().catch((err) => {
      console.error("category membership failed", err.message);
      return { membership: index?.membership ?? new Map(), direct: index?.direct ?? new Map() };
    });
    const all: Item[] = [];
    for (let page = 1; page <= 20; page += 1) {
      const res = await listProducts(new URLSearchParams({ per_page: "100", page: String(page), orderby: "date", order: "desc" }));
      all.push(...res.items);
      if (page >= res.totalPages) break;
    }
    const popularity = new Map<number, number>();
    try {
      for (let page = 1; page <= 20; page += 1) {
        const res = await listProducts(new URLSearchParams({ per_page: "100", page: String(page), orderby: "popularity" }));
        for (const p of res.items) popularity.set(Number(p.id), popularity.size);
        if (page >= res.totalPages) break;
      }
    } catch (err) {
      console.error("popularity order failed", (err as Error).message);
      popularity.clear();
      index?.popularity.forEach((place, id) => popularity.set(id, place));
    }
    index = {
      at: Date.now(),
      popularity,
      items: all,
      membership,
      direct,
      haystacks: all.map((p) => fold([p.name, ...((p.categories as Array<{ name: string }>) ?? []).map((c) => c.name)].join(" "))),
    };
  })()
    .catch((err) => console.error("product index failed", err.message))
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Marks the list out of date (searches then go to the live store) but keeps it, so the shop's manual order still has products to work with. */
export function clearProductIndex() {
  if (index) index.at = 0;
}

/** True when the product is in one of the categories or in anything under them, as the store itself counts it. */
function inCategories(p: Item, categories: number[], membership: Map<number, Set<number>>) {
  if (!categories.length) return true;
  const known = membership.get(Number(p.id));
  if (known) return categories.some((id) => known.has(id));
  return (p.categories as Array<{ id: number }>).some((c) => categories.includes(c.id));
}

/** The categories a product is really tagged with, most specific first. Null when not known. */
export function realCategories(productId: number) {
  return index?.direct.get(productId) ?? null;
}

const idsOf = (param: string | null) => (param ?? "").split(",").filter(Boolean).map(Number);

/** Products the team has not placed yet come first (newest first, as in the list), then the placed ones in their order. */
export function applyOrder<T extends { id: unknown }>(items: T[], order: number[]): T[] {
  const place = new Map(order.map((id, i) => [id, i]));
  const unplaced = items.filter((p) => !place.has(Number(p.id)));
  const placed = items.filter((p) => place.has(Number(p.id))).sort((a, b) => place.get(Number(a.id))! - place.get(Number(b.id))!);
  return [...unplaced, ...placed];
}

/** Every shop product in a tab's categories (all of them when none are given), newest first, with the team's order applied. */
export async function orderedItems(categories: number[], order: number[], min?: number, max?: number): Promise<Item[] | null> {
  if (!index) await refreshProductIndex();
  if (!index) return null;
  const { membership } = index;
  const found = index.items.filter((p) => {
    if (!inCategories(p, categories, membership)) return false;
    const price = Number((p.prices as { price: string }).price);
    return !(min !== undefined && price < min) && !(max !== undefined && price > max);
  });
  return applyOrder(found, order);
}

/** One page of a tab in the team's order, as the shop asks for it. Null when the product list is not available. */
export async function orderedPage(params: URLSearchParams, order: number[]): Promise<Page | null> {
  const items = await orderedItems(
    idsOf(params.get("category")),
    order,
    params.has("min_price") ? Number(params.get("min_price")) : undefined,
    params.has("max_price") ? Number(params.get("max_price")) : undefined,
  );
  if (!items) return null;
  const perPage = Math.min(100, Math.max(1, Number(params.get("per_page")) || 24));
  const page = Math.max(1, Number(params.get("page")) || 1);
  return { items: items.slice((page - 1) * perPage, page * perPage), total: items.length, totalPages: Math.max(1, Math.ceil(items.length / perPage)) };
}

/**
 * Answers a shop search, or any list of a category, from memory. Null means: ask the live store.
 * Category lists are never left to the store while we know the real categories, even from an older copy:
 * its own category filter follows an outdated tree and mixes in products from other categories.
 */
export function searchIndex(params: URLSearchParams): Page | null {
  if (!index) return null;
  for (const key of params.keys()) if (!SUPPORTED.has(key)) return null;
  const orderby = params.get("orderby") || "date";
  if (!["date", "price", "title", "popularity"].includes(orderby)) return null;
  if (orderby === "popularity" && !index.popularity.size) return null;
  const term = fold(params.get("search") ?? "");
  const categories = idsOf(params.get("category"));
  if (term) {
    if (Date.now() - index.at > 3 * REFRESH_MS) return null;
  } else if (!categories.length || !index.membership.size) return null;

  const { haystacks, membership, popularity } = index;
  const words = term ? term.split(" ") : [];
  const min = params.has("min_price") ? Number(params.get("min_price")) : undefined;
  const max = params.has("max_price") ? Number(params.get("max_price")) : undefined;

  let items = index.items.filter((p, i) => {
    if (!words.every((w) => haystacks[i].includes(w))) return false;
    if (!inCategories(p, categories, membership)) return false;
    const price = Number((p.prices as { price: string }).price);
    if (min !== undefined && price < min) return false;
    if (max !== undefined && price > max) return false;
    return true;
  });

  // The list is kept newest first, so "date" needs no sorting.
  const dir = params.get("order") === "asc" ? 1 : -1;
  const price = (p: Item) => Number((p.prices as { price: string }).price);
  const place = (p: Item) => popularity.get(Number(p.id)) ?? popularity.size;
  if (orderby === "price") items = [...items].sort((a, b) => dir * (price(a) - price(b)));
  else if (orderby === "title") items = [...items].sort((a, b) => dir * String(a.name).localeCompare(String(b.name), "he"));
  else if (orderby === "popularity") items = [...items].sort((a, b) => place(a) - place(b));
  else if (dir === 1) items = [...items].reverse();

  const perPage = Math.min(100, Math.max(1, Number(params.get("per_page")) || 24));
  const page = Math.max(1, Number(params.get("page")) || 1);
  return { items: items.slice((page - 1) * perPage, page * perPage), total: items.length, totalPages: Math.max(1, Math.ceil(items.length / perPage)) };
}

export function startProductIndex() {
  void refreshProductIndex();
  setInterval(() => void refreshProductIndex(), REFRESH_MS).unref();
}
