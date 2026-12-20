import type { Tables } from "@/integrations/supabase/types";
type Reader = Pick<
  Tables<"sales_channels">,
  | "id"
  | "status"
  | "provider"
  | "is_demo"
  | "active"
  | "retailer_name"
  | "retailer_info"
  | "retailer_synced_at"
>;

// A user-editable shop label is not an account identifier. A deployed
// operator can additionally pin the UUID in the server configuration.
export function approvedReader(c: Reader, env: Record<string, string | undefined> = process.env) {
  if (env["VITE_ISOLATED_DEMO"] === "true" || env["ISOLATED_COMMERCE"] === "true") return false;
  if (
    c.provider !== "bol" ||
    c.is_demo ||
    !c.active ||
    c.status !== "connected" ||
    !c.retailer_synced_at
  )
    return false;
  const pin = env["BOL_READ_CHANNEL_ID"];
  if (pin && c.id !== pin) return false;
  const info = c.retailer_info;
  const display =
    info && typeof info === "object" && !Array.isArray(info) ? info["displayName"] : null;
  return (
    String(display ?? c.retailer_name ?? "")
      .trim()
      .toUpperCase() === "IBBO"
  );
}
export async function readerToken(channelId: string, until?: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: channel, error } = await supabaseAdmin
    .from("sales_channels")
    .select(
      "id,organization_id,status,provider,active,is_demo,retailer_name,retailer_info,retailer_synced_at",
    )
    .eq("id", channelId)
    .maybeSingle();
  if (error || !channel || !approvedReader(channel))
    throw new Error("هذه القناة خارج نطاق القراءة المصرّح به");
  const { data: credential } = await supabaseAdmin
    .from("channel_credentials")
    .select("client_id,secret_ciphertext,secret_iv")
    .eq("channel_id", channelId)
    .eq("organization_id", channel.organization_id)
    .maybeSingle();
  if (!credential) throw new Error("بيانات ربط القناة غير متوفرة");
  const { decryptSecret, bolToken } = await import("./bol.server");
  return bolToken(
    credential.client_id,
    await decryptSecret(credential.secret_ciphertext, credential.secret_iv),
    until,
  );
}
