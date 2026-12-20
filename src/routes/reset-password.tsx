import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Entry } from "@/components/commerce/entry";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "تعيين كلمة المرور · سروح كومرسي" },
      { name: "description", content: "تعيين كلمة مرور جديدة لحسابك في سروح كومرسي." },
      { property: "og:title", content: "تعيين كلمة المرور · سروح كومرسي" },
      { property: "og:description", content: "تعيين كلمة مرور جديدة لحسابك في سروح كومرسي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const lab = import.meta.env["VITE_ISOLATED_DEMO"] === "true";
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || lab) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("تم حفظ كلمة المرور الجديدة");
      await navigate({ to: "/dashboard" });
    } catch {
      toast.error("تعذر حفظ كلمة المرور. تحقق من الاتصال وصلاحية رابط الاستعادة.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Entry>
      <h1>تعيين كلمة مرور جديدة</h1>
      <p className="mb-5">
        {lab
          ? "تغيير كلمات المرور معطّل في بيئة الاختبار."
          : "استخدم رابط الاستعادة المرسل إلى بريدك، ثم أدخل ستة أحرف على الأقل."}
      </p>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="reset-password">كلمة المرور الجديدة</Label>
          <Input
            id="reset-password"
            autoComplete="new-password"
            type="password"
            readOnly={lab}
            required
            minLength={6}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={lab || busy}>
          حفظ
        </Button>
      </form>
      <Link to="/auth" className="mt-4 block text-center text-sm text-primary hover:underline">
        العودة إلى تسجيل الدخول
      </Link>
    </Entry>
  );
}
