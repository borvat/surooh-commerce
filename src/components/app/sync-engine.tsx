import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/app/page";
import { fmtDate } from "@/components/app/ui-bits";
import {
  advanceBolSync,
  cancelBolSync,
  confirmEmptySync,
  enqueueBolSync,
} from "@/lib/bol.functions";
import { isActiveSync, type SyncState } from "@/lib/sync-engine";
import { listSyncEvents, listSyncJobs, listSyncPreview, type SyncJobRow } from "@/lib/sync-queries";

const labels: Record<SyncState, [string, "success" | "warning" | "danger" | "neutral"]> = {
  queued: ["في الطابور", "neutral"],
  running: ["قيد التنفيذ", "warning"],
  retry_wait: ["بانتظار إعادة المحاولة", "warning"],
  awaiting_confirmation: ["تأكيد مطلوب", "warning"],
  succeeded: ["مكتملة", "success"],
  partial: ["مكتملة جزئيًا", "warning"],
  failed: ["فشلت", "danger"],
  cancelled: ["ألغيت", "neutral"],
};
const errors: Record<string, string> = {
  RATE_LIMIT: "حد طلبات Bol",
  UPSTREAM_UNAVAILABLE: "خدمة Bol غير متاحة",
  NETWORK: "انقطاع الاتصال",
  AUTHORIZATION: "مشكلة في صلاحيات الحساب",
  INVALID_RESPONSE: "رد غير صالح من Bol",
  INTERNAL: "تعذر إكمال الخطوة",
  EMPTY_SNAPSHOT: "قائمة عروض فارغة",
  CONNECTION_OR_SNAPSHOT_CHANGED: "تغيّر الربط أو نسخة العروض",
  LEASE_EXHAUSTED: "انتهت محاولات الاستئناف",
};
const reasons: Record<string, string> = {
  DRIFT: "فرق قابل للمعاينة",
  MATCHED: "متطابق",
  ACCOUNT_UNVERIFIED: "الحساب غير مؤهل",
  FBB: "يديره Bol",
  INACTIVE: "عرض غير نشط",
  UNCONFIRMED: "ربط غير مؤكد",
  NO_STOCK_MODEL: "لا يوجد نموذج مخزون مؤكد",
  STALE_SNAPSHOT: "بيانات غير حديثة",
  UNKNOWN_REMOTE: "مخزون Bol غير معروف",
  MISSING_MASTER_REFERENCE: "مرجع أساسي مفقود",
};
function Pager({
  page,
  count,
  size,
  onPage,
}: {
  page: number;
  count: number;
  size: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <Button size="sm" variant="outline" disabled={page === 0} onClick={() => onPage(page - 1)}>
        السابق
      </Button>
      <span>
        {count} سجل · صفحة {page + 1}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={(page + 1) * size >= count}
        onClick={() => onPage(page + 1)}
      >
        التالي
      </Button>
    </div>
  );
}
function Preview({ channelId }: { channelId: string }) {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("DRIFT");
  const q = useQuery({
    queryKey: ["sync-preview", channelId, page, filter],
    queryFn: () => listSyncPreview(channelId, page, filter),
  });
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">معاينة المخزون والمراجع</h4>
        <select
          className="rounded border bg-background p-1 text-xs"
          aria-label="فلترة المعاينة"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="DRIFT">الفروقات</option>
          <option value="BLOCKED">المستبعدة أو الناقصة</option>
          <option value="MATCHED">المتطابقة</option>
          <option value="ALL">الكل</option>
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        قراءة فقط — الأرقام المقترحة تُحسب من المخزون المركزي وحدود الحساب. لا يتم إنشاء أمر إرسال
        أو تعديل السعر.
      </p>
      {q.isPending ? (
        <p className="text-xs">جارٍ التحميل…</p>
      ) : q.isError ? (
        <p className="text-xs text-destructive">تعذر تحميل المعاينة.</p>
      ) : (
        <>
          {!q.data.rows.length ? (
            <p className="text-xs text-muted-foreground">لا توجد نتائج لهذا الفلتر.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th className="p-2 text-start">العرض / SKU</th>
                    <th>Bol</th>
                    <th>صروح</th>
                    <th className="text-start">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.rows.map((r) => (
                    <tr key={r.id} className="border-b align-top">
                      <td className="p-2">
                        <div dir="ltr" className="text-start">
                          {r.external_ean ?? "—"}
                        </div>
                        <div className="text-muted-foreground">{r.product_sku ?? "—"}</div>
                      </td>
                      <td className="p-2 text-center">
                        {r.observed_qty ?? "؟"}
                        <div dir="ltr" className="text-muted-foreground">
                          {r.observed_reference ?? "—"}
                        </div>
                      </td>
                      <td className="p-2 text-center">
                        {r.desired_qty ?? "—"}
                        <div dir="ltr" className="text-muted-foreground">
                          {r.desired_reference ?? "—"}
                        </div>
                      </td>
                      <td className="p-2">{reasons[r.reason] ?? r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} count={q.data.count} size={25} onPage={setPage} />
        </>
      )}
    </div>
  );
}
function Events({ channelId, jobId }: { channelId: string; jobId: string }) {
  const [page, setPage] = useState(0);
  const q = useQuery({
    queryKey: ["sync-events", channelId, jobId, page],
    queryFn: () => listSyncEvents(channelId, jobId, page),
  });
  return (
    <div className="space-y-2 rounded border p-2 text-xs">
      <h4 className="font-semibold">سجل العملية</h4>
      {q.isPending ? (
        "جارٍ التحميل…"
      ) : q.isError ? (
        "تعذر تحميل السجل"
      ) : (
        <>
          {q.data.rows.map((e) => (
            <div className="flex flex-wrap justify-between gap-2 border-b pb-1" key={e.id}>
              <span>
                {e.phase === "snapshot" ? "العروض والمخزون" : "الكتالوج"} · {labels[e.state][0]}{" "}
                {e.attempt > 0 && `· محاولة ${e.attempt}`}
                {e.error_code && ` · ${errors[e.error_code] ?? e.error_code}`}
              </span>
              <span className="text-muted-foreground">{fmtDate(e.created_at)}</span>
            </div>
          ))}
          <Pager page={page} count={q.data.count} size={20} onPage={setPage} />
        </>
      )}
    </div>
  );
}
function JobStatus({ job }: { job: SyncJobRow }) {
  const result = job.snapshot_result as {
    imported?: number;
    deactivated?: number;
    fbb_items?: number;
  } | null;
  return (
    <div className="space-y-1 text-xs">
      <div className="flex items-center justify-between gap-2">
        <Tag tone={labels[job.state][1]}>{labels[job.state][0]}</Tag>
        <span>{job.phase === "snapshot" ? "العروض والمخزون" : "بيانات الكتالوج"}</span>
      </div>
      {job.error_code && (
        <p className="text-muted-foreground">{errors[job.error_code] ?? job.error_code}</p>
      )}
      {job.state === "retry_wait" && (
        <p>
          المحاولة التالية بعد {fmtDate(job.available_at)} · {job.attempt}/4
        </p>
      )}
      {job.state === "running" && (
        <p>محاولة {job.attempt}/4 · الاستئناف بعد انتهاء المهلة إذا انقطع التنفيذ.</p>
      )}
      {result && (
        <p>
          {result.imported ?? 0} عرض · {result.deactivated ?? 0} معطّل ·{" "}
          {result.fbb_items === undefined ? "FBB غير متاح" : `${result.fbb_items} سجل FBB`}
        </p>
      )}
      {job.phase === "catalog" && (
        <p>
          {job.catalog_processed} مكتمل · {job.catalog_failed + job.catalog_stale} يحتاج
          مراجعة/إعادة إثراء
        </p>
      )}
      <p className="text-muted-foreground">آخر تحديث: {fmtDate(job.updated_at)}</p>
    </div>
  );
}
export function SyncEnginePanel({
  channelId,
  isAdmin,
  connected,
  compact = false,
}: {
  channelId: string;
  isAdmin: boolean;
  connected: boolean;
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [eventJob, setEventJob] = useState<string | null>(null);
  const request = useRef<{ id: string; force: boolean } | null>(null);
  const enqueue = useServerFn(enqueueBolSync);
  const advance = useServerFn(advanceBolSync);
  const confirm = useServerFn(confirmEmptySync);
  const cancel = useServerFn(cancelBolSync);
  const latest = useQuery({
    queryKey: ["sync-jobs", channelId, 0],
    queryFn: () => listSyncJobs(channelId, 0),
    refetchInterval: (query) =>
      query.state.data?.rows.some((j) => isActiveSync(j.state)) ? 5000 : false,
  });
  const history = useQuery({
    queryKey: ["sync-jobs", channelId, historyPage],
    queryFn: () => listSyncJobs(channelId, historyPage),
    enabled: open,
  });
  const active = latest.data?.rows.find((j) => isActiveSync(j.state));
  const recent = active ?? latest.data?.rows[0];
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["sync-jobs", channelId] });
    void qc.invalidateQueries({ queryKey: ["sync-events", channelId] });
    void qc.invalidateQueries({ queryKey: ["sync-preview", channelId] });
    void qc.invalidateQueries({ queryKey: ["channels"] });
    void qc.invalidateQueries({ queryKey: ["catalog-listings"] });
    void qc.invalidateQueries({ queryKey: ["product-links"] });
    void qc.invalidateQueries({ queryKey: ["products-all"] });
    void qc.invalidateQueries({ queryKey: ["fbb-inventory", channelId] });
  };
  async function execute(jobId?: string, force = false, confirmEmpty = false) {
    setBusy(true);
    try {
      if (!jobId) {
        // Keep an ambiguous enqueue retry idempotent if its response is lost.
        if (!request.current || request.current.force !== force)
          request.current = { id: crypto.randomUUID(), force };
        jobId = await enqueue({ data: { channelId, requestId: request.current.id, force } });
        request.current = null;
      }
      if (confirmEmpty) await confirm({ data: { channelId, jobId } });
      // Bounded steps, no polling of Bol or automatic background execution.
      // More catalog batches can be resumed after navigation or a closed tab.
      for (let i = 0; i < 8; i++) {
        const r = await advance({ data: { channelId, jobId } });
        refresh();
        if (!r.progressed || r.state !== "queued") break;
      }
    } catch {
      toast.error("تعذر إكمال الخطوة. راجع حالة العملية المحفوظة قبل إعادة المحاولة.");
    } finally {
      refresh();
      setBusy(false);
    }
  }
  async function cancelJob(jobId: string) {
    if (!window.confirm("إلغاء المزامنة؟ البيانات المعتمدة سابقًا لن تتراجع.")) return;
    setCancelBusy(true);
    try {
      await cancel({ data: { channelId, jobId } });
    } catch {
      toast.error("تعذر إلغاء العملية.");
    } finally {
      refresh();
      setCancelBusy(false);
    }
  }
  const due =
    active &&
    (active.state === "queued" ||
      (active.state === "retry_wait" && Date.parse(active.available_at) <= Date.now()) ||
      (active.state === "running" &&
        active.lease_until &&
        Date.parse(active.lease_until) <= Date.now()));
  return (
    <section
      className="space-y-3 rounded-lg border bg-background/60 p-3"
      aria-label="محرك المزامنة"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Surooh Sync Engine</h3>
        <Tag>قراءة فقط</Tag>
      </div>
      {latest.isPending ? (
        <p className="text-xs">جارٍ تحميل الحالة…</p>
      ) : latest.isError ? (
        <p className="text-xs text-destructive">تعذر تحميل حالة المحرك.</p>
      ) : recent ? (
        <JobStatus job={recent} />
      ) : (
        <p className="text-xs text-muted-foreground">لم تبدأ مزامنة بعد.</p>
      )}
      {isAdmin && connected && !latest.isPending && !latest.isError && (
        <div className="flex flex-wrap gap-2">
          {!active ? (
            <>
              <Button size="sm" disabled={busy} onClick={() => execute()}>
                مزامنة العروض والمخزون
              </Button>
              {!compact && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => execute(undefined, true)}
                >
                  تحديث شامل للكتالوج
                </Button>
              )}
            </>
          ) : (
            <>
              {due && (
                <Button size="sm" disabled={busy || cancelBusy} onClick={() => execute(active.id)}>
                  استئناف
                </Button>
              )}
              {active.state === "awaiting_confirmation" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || cancelBusy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "إعادة قراءة الحساب. إذا بقيت القائمة فارغة ستُعطل العروض القديمة محليًا. هل تؤكد؟",
                      )
                    )
                      void execute(active.id, false, true);
                  }}
                >
                  تأكيد القائمة الفارغة
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={cancelBusy}
                onClick={() => cancelJob(active.id)}
              >
                إلغاء
              </Button>
            </>
          )}
          {busy && (
            <p role="status" className="w-full text-xs text-muted-foreground">
              جارٍ تنفيذ خطوة المزامنة…
            </p>
          )}
        </div>
      )}
      {isAdmin && !connected && active && (
        <Button
          size="sm"
          variant="outline"
          disabled={cancelBusy}
          onClick={() => cancelJob(active.id)}
        >
          إلغاء العملية المعلّقة
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        {!compact && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={preview}
            onClick={() => setPreview(!preview)}
          >
            معاينة الفروقات
          </Button>
        )}
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          سجل المزامنة
        </Button>
        <Button size="sm" variant="ghost" onClick={refresh}>
          تحديث الحالة
        </Button>
      </div>
      {preview && <Preview channelId={channelId} />}
      {open && (
        <div className="space-y-2">
          {history.isPending ? (
            <p className="text-xs">جارٍ التحميل…</p>
          ) : history.isError ? (
            <p className="text-xs text-destructive">تعذر تحميل السجل.</p>
          ) : (
            <>
              {!history.data.rows.length && (
                <p className="text-xs text-muted-foreground">لا توجد عمليات.</p>
              )}
              {history.data.rows.map((job) => (
                <div className="space-y-1 rounded border p-2" key={job.id}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span>{fmtDate(job.created_at)}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEventJob(eventJob === job.id ? null : job.id)}
                    >
                      التفاصيل
                    </Button>
                  </div>
                  <JobStatus job={job} />
                  {eventJob === job.id && (
                    <Events key={job.id} jobId={job.id} channelId={channelId} />
                  )}
                </div>
              ))}
              <Pager
                page={historyPage}
                count={history.data.count}
                size={10}
                onPage={setHistoryPage}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}
