import { useState, type CSSProperties } from "react";
export type Tone = "blue" | "green" | "red" | "amber" | "violet" | "slate" | "teal";
export const tone = (color: Tone = "blue") =>
  ({ "--tone": `var(--${color})`, "--wash": `var(--${color}-light)` }) as CSSProperties;
export function urlProps(href: string) {
  const [to, params] = href.split("?");
  return { to: to as never, search: Object.fromEntries(new URLSearchParams(params)) as never };
}
export function usePages<T>(rows: T[], key: string, size = 10) {
  const [state, set] = useState({ key, page: 1 });
  const page = Math.min(
    state.key === key ? state.page : 1,
    Math.max(1, Math.ceil(rows.length / size)),
  );
  return {
    visible: rows.slice((page - 1) * size, page * size),
    offset: (page - 1) * size,
    controls: { size, total: rows.length, page, setPage: (n: number) => set({ key, page: n }) },
  };
}
export function download(name: string, data: BlobPart, mime: string) {
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
