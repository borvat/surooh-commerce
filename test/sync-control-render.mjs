// Render the actual control-center React UI with offline fixtures.
// Vite is used only as a TSX module loader; middleware mode, no listener, no Supabase or Bol client.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("control center React markup: admin/viewer, empty, loading and error states", async (t) => {
  const root = process.cwd();
  const fixture = path.join(root, "test/control-ui");
  const server = await createServer({
    root,
    configFile: false,
    envDir: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    plugins: [react()],
    resolve: {
      alias: [
        { find: "@/lib/sync-control-queries", replacement: path.join(fixture, "mock-queries.ts") },
        {
          find: "@/components/app/sync-engine",
          replacement: path.join(fixture, "mock-engine.tsx"),
        },
        { find: "@/lib/inventory", replacement: path.join(fixture, "mock-inventory.ts") },
        { find: "@", replacement: path.join(root, "src") },
      ],
    },
  });
  try {
    const { renderControlFixture } = await server.ssrLoadModule("/test/control-ui/render.tsx");
    await t.test("successful admin projection and navigation", () => {
      const html = renderControlFixture("admin");
      for (const label of [
        "مركز التحكم بالمزامنة",
        "الحسابات النشطة",
        "متجر تجريبي للاختبار",
        "طابور العمليات",
        "معاينة الفروقات",
        "إدارة",
        "الأولويات الآن",
        "قراءة فقط",
      ])
        assert.ok(html.includes(label), label);
      assert.ok(html.includes("SHOP-01"));
      assert.ok(!html.includes("بيانات الدخول") && !html.includes("نشر المخزون"));
    });
    await t.test("viewer is offered details, not management", () => {
      const html = renderControlFixture("viewer");
      assert.match(html, />التفاصيل</);
      assert.doesNotMatch(html, />إدارة</);
    });
    await t.test("empty/loading states do not invent accounts", () => {
      assert.ok(renderControlFixture("empty").includes("لا توجد حسابات تطابق التصفية"));
      const loading = renderControlFixture("loading");
      assert.ok(loading.includes("جارٍ تحميل مؤشرات الحسابات"));
      assert.ok(!loading.includes("SHOP-01"));
    });
    await t.test("query error is visible and no stale fixture data is shown", () => {
      const html = renderControlFixture("error");
      assert.ok(html.includes("تعذر تحميل مركز التحكم"));
      assert.ok(!html.includes("SHOP-01"));
    });
  } finally {
    await server.close();
  }
});
