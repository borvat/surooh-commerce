import { useLocation, useNavigate } from "@tanstack/react-router";
export function useFilters() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(
    Object.entries(search)
      .filter(([, v]) => v != null)
      .map(([k, v]) => [k, String(v)]),
  );
  const get = (name: string, fallback = "") => params.get(name) ?? fallback;
  function update(values: Record<string, string | undefined>, replace = true) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    void navigate({
      to: pathname as never,
      search: Object.fromEntries(next) as never,
      replace,
      resetScroll: !replace,
    });
  }
  const href = (values: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return pathname + (next.size ? "?" + next.toString() : "");
  };
  return { get, update, href, key: params.toString() };
}
export const textField = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim() || null;
export const numeric = (data: FormData, name: string, scale = 1) => {
  const v = textField(data, name);
  if (v == null) return null;
  const amount = Number(v.replace(",", "."));
  if (!Number.isFinite(amount)) throw new Error("تأكد من القيم الرقمية");
  return Math.round(amount * scale);
};
export const moneyField = (data: FormData, name: string) => numeric(data, name, 100);
export const moneyInput = (value?: number | null) =>
  value == null ? "" : (value / 100).toFixed(2);
export const pickAll = (selected: string[], ids: string[]) =>
  ids.every((id) => selected.includes(id))
    ? selected.filter((id) => !ids.includes(id))
    : [...new Set([...selected, ...ids])];
export const distinct = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((v): v is string => !!v)),
];
export function labelOf(value: string | null | undefined, labels: Record<string, string>) {
  return value == null ? "—" : (labels[value] ?? value);
}
