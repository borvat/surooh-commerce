import { createFileRoute, Link } from "@tanstack/react-router";
import { Entry, LabEntry } from "@/components/commerce/entry";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "سروح كومرسي" },
      { name: "description", content: "إدارة المنتجات والطلبات والمخزون من مكان واحد." },
      { property: "og:title", content: "سروح كومرسي" },
      { property: "og:description", content: "لوحة إدارة المنتجات والطلبات والمخزون." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <Entry>
      <LabEntry>
        <h1>لوحة إدارة المنتجات</h1>
        <p>تابع الطلبات ومبيعات اليوم، وراجع المخزون المتاح عبر متاجرك.</p>
        <Link className="entry-link" to="/dashboard">
          افتح لوحة اليوم
        </Link>
      </LabEntry>
    </Entry>
  );
}
