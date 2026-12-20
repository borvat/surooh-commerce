import type { ReactNode, InputHTMLAttributes } from "react";
import { useId } from "react";
import { ImagePlus, Check, SquarePen } from "lucide-react";
import { toast } from "sonner";
import { Btn, Thumb } from "./kit";

export function Field({
  label,
  hint,
  wide = false,
  children,
}: {
  label: string;
  hint?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Input({
  label,
  wide,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; wide?: boolean; hint?: ReactNode }) {
  return (
    <Field label={label} wide={wide ?? false} hint={hint}>
      <input {...props} />
    </Field>
  );
}
export function FormEnd({
  pending,
  cancel,
  label = "حفظ التغييرات",
  disabled = false,
}: {
  pending: boolean;
  cancel: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <div className="form-end wide">
      <Btn type="submit" variant="primary" disabled={pending || disabled}>
        <Check size={17} />
        {pending ? "جارٍ الحفظ…" : label}
      </Btn>
      <Btn onClick={cancel} disabled={pending}>
        إلغاء
      </Btn>
    </div>
  );
}
export function ImageUpload({
  src,
  onChange,
  label = "تغيير الصورة",
  size = 100,
}: {
  src: string | null | undefined;
  onChange?: (value: string | null) => void;
  label?: string;
  size?: number;
}) {
  const id = useId();
  return (
    <div className="image-upload">
      <Thumb src={src} size={size} />
      {onChange && (
        <>
          <label className="control secondary" htmlFor={id}>
            {src ? <SquarePen size={17} /> : <ImagePlus size={17} />}
            {label}
          </label>
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              event.target.value = "";
              if (
                !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
                file.size > 2 * 1024 * 1024
              ) {
                toast.error("اختر صورة PNG أو JPEG أو WebP حتى 2 ميغابايت");
                return;
              }
              const reader = new FileReader();
              reader.onerror = () => toast.error("تعذّرت قراءة الصورة");
              reader.onload = async () => {
                if (typeof reader.result !== "string") return;
                const img = new Image();
                img.src = reader.result;
                try {
                  await img.decode();
                  onChange(reader.result);
                } catch {
                  toast.error("ملف الصورة غير صالح");
                }
              };
              reader.readAsDataURL(file);
            }}
          />
        </>
      )}
    </div>
  );
}
export function SelectFilter({
  label,
  value,
  change,
  options,
  placeholder = "الكل",
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  options: (readonly [string, string])[];
  placeholder?: string;
}) {
  return (
    <select value={value} aria-label={label} onChange={(event) => change(event.target.value)}>
      {placeholder && (
        <option value="">
          {label} · {placeholder}
        </option>
      )}
      {options.map(([id, text]) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </select>
  );
}
