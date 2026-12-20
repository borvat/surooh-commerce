export const n = (v: number | null | undefined) => (v ?? 0).toLocaleString("en-US");

export const movementTone: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = {
  receipt: "success",
  return: "success",
  adjustment: "info",
  reservation: "warning",
  release: "neutral",
  sale: "neutral",
  damaged: "danger",
};

export function fmtDate(s: string | null | undefined) {
  if (!s) return "—";
  return new Date(s).toLocaleString("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" });
}
