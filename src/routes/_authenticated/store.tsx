import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Store, CheckCircle2, AlertTriangle, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Page, Card, Tag } from "@/components/app/page";
import { F } from "@/components/app/merchant";
import { fmtDate } from "@/components/app/ui-bits";
import {
  listChannels,
  getMyOrg,
  setStoreProfile,
  setOrgProfile,
  setChannelAutoSync,
  listSyncRuns,
  errMsg,
} from "@/lib/inventory";
import { usePermissions } from "@/lib/auth";
import {
  STORE_FIELDS,
  STORE_SECTIONS,
  storeCompleteness,
  storeDisplayName,
  type StoreProfile,
} from "@/lib/store-profile";
import { syncStatusLabel } from "@/lib/auto-sync";

export const Route = createFileRoute("/_authenticated/store")({
  head: () => ({
    meta: [
      { title: "تسجيل المتجر · QNAN" },
      { name: "description", content: "الخطوة الأولى: اسم المتجر وبياناته وشعاره وكل ما عنه." },
    ],
  }),
  component: StorePage,
});

async function resizeLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const s = Math.min(1, 400 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL("image/png");
}

type Channel = Awaited<ReturnType<typeof listChannels>>[number] &
  StoreProfile & {
    auto_sync_enabled?: boolean;
    sync_interval_minutes?: number;
    sync_status?: string;
    sync_error?: string | null;
    last_auto_sync_at?: string | null;
    next_sync_at?: string | null;
    retailer_name?: string | null;
    account_label?: string | null;
  };

function StoreForm({ channel }: { channel: Channel }) {
  const qc = useQueryClient();
  const { isAdmin } = usePermissions();
  const [f, setF] = useState<StoreProfile>({});
  useEffect(() => {
    const init: StoreProfile = {};
    for (const field of STORE_FIELDS) init[field.key] = channel[field.key] ?? "";
    init.logo_data = channel.logo_data ?? "";
    if (!init.store_name) init.store_name = channel.retailer_name ?? "";
    setF(init);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id]);
  const completeness = storeCompleteness(f);
  const save = useMutation({
    mutationFn: () => setStoreProfile(channel.id, f as Record<string, unknown>),
    onSuccess: () => {
      toast.success("تم حفظ بيانات المتجر");
      qc.invalidateQueries({ queryKey: ["channels"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const runs = useQuery({
    queryKey: ["sync-runs", channel.id],
    queryFn: () => listSyncRuns(channel.id),
  });
  const [interval, setIntervalMin] = useState(channel.sync_interval_minutes ?? 15);
  const autoSync = useMutation({
    mutationFn: (v: { enabled: boolean; minutes: number }) =>
      setChannelAutoSync(channel.id, v.enabled, v.minutes),
    onSuccess: () => {
      toast.success("تم حفظ إعدادات المزامنة التلقائية");
      qc.invalidateQueries({ queryKey: ["channels"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {f.logo_data ? (
            <img src={f.logo_data} alt="" className="h-14 w-14 rounded object-contain" />
          ) : (
            <Store className="h-10 w-10 text-primary" />
          )}
          <div>
            <div className="text-lg font-semibold">
              {storeDisplayName({ ...channel, store_name: f.store_name })}
            </div>
            <div className="text-xs text-muted-foreground">
              {channel.retailer_name ? `لدى bol: ${channel.retailer_name} · ` : ""}
              اكتمال التسجيل {completeness.percent}%
            </div>
          </div>
        </div>
        {completeness.complete ? (
          <Tag tone="success">تسجيل مكتمل</Tag>
        ) : (
          <Tag tone="danger">ناقص: {completeness.missing.join("، ")}</Tag>
        )}
      </div>
      <div className="h-2 overflow-hidden rounded bg-muted">
        <div className="h-full bg-primary" style={{ width: `${completeness.percent}%` }} />
      </div>

      <F label="شعار المتجر (Logo) *">
        <div className="flex items-center gap-3">
          {f.logo_data && (
            <img src={f.logo_data} alt="" className="h-16 w-16 rounded border object-contain" />
          )}
          <Input
            type="file"
            accept="image/*"
            disabled={!isAdmin}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setF({ ...f, logo_data: await resizeLogo(file) });
            }}
          />
          {f.logo_data && isAdmin && (
            <Button variant="ghost" size="sm" onClick={() => setF({ ...f, logo_data: "" })}>
              إزالة
            </Button>
          )}
        </div>
      </F>

      {STORE_SECTIONS.map((section) => (
        <fieldset key={section.id} className="grid gap-3">
          <legend className="mb-1 text-sm font-semibold">{section.label}</legend>
          <div className="grid gap-3 md:grid-cols-2">
            {STORE_FIELDS.filter((x) => x.section === section.id).map((field) => (
              <F key={field.key} label={`${field.label}${field.required ? " *" : ""}`}>
                <Input
                  dir={field.ltr ? "ltr" : undefined}
                  disabled={!isAdmin}
                  value={f[field.key] ?? ""}
                  onChange={(e) => setF({ ...f, [field.key]: e.target.value })}
                />
              </F>
            ))}
          </div>
        </fieldset>
      ))}

      {isAdmin && (
        <div>
          <Button size="lg" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "جارٍ الحفظ…" : "حفظ تسجيل المتجر"}
          </Button>
        </div>
      )}

      <div className="rounded-lg border p-3">
        <div className="mb-2 flex items-center gap-2 font-medium">
          <RefreshCcw className="h-4 w-4" /> المزامنة التلقائية مع bol
        </div>
        <p className="text-sm text-muted-foreground">
          {syncStatusLabel(channel)} — العروض والمخزون والطلبات تُسحب تلقائياً، بلا زر.
          {channel.last_auto_sync_at
            ? ` آخر مزامنة: ${fmtDate(channel.last_auto_sync_at)}.`
            : " لم تتم مزامنة تلقائية بعد."}
          {channel.next_sync_at && channel.auto_sync_enabled !== false
            ? ` التالية: ${fmtDate(channel.next_sync_at)}.`
            : ""}
        </p>
        {channel.sync_status === "error" && channel.sync_error && (
          <p className="mt-2 flex items-center gap-2 rounded bg-destructive/10 p-2 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {channel.sync_error}
          </p>
        )}
        {isAdmin && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={channel.auto_sync_enabled !== false}
                onChange={(e) => autoSync.mutate({ enabled: e.target.checked, minutes: interval })}
              />
              مفعّلة
            </label>
            <select
              className="h-9 rounded border bg-background px-2 text-sm"
              value={interval}
              onChange={(e) => {
                const minutes = Number(e.target.value);
                setIntervalMin(minutes);
                autoSync.mutate({ enabled: channel.auto_sync_enabled !== false, minutes });
              }}
            >
              {[5, 15, 30, 60, 180, 360].map((m) => (
                <option key={m} value={m}>
                  كل {m} دقيقة
                </option>
              ))}
            </select>
          </div>
        )}
        {(runs.data ?? []).length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
            {(runs.data ?? []).map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                {r.status === "success" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                )}
                {fmtDate(r.started_at)} · {r.trigger === "manual" ? "يدوية" : "تلقائية"} ·{" "}
                {r.status === "success"
                  ? `${r.offers_imported ?? 0} عرض · ${r.orders_imported ?? 0} طلب جديد`
                  : (r.message ?? r.status)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function OrgForm() {
  const qc = useQueryClient();
  const { isAdmin } = usePermissions();
  const org = useQuery({ queryKey: ["org"], queryFn: getMyOrg });
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!org.data) return;
    const o = org.data as unknown as Record<string, string | null>;
    setF({
      name: o["name"] ?? "",
      legal_name: o["legal_name"] ?? "",
      trade_name: o["trade_name"] ?? "",
      kvk_number: o["kvk_number"] ?? "",
      vat_number: o["vat_number"] ?? "",
      address_line1: o["address_line1"] ?? "",
      postal_code: o["postal_code"] ?? "",
      city: o["city"] ?? "",
      country: o["country"] ?? "NL",
      contact_email: o["contact_email"] ?? "",
      contact_phone: o["contact_phone"] ?? "",
      website: o["website"] ?? "",
      description: o["description"] ?? "",
      logo_data: o["logo_data"] ?? "",
    });
  }, [org.data]);
  const save = useMutation({
    mutationFn: () => setOrgProfile(org.data!.id, f),
    onSuccess: () => {
      toast.success("تم حفظ بيانات الشركة");
      qc.invalidateQueries({ queryKey: ["org"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!org.data) return null;
  const fields: [string, string, boolean?][] = [
    ["name", "اسم الشركة"],
    ["legal_name", "اسم الشركة النظامي"],
    ["trade_name", "الاسم التجاري"],
    ["kvk_number", "رقم KvK", true],
    ["vat_number", "رقم الضريبة (BTW / VAT)", true],
    ["address_line1", "الشارع ورقم البناء"],
    ["postal_code", "الرمز البريدي", true],
    ["city", "المدينة"],
    ["country", "الدولة", true],
    ["contact_email", "البريد الإلكتروني", true],
    ["contact_phone", "الهاتف", true],
    ["website", "الموقع", true],
    ["description", "وصف الشركة"],
  ];
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {f["logo_data"] ? (
          <img src={f["logo_data"]} alt="" className="h-14 w-14 rounded object-contain" />
        ) : (
          <Store className="h-10 w-10 text-primary" />
        )}
        <div>
          <div className="text-lg font-semibold">الشركة الأم: {f["name"] || "…"}</div>
          <div className="text-xs text-muted-foreground">
            بيانات الشركة التي تملك المتاجر — تُستخدم افتراضياً لكل متجر.
          </div>
        </div>
      </div>
      <F label="شعار الشركة (Logo)">
        <div className="flex items-center gap-3">
          {f["logo_data"] && (
            <img src={f["logo_data"]} alt="" className="h-16 w-16 rounded border object-contain" />
          )}
          <Input
            type="file"
            accept="image/*"
            disabled={!isAdmin}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setF({ ...f, logo_data: await resizeLogo(file) });
            }}
          />
        </div>
      </F>
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map(([k, label, ltr]) => (
          <F key={k} label={label}>
            <Input
              dir={ltr ? "ltr" : undefined}
              disabled={!isAdmin}
              value={f[k] ?? ""}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
            />
          </F>
        ))}
      </div>
      {isAdmin && (
        <div>
          <Button size="lg" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "جارٍ الحفظ…" : "حفظ بيانات الشركة"}
          </Button>
        </div>
      )}
    </Card>
  );
}

function StorePage() {
  const channels = useQuery({ queryKey: ["channels"], queryFn: listChannels });
  const list = (channels.data ?? []) as Channel[];
  return (
    <Page
      title="تسجيل المتجر"
      intro="الخطوة الأولى: اسم المتجر وبياناته وشعاره وكل ما عنه — لكل حساب. بعدها اربط bol من حسابات bol، والمزامنة تصير تلقائية."
    >
      <div className="grid gap-4">
        <OrgForm />
        {list.map((c) => (
          <StoreForm key={c.id} channel={c} />
        ))}
        {channels.isSuccess && list.length === 0 && (
          <Card>
            لا حسابات بعد — أنشئ حساباً من{" "}
            <Link to="/channels" className="text-primary underline">
              حسابات bol
            </Link>
            .
          </Card>
        )}
      </div>
    </Page>
  );
}
