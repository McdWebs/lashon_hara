import { adminRequest } from "./media";

export type Count = { name: string; count: number };
export type LeftOrder = {
  id: number;
  name: string;
  phone: string;
  email: string;
  total: number;
  items: string;
  createdAt: string;
  ageMin: number;
  status: "inprogress" | "declined" | "cancelled" | "left";
};

export type Stats = {
  days: number;
  from: string;
  to: string;
  tracking: { live: boolean; since: string | null };
  kpi: { revenue: number; orders: number; avgOrder: number; units: number; visitors: number; pageViews: number; conversion: number | null; lost: number; lostValue: number; declined: number };
  perDay: Array<{ date: string; revenue: number; orders: number; visitors: number }>;
  funnel: Array<{ key: string; label: string; count: number }>;
  traffic: { hours: number[]; devices: Count[]; countries: Count[]; referrers: Count[]; campaigns: Count[]; pages: Count[] };
  products: Array<{ name: string; qty: number; revenue: number }>;
  cities: Count[];
  coupons: Count[];
  left: LeftOrder[];
};

export const adminStats = {
  get: (days: number) => adminRequest<Stats>(`/stats?days=${days}`),
};
