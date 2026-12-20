import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · QNAN Inventory Core" },
      { name: "description", content: "Sign in to QNAN Inventory Core." },
      { property: "og:title", content: "Sign in · QNAN Inventory Core" },
      { property: "og:description", content: "Sign in to QNAN Inventory Core." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const lab = import.meta.env["VITE_ISOLATED_DEMO"] === "true";
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res =
        mode === "in"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: window.location.origin + "/dashboard" },
            });
      if (res.error) {
        toast.error(res.error.message);
        return;
      }
      if (mode === "up" && !res.data.session) {
        toast.success("تحقق من بريدك الإلكتروني لتأكيد الحساب.");
        return;
      }
      navigate({ to: "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "حدث خطأ غير متوقع، حاول مجدداً.");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    const r = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/dashboard" },
    });
    if (r.error) toast.error(r.error.message);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4">
      <div className="w-full max-w-sm rounded-md border bg-card p-6">
        <div className="mb-5">
          <div className="text-sm font-bold text-primary">سروح كومرسي</div>
          {lab && (
            <p className="my-2 rounded-md bg-blue-50 p-2 text-sm text-blue-900">
              اختبار معزول · بيانات تجريبية · لا إرسال خارجي
            </p>
          )}
          <h1 className="text-lg font-semibold">إدارة المخزون</h1>
          <p className="text-sm text-muted-foreground">
            {mode === "in" ? "سجّل الدخول للمتابعة" : "إنشاء حساب جديد"}
          </p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="auth-email">البريد الإلكتروني</Label>
            <Input
              id="auth-email"
              autoComplete="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="auth-password">كلمة المرور</Label>
            <Input
              id="auth-password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button className="w-full" disabled={busy}>
            {mode === "in" ? "تسجيل الدخول" : "إنشاء الحساب"}
          </Button>
        </form>
        {!lab && (
          <>
            {mode === "in" && (
              <button
                type="button"
                className="mt-2 w-full text-center text-xs text-primary hover:underline"
                onClick={async () => {
                  if (!email) {
                    toast.error("اكتب بريدك الإلكتروني أولاً");
                    return;
                  }
                  const { error } = await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: `${window.location.origin}/reset-password`,
                  });
                  if (error) toast.error(error.message);
                  else toast.success("أرسلنا رابط تعيين كلمة المرور إلى بريدك.");
                }}
              >
                نسيت كلمة المرور؟
              </button>
            )}
            <Button variant="outline" className="mt-3 w-full" onClick={google}>
              المتابعة باستخدام Google
            </Button>
            <button
              className="mt-4 w-full text-center text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setMode(mode === "in" ? "up" : "in")}
            >
              {mode === "in" ? "ليس لديك حساب؟ أنشئ حساباً" : "لديك حساب؟ سجّل الدخول"}
            </button>
            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              يمكن لمدير الشركة إضافتك إلى الفريق بعد تسجيل دخولك لأول مرة.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
