import { useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import { localDate } from "@/lib/commerce";
import { useSource, valueOf } from "@/lib/commerce-queries";
import { useFilters, labelOf } from "@/lib/commerce-ui";
import { scanPick, scanPack } from "@/lib/warehouse";
import { Btn, EmptyState, Panel, Pill, SourceHealth } from "../kit";
import { SelectFilter } from "../fields";

const states = {
  open: "مفتوحة",
  picking: "جارٍ الالتقاط",
  picked: "اكتمل الالتقاط",
  packing: "جارٍ التغليف",
  packed: "مغلّفة",
  cancelled: "ملغاة",
};

export function ComponentStation() {
  const { data: me } = useMe();
  const { canOperate, allowed } = usePermissions();
  const org = me?.orgId ?? "";
  const granted = allowed("الطلبات") && allowed("المستودع");
  const f = useFilters();
  const lists = useSource(
    "component-queues",
    () =>
      supabase
        .from("pick_lists")
        .select("*")
        .eq("organization_id", org)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .order("id"),
    granted,
    15000,
  );
  const queue = (lists.data ?? []).filter((row) => !row.assigned_to || row.assigned_to === me?.id);
  const selected = f.get("pick");
  const task = selected
    ? queue.find((row) => row.id === selected)
    : queue.length === 1
      ? queue[0]
      : undefined;
  const lines = useSource(
    `component-lines-${task?.id}`,
    () =>
      supabase
        .from("pick_list_lines")
        .select(
          "id,component_id,quantity_required,quantity_picked,quantity_packed,scan_verified_at,components(sku,barcode,name),warehouse_locations(code)",
        )
        .eq("organization_id", org)
        .eq("pick_list_id", task!.id)
        .order("id"),
    !!task && granted,
    15000,
  );
  const rows = (lines.data ?? []).map((row) => ({
    ...row,
    sku: row.components?.sku ?? "",
    barcode: row.components?.barcode ?? null,
  }));
  const mode = f.get("step") === "pack" ? "pack" : "pick";
  const [scan, setScan] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const reload = () => Promise.all([lines.refetch(), lists.refetch()]);
  const action = useMutation({
    mutationFn: async (code: string) => {
      const snapshot = rows.map((row) => ({ ...row }));
      const result = (mode === "pick" ? scanPick : scanPack)(snapshot, code);
      if (!result.ok)
        throw new Error(
          result.reason === "already_complete"
            ? mode === "pick"
              ? "اكتمل التقاط هذا الصنف"
              : "لا توجد قطع ملتقطة بانتظار التغليف"
            : "الرمز غير مطابق أو مرتبط بأكثر من مكوّن",
        );
      const line = rows[result.line_index]!;
      return valueOf(
        supabase.rpc("scan_pick_item", {
          _org: org,
          _line: line.id,
          _mode: mode,
          _code: code,
          _expected: mode === "pick" ? line.quantity_picked : line.quantity_packed,
          _request: crypto.randomUUID(),
        }),
      );
    },
    retry: false,
    onSuccess: () => {
      setScan("");
      toast.success(mode === "pick" ? "حُفظ التقاط قطعة" : "حُفظ تغليف قطعة");
    },
    onError: (e) =>
      toast.error(
        e instanceof Error ? e.message : "تعذّر حفظ المسح، راجع الأعداد قبل إعادة المحاولة",
      ),
    onSettled: async () => {
      try {
        await reload();
      } finally {
        busy.current = false;
        requestAnimationFrame(() => field.current?.focus());
      }
    },
  });
  const locked =
    !canOperate ||
    !granted ||
    !task ||
    task.status === "packed" ||
    !rows.length ||
    lists.isError ||
    lines.isError;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || busy.current || !scan.trim()) return;
    if (!selected && task) f.update({ pick: task.id });
    busy.current = true;
    action.mutate(scan.trim());
  }
  const picked = rows.reduce((n, r) => n + r.quantity_picked, 0);
  const packed = rows.reduce((n, r) => n + r.quantity_packed, 0);
  const needed = rows.reduce((n, r) => n + r.quantity_required, 0);
  if (!granted) return <EmptyState>يتطلب الالتقاط صلاحية الطلبات والمستودع.</EmptyState>;
  return (
    <Panel
      title="التقاط المكوّنات وتغليفها"
      hint="يسجّل المسح تقدّم القائمة فقط. يبقى خصم المخزون مرتبطًا بالطلب."
      icon={ScanBarcode}
    >
      <div className="stack pad">
        <SourceHealth sources={[lists, lines]} />
        {lists.data && !queue.length && (
          <EmptyState>لا توجد قوائم التقاط متاحة لك في هذه الشركة.</EmptyState>
        )}
        {!!queue.length && (
          <div className="toolbar">
            <SelectFilter
              label="قائمة الالتقاط"
              value={task?.id ?? ""}
              options={queue.map(
                (q) =>
                  [
                    q.id,
                    `${q.id.slice(-8)} · ${localDate(q.created_at)} · ${labelOf(q.status, states)}`,
                  ] as const,
              )}
              placeholder={task ? "" : "اختر قائمة"}
              change={(pick) => {
                setScan("");
                f.update({ pick, step: "" });
              }}
            />
            {task && (
              <Pill color={task.status === "packed" ? "green" : "blue"}>
                {labelOf(task.status, states)}
              </Pill>
            )}
          </div>
        )}
        {task && lines.data && (
          <>
            <div className="toolbar">
              <div className="controls">
                <Btn
                  onClick={() => {
                    setScan("");
                    f.update({ pick: task.id, step: "pick" });
                  }}
                  disabled={action.isPending}
                  aria-pressed={mode === "pick"}
                  variant={mode === "pick" ? "primary" : "secondary"}
                >
                  التقاط
                </Btn>
                <Btn
                  onClick={() => {
                    setScan("");
                    f.update({ pick: task.id, step: "pack" });
                  }}
                  disabled={action.isPending}
                  aria-pressed={mode === "pack"}
                  variant={mode === "pack" ? "primary" : "secondary"}
                >
                  تغليف
                </Btn>
              </div>
              <b role="status">
                المطلوب {needed} · الملتقط {picked} · المغلّف {packed}
              </b>
            </div>
            {!locked && (
              <form className="controls" onSubmit={submit}>
                <label className="field flex-1" htmlFor="component-scan">
                  باركود المكوّن أو SKU
                  <input
                    id="component-scan"
                    ref={field}
                    dir="ltr"
                    maxLength={200}
                    required
                    autoComplete="off"
                    disabled={action.isPending}
                    value={scan}
                    onChange={(event) => setScan(event.target.value)}
                  />
                </label>
                <Btn disabled={action.isPending || !scan.trim()} type="submit" variant="primary">
                  {action.isPending ? "جارٍ الحفظ…" : "تسجيل المسح"}
                </Btn>
              </form>
            )}
            {!rows.length ? (
              <EmptyState>القائمة خالية من المكوّنات.</EmptyState>
            ) : (
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {["المكوّن", "SKU", "الموقع", "المطلوب", "الملتقط", "المغلّف", "آخر مسح"].map(
                        (t) => (
                          <th key={t}>{t}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.components?.name ?? "غير متاح"}</td>
                        <td dir="ltr">{row.sku}</td>
                        <td>{row.warehouse_locations?.code ?? "—"}</td>
                        <td>{row.quantity_required}</td>
                        <td>{row.quantity_picked}</td>
                        <td>{row.quantity_packed}</td>
                        <td>{localDate(row.scan_verified_at, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
