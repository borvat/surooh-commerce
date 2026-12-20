import type { ReactNode } from "react";

export function Entry({ children }: { children: ReactNode }) {
  const lab = import.meta.env["VITE_ISOLATED_DEMO"] === "true";
  return (
    <main className="entry">
      <section>
        <div className="entry-brand">
          <img width={54} height={54} alt="" src="/surooh.svg" />
          <div>
            <strong>منصتي</strong>
            <small>سروح كومرسي</small>
          </div>
        </div>
        {lab && <p className="entry-badge">اختبار معزول · بيانات تجريبية · لا إرسال خارجي</p>}
        {children}
      </section>
    </main>
  );
}

export function LabEntry({
  children,
  showForm = false,
}: {
  children: ReactNode;
  showForm?: boolean;
}) {
  // Optional return link for a separate, local test harness. The actual
  // application never issues sessions or registers this URL.
  if (
    import.meta.env["VITE_ISOLATED_DEMO"] !== "true" ||
    import.meta.env["VITE_LAB_ROLE_PICKER"] !== "true"
  )
    return children;
  return (
    <>
      <h1>دخول بيئة الاختبار</h1>
      <p>اختر دورًا لتجربة صلاحياته. لا تُدخل بيانات دخولك الحقيقية.</p>
      <a className="entry-link" href="/lab">
        اختيار دور تجريبي
      </a>
      {showForm && (
        <details>
          <summary>دخول فريق الاختبار المحلي</summary>
          {children}
        </details>
      )}
    </>
  );
}
