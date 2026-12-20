import type { Tables } from "@/integrations/supabase/types";
import type { Role } from "./inventory";
import { roles } from "./auth";
import type { Tone } from "@/components/commerce/ui-tools";
export type Member = Tables<"company_directory">;
export type Activity = Tables<"member_activity">;
export type Request = Tables<"institution_requests">;
export const membershipState = (m: Pick<Member, "disabled" | "assignment_pending">) =>
  m.disabled ? "off" : m.assignment_pending ? "pending" : "active";
export const membershipLabels = { off: "موقوف", pending: "بانتظار إسناد متجر", active: "نشط" };
export const memberName = (v: Member) => v.display_name || v.email?.split("@")[0] || "عضو";
export const roleTone: Record<Role, Tone> = {
  owner: "violet",
  admin: "blue",
  ops: "amber",
  warehouse: "teal",
  accounting: "green",
  purchasing: "blue",
  viewer: "slate",
  readonly: "slate",
};
export const labelRole = (v: Member) => (v.role ? roles[v.role] : "—");
