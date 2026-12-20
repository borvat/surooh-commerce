import { tone, type Tone, download, urlProps } from "./ui-tools";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Package,
  RefreshCw,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { toCsv } from "@/lib/warehouse-study";
import { localDate } from "@/lib/commerce";

export function Jump({
  href,
  children,
  className = "",
  title,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <Link {...urlProps(href)} className={className} title={title}>
      {children}
    </Link>
  );
}
export function Btn({
  children,
  variant = "secondary",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "solid";
}) {
  return (
    <button type="button" className={`control ${variant} ${className}`} {...rest}>
      {children}
    </button>
  );
}
export function IconBtn({
  title,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" aria-label={title} title={title} className="icon-btn" {...rest}>
      {children}
    </button>
  );
}
export function CopyText({ value }: { value: string | null }) {
  if (!value) return <>—</>;
  return (
    <button
      type="button"
      className="copy-text"
      title="نسخ"
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => toast.success("تم النسخ"))
          .catch(() => toast.error("تعذّر النسخ"))
      }
    >
      <bdi>{value}</bdi>
      <Copy size={14} />
    </button>
  );
}
export function Pill({
  children,
  color = "slate",
  dot = true,
}: {
  children: ReactNode;
  color?: Tone;
  dot?: boolean;
}) {
  return (
    <span className="pill" style={tone(color)}>
      {dot && <i />}
      {children}
    </span>
  );
}
export function Thumb({
  src,
  label = "",
  size = 48,
}: {
  src?: string | null | undefined;
  label?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <span className="thumb" style={{ width: size, height: size }}>
      {src && !failed ? (
        <img
          src={src}
          referrerPolicy="no-referrer"
          alt={label}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <Package size={Math.round(size * 0.42)} aria-label="لا صورة" />
      )}
    </span>
  );
}
export function Stat({
  title,
  value,
  foot,
  icon: Icon,
  color = "blue",
  onClick,
  active = false,
}: {
  title: string;
  value: ReactNode;
  foot?: ReactNode;
  icon: LucideIcon;
  color?: Tone;
  onClick?: () => void;
  active?: boolean;
}) {
  const content = (
    <>
      <div className="stat-heading">
        <span>{title}</span>
        <span className="stat-icon">
          <Icon size={20} />
        </span>
      </div>
      <b className="stat-value">{value}</b>
      {foot != null && <div className="muted">{foot}</div>}
    </>
  );
  return onClick ? (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="stat panel"
      style={tone(color)}
    >
      {content}
    </button>
  ) : (
    <div className="stat panel" style={tone(color)}>
      {content}
    </div>
  );
}
export function Notice({
  children,
  action,
  color = "blue",
  icon: Icon = AlertCircle,
}: {
  children: ReactNode;
  action?: ReactNode;
  color?: Tone;
  icon?: LucideIcon;
}) {
  return (
    <div className="notice" role={color === "red" ? "alert" : "status"} style={tone(color)}>
      <Icon size={23} />
      <div>{children}</div>
      {action}
    </div>
  );
}
export function Panel({
  title,
  children,
  tools,
  icon: Icon,
  hint,
  className = "",
}: {
  title?: ReactNode;
  children: ReactNode;
  tools?: ReactNode;
  icon?: LucideIcon;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || tools) && (
        <header className="panel-title">
          <div>
            {Icon && (
              <span className="section-icon">
                <Icon size={22} />
              </span>
            )}
            <div>
              <h2>{title}</h2>
              {hint && <p className="muted">{hint}</p>}
            </div>
          </div>
          {tools && <div className="controls">{tools}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
export function Modal({
  open,
  close,
  title,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent dir="rtl" aria-describedby={undefined} className="commerce-dialog">
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function SearchBox({
  value,
  change,
  label = "بحث",
}: {
  value: string;
  change: (s: string) => void;
  label?: string;
}) {
  return (
    <label className="searchbox">
      <Search size={17} />
      <input
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <IconBtn title="مسح البحث" onClick={() => change("")}>
          <X size={15} />
        </IconBtn>
      )}
    </label>
  );
}
export function Pages({
  size,
  total,
  page,
  setPage,
  children,
}: {
  size: number;
  total: number;
  page: number;
  setPage: (v: number) => void;
  children?: ReactNode;
}) {
  const max = Math.max(1, Math.ceil(total / size));
  const start = Math.max(1, Math.min(max - 2, page - 1));
  return (
    <footer className="pages">
      <span>
        عرض {total ? (page - 1) * size + 1 : 0} إلى {Math.min(page * size, total)} من أصل {total}
      </span>
      <div>
        <IconBtn title="السابق" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronRight size={17} />
        </IconBtn>
        {Array.from({ length: Math.min(3, max) }, (_, i) => start + i).map((n) => (
          <button
            type="button"
            key={n}
            aria-current={page === n ? "page" : undefined}
            onClick={() => setPage(n)}
          >
            {n}
          </button>
        ))}
        <IconBtn title="التالي" disabled={page >= max} onClick={() => setPage(page + 1)}>
          <ChevronLeft size={17} />
        </IconBtn>
      </div>
      {children}
    </footer>
  );
}
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="blank">
      <Package size={24} />
      <span>{children}</span>
      {action}
    </div>
  );
}
export function FileExport({
  name,
  headers,
  rows,
  children = "تصدير",
}: {
  name: string;
  headers: string[];
  rows: unknown[][];
  children?: ReactNode;
}) {
  return (
    <Btn
      onClick={() =>
        download(
          name + ".csv",
          "\uFEFF" +
            toCsv(
              headers,
              rows.map((row) =>
                row.map((cell) =>
                  typeof cell === "string" && /^\s*[=+@-]/.test(cell) ? "'" + cell : cell,
                ),
              ),
            ),
          "text/csv;charset=utf-8",
        )
      }
      disabled={!rows.length}
    >
      <Download size={16} />
      {children}
    </Btn>
  );
}
export type Health = {
  isLoading: boolean;
  isError: boolean;
  dataUpdatedAt: number;
  refetch: () => Promise<unknown>;
  error: unknown;
};
export function SourceHealth({ sources }: { sources: Health[] }) {
  const failed = sources.filter((s) => s.isError);
  if (!failed.length)
    return sources.some((s) => s.isLoading) ? (
      <div role="status" className="loading-bar" aria-label="جارٍ تحديث البيانات" />
    ) : null;
  const last = Math.min(...failed.map((s) => s.dataUpdatedAt));
  return (
    <Notice
      color="amber"
      action={
        <Btn onClick={() => failed.forEach((s) => void s.refetch())}>
          <RefreshCw size={16} />
          إعادة المحاولة
        </Btn>
      }
    >
      <strong>تعذّر تحديث بعض البيانات</strong>
      <p>
        {last
          ? `نعرض آخر قراءة ناجحة في ${localDate(new Date(last), true)}`
          : "بعض المصادر غير متاحة حتى تنجح القراءة الأولى"}
      </p>
    </Notice>
  );
}
export function Back({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Btn variant="ghost" onClick={onClick}>
      <ArrowLeft size={16} />
      {children}
    </Btn>
  );
}
