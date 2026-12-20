import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Bell,
  BookOpen,
  DatabaseBackup,
  Download,
  Languages,
  Save,
  Settings2,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useMe, usePermissions } from "@/lib/auth";
import { localDate } from "@/lib/commerce";
import { civilDay } from "@/lib/order-view";
import { useChange, useSource, valueOf } from "@/lib/commerce-queries";
import { labels, languages, currencies, reportDate, secondaryValue } from "@/lib/report-language";
import { Btn, Jump, Notice, Panel, Pill, SourceHealth } from "@/components/commerce/kit";
import { Field, Input } from "@/components/commerce/fields";
import { download } from "@/components/commerce/ui-tools";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "الإعدادات العامة · منصتي" }] }),
  component: SettingsPage,
});
type Settings = Tables<"platform_settings">;
function EditOptions({ stored, company }: { stored?: Settings | undefined; company: string }) {
  const { isAdmin, role } = usePermissions();
  const owner = role === "owner";
  const [lang, changeLang] = useState(stored?.language ?? "ar");
  const [currency, changeCurrency] = useState(stored?.currency ?? "EUR");
  const [alerts, changeAlerts] = useState(stored?.notifications ?? true);
  const [backups, changeBackups] = useState(stored?.backup_enabled ?? true);
  const [rate, setRate] = useState(stored?.reporting_rate?.toString() ?? "");
  const [date, setDate] = useState(stored?.rate_date ?? "");
  const save = useChange();
  const snapshot = useChange();
  const persist = () =>
    save.run(async () => {
      await valueOf(
        supabase.rpc("save_preferences", {
          _org: company,
          _data: {
            language: lang,
            currency,
            rate: currency !== "EUR" && rate ? Number(rate) : null,
            date: currency !== "EUR" && date ? date : null,
            notifications: alerts,
            backups,
            revision: stored?.updated_at ?? null,
          },
        }),
      );
    }, "حُفظت إعدادات الشركة");
  const exportStock = () =>
    snapshot.run(async () => {
      const value = await valueOf(supabase.rpc("inventory_snapshot", { _org: company }));
      if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        value["organization_id"] !== company ||
        !Array.isArray(value["mothers"])
      )
        throw new Error("تعذّر التحقق من ملف المخزون");
      download(
        "inventory-" + company + "-" + civilDay(new Date()) + ".json",
        JSON.stringify(value),
        "application/json;charset=utf-8",
      );
    }, "تم تجهيز ملف المخزون للتنزيل");
  const converting = currency !== "EUR";
  const sample = secondaryValue(10000, {
    currency,
    reporting_rate: Number(rate),
    rate_date: date,
    language: lang,
  });
  const pending = save.pending || snapshot.pending;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        persist();
      }}
    >
      <Panel
        title="لغة المستندات وعملة التقارير"
        icon={Languages}
        hint="تعتمد الطلبات والفواتير اليورو. تبقى واجهة الإدارة بالعربية."
      >
        <div className="pad stack">
          <fieldset className="fields" disabled={pending || !isAdmin}>
            <Field label="لغة الفواتير الجديدة وتقارير المبيعات">
              <select value={lang} onChange={(e) => changeLang(e.target.value)}>
                {Object.entries(languages).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="عملة العرض الإضافية">
              <select
                value={currency}
                onChange={(e) => {
                  changeCurrency(e.target.value);
                  setRate("");
                  setDate("");
                }}
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c === "EUR" ? "EUR · اليورو فقط" : c}
                  </option>
                ))}
              </select>
            </Field>
            {converting && (
              <>
                <Input
                  type="number"
                  label={currency + " لكل يورو"}
                  step="0.000001"
                  min="0.000001"
                  max="999999.999999"
                  value={rate}
                  required
                  onChange={(e) => setRate(e.target.value)}
                />
                <Input
                  type="date"
                  label="تاريخ سعر الصرف"
                  required
                  value={date}
                  max={civilDay(new Date())}
                  onChange={(e) => setDate(e.target.value)}
                />
              </>
            )}
          </fieldset>
          <div className="toolbar preview-strip">
            <span>معاينة المستند</span>
            <bdi>
              {labels(lang).invoice} · {reportDate(new Date(), lang)}
            </bdi>
            <bdi>100,00 € {sample}</bdi>
          </div>
          {converting && (
            <small className="muted">
              يُستخدم السعر اليدوي المؤرّخ للعرض التقريبي في الملخّص. تبقى القيم الأصلية والفواتير
              باليورو.
            </small>
          )}
        </div>
      </Panel>
      <div className="split split-even">
        <Panel title="التنبيهات" icon={Bell}>
          <div className="pad stack">
            <label className="controls">
              <input
                className="setting-check"
                type="checkbox"
                disabled={pending || !isAdmin}
                checked={alerts}
                onChange={(e) => changeAlerts(e.target.checked)}
              />{" "}
              إظهار شارة التنبيهات
            </label>
            <p className="muted">
              تشمل الرسائل غير المقروءة وتنبيهات المخزون. تظل التنبيهات متاحة عند فتح الجرس.
            </p>
          </div>
        </Panel>
        <Panel title="النسخ الاحتياطي" icon={DatabaseBackup}>
          <div className="pad stack">
            <label className="controls">
              <input
                className="setting-check"
                type="checkbox"
                disabled={pending || !owner}
                checked={backups}
                onChange={(e) => changeBackups(e.target.checked)}
              />{" "}
              السماح بنسخة مخزون يدوية
            </label>
            <p className="muted">
              يتضمن ملف JSON الأصناف والأولاد والتركيبات والمواقع والجرد وحركة الرصيد. تُدار استعادة
              قاعدة البيانات الكاملة بشكل منفصل.
            </p>
            {owner ? (
              <Btn
                disabled={pending || !backups || stored?.backup_enabled === false}
                onClick={exportStock}
              >
                <Download size={16} />{" "}
                {snapshot.pending ? "يجري تجهيز الملف…" : "تنزيل نسخة المخزون"}
              </Btn>
            ) : (
              <small>النسخ للمشرف العام فقط</small>
            )}
            <small className="muted">
              آخر تجهيز للنسخة · {localDate(stored?.last_inventory_export ?? null, true)}
            </small>
          </div>
        </Panel>
      </div>
      <div className="toolbar">
        <small className="muted">آخر تعديل · {localDate(stored?.updated_at ?? null, true)}</small>
        {isAdmin ? (
          <Btn disabled={pending} type="submit" variant="primary">
            <Save size={17} /> حفظ الإعدادات
          </Btn>
        ) : (
          <Pill>للقراءة فقط</Pill>
        )}
      </div>
    </form>
  );
}
function SettingsPage() {
  const { data: me } = useMe();
  const { routeAllowed } = usePermissions();
  const settings = useSource("platform-settings", () =>
    supabase.from("platform_settings").select("*").eq("organization_id", me!.orgId),
  );
  const stored = settings.data?.[0];
  const links = [
    ["/store", "تسجيل المتجر والفواتير"],
    ["/users", "المستخدمون والصلاحيات"],
    ["/warehouse", "المستودعات"],
    ["/channels", "حسابات القنوات والمزامنة"],
    ["/movements", "سجل حركات المكوّنات"],
    ["/import", "استيراد CSV"],
    ["/mappings", "ربط العروض"],
    ["/diagnostics", "اختبار نظام المكوّنات"],
  ];
  return (
    <div className="stack">
      <SourceHealth sources={[settings]} />
      <Notice>
        <div className="controls">
          <Settings2 size={20} /> تُطبّق هذه الإعدادات على <strong>{me?.company?.name}</strong> فقط.
        </div>
      </Notice>
      {settings.data && me?.orgId && (
        <EditOptions key={me.orgId + stored?.updated_at} stored={stored} company={me.orgId} />
      )}
      <Panel title="إعدادات مرتبطة" icon={SlidersHorizontal}>
        <nav className="pad related-settings">
          {links
            .filter(([path]) => routeAllowed(path!))
            .map(([path, label]) => (
              <Jump className="control" href={path!} key={path}>
                {label}
              </Jump>
            ))}
        </nav>
      </Panel>
      <Panel title="قواعد المخزون والمزامنة" icon={BookOpen}>
        <div className="pad stack">
          <div>
            ترث عروض المنتج رصيد الأم. تتحدد كمية الباكيت بعدد القطع، وتحدّ المكونات من الكمية
            المتاحة للمجموعة. يبقى لكل لون أو مقاس مخزونه.
          </div>
          <div>
            تُقدَّم التصحيحات اليدوية على بيانات القناة، وتحتاج العلاقات المقترحة إلى تأكيد.
          </div>
          <div className="controls">
            <ShieldCheck size={18} /> اتصال bol للقراءة فقط. لا تُرسل المنصة أي تعديل على الأسعار أو
            الكميات.
          </div>
        </div>
      </Panel>
    </div>
  );
}
