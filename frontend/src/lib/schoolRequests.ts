import { adminRequest } from "./media";

/** A school's request as the admin sees it. Empty text means the school was not asked, or left it out. */
export type SchoolRequest = {
  id: string;
  kind: "bracelets" | "lecture";
  date: string;
  handledAt: string | null;
  /** The store order that charges for the delivery. Null on lectures and on requests from before it was charged. */
  orderId: number | null;
  /** The order's status in the store; null when the store did not say. */
  payment: { status: string; total: string } | null;
  delivery: string;
  school: string;
  city: string;
  street: string;
  contact: string;
  role: string;
  phone: string;
  email: string;
  bracelets: string;
  students: string;
  staff: string;
  classes: string;
  gender: string;
  ages: string;
  distribution: string;
  lecture: string;
  lectureDate: string;
  audience: string;
  lectureInterest: boolean;
  noLectureReason: string;
  notes: string;
};

export const adminSchoolRequests = {
  list: () => adminRequest<{ items: SchoolRequest[] }>("/school-requests"),
  setHandled: (id: string, handled: boolean) => adminRequest<{ handledAt: string | null }>(`/school-requests/${id}`, { method: "PATCH", body: JSON.stringify({ handled }) }),
};
