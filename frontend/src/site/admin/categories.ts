import { adminCategories } from "../../lib/adminConfig";
import { decodeHtmlEntities } from "../../lib/html";

export type PickableCategory = { id: number; name: string; count: number };

/** Every category in the store, for the admin's pickers and names. The shop's public list leaves many sub-categories out. */
export async function fetchAllCategories(): Promise<PickableCategory[]> {
  return (await adminCategories.list()).items.map((c) => ({ id: c.id, name: decodeHtmlEntities(c.name), count: c.count }));
}
