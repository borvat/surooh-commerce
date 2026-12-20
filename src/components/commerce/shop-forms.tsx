import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Field, FormEnd, Input, ImageUpload } from "./fields";
import { Modal, Notice } from "./kit";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { saveBolCredentials, syncBolChannelNow } from "@/lib/bol.functions";
import { textField, numeric, moneyInput } from "@/lib/commerce-ui";
import { useChange, valueOf } from "@/lib/commerce-queries";
import type { Store, InvoiceSetup } from "@/lib/store-setup";
export const lab = import.meta.env["VITE_ISOLATED_DEMO"] === "true";
const titles = {
  profile: "تعديل بيانات المتجر",
  invoicing: "قالب فواتير الشركة",
  supervisor: "المشرف على المتجر",
  pause: "إيقاف المتجر",
  activate: "تفعيل المتجر",
  link: "ربط حساب bol",
};
export type ShopDialog = keyof typeof titles;
async function invoiceLogo(src: string | null) {
  if (!src) return null;
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 240;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّرت معالجة الشعار");
  const scale = Math.min(480 / image.width, 240 / image.height);
  const w = image.width * scale,
    h = image.height * scale;
  ctx.drawImage(image, (480 - w) / 2, (240 - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}
export function ShopForms({
  mode,
  s,
  config,
  admins,
  close,
}: {
  mode: ShopDialog;
  s: Store;
  config: InvoiceSetup | undefined;
  admins: { id: string; name: string }[];
  close: () => void;
}) {
  const [logo, setLogo] = useState(s.logo_data),
    change = useChange();
  const connect = useServerFn(saveBolCredentials),
    sync = useServerFn(syncBolChannelNow);
  const closed = lab || import.meta.env["VITE_ALLOW_NEW_CONNECTIONS"] !== "true";
  return (
    <Modal title={titles[mode]} open close={close}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          change.run(async () => {
            if (mode === "link") {
              if (closed) throw new Error("الربط غير متاح في هذه البيئة");
              const verified = await connect({
                data: {
                  channelId: s.id,
                  clientId: textField(f, "clientId") ?? "",
                  clientSecret: textField(f, "clientSecret") ?? "",
                },
              });
              if (!verified.ok) throw new Error(verified.error);
              const result = await sync({ data: { channelId: s.id } });
              if (!result.ok) toast.warning("تم الربط مع نقص في السحب، راجع سجل القناة");
            } else {
              const data: Record<string, Json> = { setup_version: s.setup_version };
              for (const name of f.keys()) data[name] = textField(f, name);
              if (mode === "profile")
                data["logo_data"] = logo === s.logo_data ? logo : await invoiceLogo(logo);
              if (mode === "invoicing") {
                data["next_number"] = numeric(f, "next_number");
                data["vat_bps"] = numeric(f, "vat_bps", 100);
              }
              await valueOf(
                supabase.rpc("save_store_setup", { _channel: s.id, _event: mode, _profile: data }),
              );
            }
            close();
          });
        }}
      >
        {mode === "profile" && (
          <>
            <div className="wide toolbar">
              <ImageUpload size={74} src={logo} onChange={setLogo} label="اختيار الشعار" />
              <small>حتى 2 ميغابايت، يُضبط الشعار لمقاس الفاتورة</small>
            </div>
            <Input
              label="عنوان المتجر"
              name="address_line1"
              defaultValue={s.address_line1 ?? ""}
              autoComplete="address-line1"
            />
            <Input
              label="تفاصيل العنوان"
              name="address_line2"
              defaultValue={s.address_line2 ?? ""}
            />
            <Input
              label="الدولة"
              name="country"
              defaultValue={s.country ?? ""}
              maxLength={2}
              placeholder="NL"
            />
            <Input label="المدينة" name="city" defaultValue={s.city ?? ""} />
            <Input
              label="الرمز البريدي"
              name="postal_code"
              defaultValue={s.postal_code ?? ""}
              dir="ltr"
            />
            <Input
              label="عنوان الإرجاع"
              name="returns_address"
              defaultValue={s.returns_address ?? ""}
            />
            {!s.official_email && (
              <>
                <Input
                  name="contact_email"
                  type="email"
                  label="البريد الإلكتروني"
                  dir="ltr"
                  defaultValue={s.contact_email ?? ""}
                />
                <Input
                  label="تأكيد البريد عند تعديله"
                  name="email_confirmation"
                  type="email"
                  dir="ltr"
                  autoComplete="off"
                />
              </>
            )}
            <Input
              label="هاتف خدمة العملاء"
              name="contact_phone"
              dir="ltr"
              type="tel"
              defaultValue={s.contact_phone ?? ""}
            />
            <Input
              label="الموقع الإلكتروني"
              name="website"
              dir="ltr"
              type="url"
              defaultValue={s.website ?? ""}
              placeholder="https://"
            />
            <Input label="اسم البنك" name="bank_name" defaultValue={s.bank_name ?? ""} />
            <Input label="رقم IBAN" name="iban" dir="ltr" defaultValue={s.iban ?? ""} />
            <Input label="رمز BIC" name="bic" dir="ltr" defaultValue={s.bic ?? ""} />
            <Input
              label="وصف المتجر"
              name="store_description"
              defaultValue={s.store_description ?? ""}
            />
          </>
        )}
        {mode === "invoicing" && (
          <>
            <div className="wide">
              <Notice>
                تسري الإعدادات على الفواتير الجديدة لهذه الشركة فقط. يبقى كل مستند صادر بنسخته
                الأصلية.
              </Notice>
            </div>
            <Input
              label="بادئة الرقم"
              name="prefix"
              dir="ltr"
              maxLength={18}
              required
              pattern={"[a-zA-Z0-9_\\-]+"}
              defaultValue={config?.prefix ?? "INV"}
            />
            <Input
              label="الرقم التالي"
              type="number"
              required
              name="next_number"
              min={config?.next_number ?? 1}
              max={999999999}
              defaultValue={config?.next_number ?? 1}
            />
            <Field label="القالب">
              <select name="template" defaultValue={config?.template ?? "classic"}>
                <option value="classic">تقليدي</option>
                <option value="compact">مختصر</option>
              </select>
            </Field>
            <Input
              label="لون الترويسة"
              type="color"
              name="accent"
              defaultValue={config?.accent ?? "#0059d5"}
            />
            <Input
              label="نسبة الضريبة المعتمدة إن عُرفت (%)"
              type="number"
              name="vat_bps"
              min="0"
              max="100"
              step="0.01"
              defaultValue={moneyInput(config?.vat_bps)}
            />
            <Input
              label="عبارة أسفل الفاتورة"
              name="thank_you"
              maxLength={500}
              defaultValue={config?.thank_you ?? ""}
            />
          </>
        )}
        {mode === "supervisor" && (
          <Field label="مشرف شركة نشط" wide>
            <select name="user_id" defaultValue={s.supervisor_id ?? ""}>
              <option value="">دون مشرف مخصص</option>
              {admins.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {mode === "pause" && (
          <div className="wide">
            <Notice color="red">
              سيتوقف السحب والبيع المحلي لهذا المتجر. تبقى بياناته وسجلاته محفوظة. لن يُرسل أي تعديل
              إلى القناة.
            </Notice>
          </div>
        )}
        {mode === "activate" && (
          <div className="wide">
            <Notice>
              أؤكد مراجعة بيانات المتجر والفوترة والإرجاع قبل التفعيل الداخلي. تظل الكتابة إلى
              القناة محظورة.
            </Notice>
          </div>
        )}
        {mode === "link" &&
          (closed ? (
            <div className="wide">
              <Notice color="amber">
                إضافة حساب خارجي تحتاج تفويضًا مستقلًا. إدخال بيانات الدخول معطّل هنا.
              </Notice>
            </div>
          ) : (
            <>
              <Input
                label="معرّف العميل في bol"
                name="clientId"
                required
                minLength={8}
                autoComplete="off"
                dir="ltr"
              />
              <Input
                label="سر العميل"
                name="clientSecret"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                dir="ltr"
              />
            </>
          ))}
        <FormEnd
          cancel={close}
          pending={change.pending}
          disabled={mode === "link" && closed}
          label={mode === "profile" || mode === "invoicing" ? "حفظ التغييرات" : titles[mode]}
        />
      </form>
    </Modal>
  );
}
