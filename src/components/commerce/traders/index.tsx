import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Coins,
  Eye,
  Globe2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  ReceiptText,
  Scale,
  ShoppingBag,
  SquarePen,
  UserRound,
  Wallet,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import { useCatalog, useSource } from "@/lib/commerce-queries";
import { useFilters } from "@/lib/commerce-ui";
import { euro, localDate, type Mother } from "@/lib/commerce";
import {
  comparison,
  latestPrices,
  supplierCode,
  supplyTotals,
  type Supplier,
} from "@/lib/suppliers";
import {
  Btn,
  CopyText,
  EmptyState,
  FileExport,
  Jump,
  Notice,
  Pages,
  Panel,
  Pill,
  SearchBox,
  SourceHealth,
  Stat,
  Thumb,
} from "../kit";
import { SelectFilter } from "../fields";
import { usePages } from "../ui-tools";
import { SupplyForm, type VendorAction } from "./forms";
import { SupplyLedger } from "./ledger";
function useTrade() {
  const { data: me } = useMe(),
    rights = usePermissions();
  const market = useCatalog();
  const vendors = useSource("suppliers", () =>
    supabase.from("suppliers").select("*").order("name").order("id"),
  );
  const bills = useSource("supplier-bills", () =>
    supabase
      .from("supplier_invoices")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const payments = useSource("supplier-payments", () =>
    supabase
      .from("supplier_payments")
      .select("*")
      .order("paid_at", { ascending: false })
      .order("id"),
  );
  const orders = useSource("purchase-orders", () =>
    supabase
      .from("purchase_orders")
      .select("*")
      .not("mother_id", "is", null)
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const sources = [...market.sources, vendors, bills, payments, orders],
    products = market.catalog.items.filter((m) => m.kind === "standard" && m.status !== "retired");
  return {
    me,
    rights,
    catalog: market.catalog,
    products,
    sources,
    prices: latestPrices(market.prices.data ?? []),
    vendors: vendors.data ?? [],
    bills: bills.data ?? [],
    payments: payments.data ?? [],
    orders: orders.data ?? [],
    ready: sources.every((s) => !!s.data),
  };
}
type Trade = ReturnType<typeof useTrade>;
function MatchPrices({ data, mother }: { data: Trade; mother: Mother }) {
  const prices = comparison(data.prices, mother.id);
  return (
    <Panel
      title="مقارنة أسعار الشراء"
      icon={Scale}
      hint={mother.name + " · " + mother.platform_code}
      tools={
        <Jump className="control secondary" href={"/mothers?item=" + mother.id}>
          بطاقة الأمية
        </Jump>
      }
    >
      {prices.length ? (
        <div className="scroller">
          <table className="data">
            <thead>
              <tr>
                <th>التاجر</th>
                <th>آخر سعر شراء</th>
                <th>السعر السابق</th>
                <th>آخر كمية</th>
                <th>تاريخ الربط</th>
              </tr>
            </thead>
            <tbody>
              {prices.map(({ latest: p, previous, changed }, i) => (
                <tr key={p.id}>
                  <td>
                    <Jump
                      className="text-btn"
                      href={`/traders?mother=${mother.id}&trader=${p.supplier_id}`}
                    >
                      {data.vendors.find((s) => s.id === p.supplier_id)?.name}
                    </Jump>
                  </td>
                  <td>
                    {euro(p.unit_price_cents)} {i === 0 && <Pill color="green">الأرخص</Pill>}
                  </td>
                  <td>
                    {previous ? euro(previous.unit_price_cents) : "—"}{" "}
                    {changed && <Pill color="amber">تغيّر السعر</Pill>}
                  </td>
                  <td>{p.quantity}</td>
                  <td>{localDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState>اختر تاجرًا لتسجيل أول سعر لهذا المنتج.</EmptyState>
      )}
    </Panel>
  );
}
function Directory({
  data,
  act,
  mother,
}: {
  data: Trade;
  act: (v: VendorAction) => void;
  mother: Mother | undefined;
}) {
  const f = useFilters(),
    q = f.get("search").trim().toLowerCase(),
    org = f.get("org");
  const all = data.vendors.filter((v) => !org || v.organization_id === org);
  const ranked = all.map((v) => {
    const products = data.products.filter(
      (m) =>
        m.supplier_id === v.id ||
        data.prices.some((p) => p.supplier_id === v.id && p.mother_id === m.id),
    );
    const sums = supplyTotals(
      data.bills.filter((b) => b.supplier_id === v.id),
      data.payments.filter((p) => p.supplier_id === v.id),
    );
    return { v, products, sums, linked: !!mother && products.some((m) => m.id === mother.id) };
  });
  const rows = ranked
    .filter(
      ({ v, products, sums }) =>
        (!q ||
          [
            v.name,
            supplierCode(v),
            v.email,
            v.country,
            v.city,
            v.phone,
            v.contact_name,
            ...products.map((m) => data.catalog.keywords(m)),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)) &&
        (!f.get("due") || sums.balance > 0) &&
        (!mother || mother.organization_id === v.organization_id),
    )
    .sort((a, b) => Number(b.linked) - Number(a.linked));
  const pages = usePages(rows, f.key);
  const totals = supplyTotals(
    data.bills.filter((b) => !org || b.organization_id === org),
    data.payments.filter((p) => !org || p.organization_id === org),
  );
  const amt = (value: number) => (data.ready ? euro(value) : "—");
  return (
    <>
      <div className="toolbar">
        <div className="controls">
          {data.rights.canPurchase && data.rights.role !== "ops" && (
            <Btn variant="primary" onClick={() => act({ mode: "supplier" })}>
              <Plus size={18} />
              إضافة تاجر
            </Btn>
          )}
          <FileExport
            name="suppliers"
            headers={["التاجر", "البلد", "المشتريات", "المدفوع", "المتبقي"]}
            rows={rows.map(({ v, sums }) => [
              v.name,
              v.country,
              sums.purchases / 100,
              sums.paid / 100,
              sums.balance / 100,
            ])}
          />
        </div>
        <SelectFilter
          label="الشركة"
          options={(data.me?.companies ?? [])
            .filter((c) => c.sections?.includes("التجار"))
            .map((c) => [c.id, c.name])}
          value={org}
          change={(org) => f.update({ org })}
        />
      </div>
      <div className="stats">
        <Stat
          title="إجمالي التجار"
          value={data.ready ? all.length : "—"}
          foot="ضمن الشركات المحددة"
          icon={Building2}
          onClick={() => f.update({ search: "", due: "" })}
        />
        <Stat
          title="إجمالي المشتريات"
          value={amt(totals.purchases)}
          icon={ShoppingBag}
          color="green"
          foot="فواتير مسجّلة"
        />
        <Stat
          title="المدفوع"
          value={amt(totals.paid)}
          icon={Wallet}
          color="teal"
          foot="دفعات موثّقة"
        />
        <Stat
          title="المتبقي"
          value={amt(totals.balance)}
          icon={Clock}
          color="amber"
          foot="عرض التجار أصحاب الأرصدة"
          active={!!f.get("due")}
          onClick={() => f.update({ due: f.get("due") ? "" : "yes" })}
        />
      </div>
      {mother && (
        <>
          <Notice
            action={
              <Jump href="/traders" className="control secondary">
                كل التجار
              </Jump>
            }
          >
            اختر تاجرًا لربط <b>{mother.name}</b> بسعر الشراء أو تجهيز طلب جديد.
          </Notice>
          <MatchPrices data={data} mother={mother} />
        </>
      )}
      <Panel
        title="قائمة التجار"
        icon={UserRound}
        tools={
          <SearchBox
            label="بحث بالتاجر أو المنتج أو الهاتف…"
            value={f.get("search")}
            change={(search) => f.update({ search })}
          />
        }
      >
        {rows.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    {[
                      "التاجر",
                      "الموقع",
                      "التواصل",
                      "المنتجات",
                      "المشتريات",
                      "المتبقي",
                      "الحالة",
                      "إجراءات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pages.visible.map(({ v, products, sums, linked }) => (
                    <tr key={v.id}>
                      <td>
                        <Jump href={f.href({ trader: v.id, search: "" })} className="item-cell">
                          <span className="tiny-icon">
                            <Building2 size={21} />
                          </span>
                          <div>
                            <b>{v.name}</b>
                            <small>
                              {supplierCode(v)} ·{" "}
                              {data.me?.companies.find((c) => c.id === v.organization_id)?.name}
                            </small>
                          </div>
                        </Jump>
                      </td>
                      <td>{[v.city, v.country].filter(Boolean).join(" · ") || "—"}</td>
                      <td>
                        <bdi>{v.phone ?? v.email ?? "—"}</bdi>
                      </td>
                      <td>
                        {products.length} {linked && <Pill color="green">مرتبط</Pill>}
                      </td>
                      <td>{amt(sums.purchases)}</td>
                      <td>{amt(sums.balance)}</td>
                      <td>
                        <Pill color={v.active ? "green" : "slate"}>
                          {v.active ? "نشط" : "موقوف"}
                        </Pill>
                      </td>
                      <td>
                        <Jump
                          href={f.href({ trader: v.id, search: "" })}
                          className="control secondary"
                        >
                          <Eye size={16} />
                          بطاقة التاجر
                        </Jump>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages {...pages.controls} />
          </>
        ) : (
          data.ready && <EmptyState>لا يوجد تاجر مطابق للبحث.</EmptyState>
        )}
      </Panel>
    </>
  );
}
function Identity({ v, edit }: { v: Supplier; edit: (() => void) | undefined }) {
  const fields = [
    ["اسم التاجر", v.name],
    ["نوع التاجر", v.category],
    ["المالك أو المسؤول", v.contact_name],
    ["رقم التاجر", supplierCode(v)],
    ["البريد الإلكتروني", v.email],
    ["رقم الهاتف", v.phone],
    ["البلد", v.country],
    ["المدينة", v.city],
    ["العنوان", v.address],
    ["شروط الدفع", v.payment_terms],
  ];
  const phone = v.phone?.replace(/\D/g, "");
  return (
    <>
      <div className="panel pad toolbar trader-title">
        <div className="line-up">
          <span className="section-icon">
            <Building2 size={32} />
          </span>
          <div>
            <h2>
              {v.name}
              {v.contact_name && " · " + v.contact_name}
            </h2>
            <p>
              {supplierCode(v)} · {v.category ?? "تاجر"}
            </p>
            <div className="line-up">
              <Pill color="blue">منذ {localDate(v.created_at)}</Pill>
              <Pill color={v.active ? "green" : "slate"}>{v.active ? "نشط" : "موقوف"}</Pill>
            </div>
          </div>
        </div>
        <div className="controls">
          {phone && (
            <>
              <a
                className="control wa"
                target="_blank"
                rel="noopener noreferrer"
                href={"https://wa.me/" + phone.replace(/^00/, "")}
              >
                <MessageCircle size={17} />
                واتساب
              </a>
              <a href={"tel:+" + phone.replace(/^00/, "")} className="control secondary">
                <Phone size={16} />
                اتصال
              </a>
            </>
          )}
          {edit && (
            <Btn onClick={edit}>
              <SquarePen size={17} />
              تعديل البيانات
            </Btn>
          )}
          <Jump href="/traders" className="control secondary">
            <ChevronLeft size={17} />
            التجار
          </Jump>
        </div>
      </div>
      <div className="panel trader-profile">
        <div className="pad">
          <h2 className="line-up">
            <UserRound size={20} />
            بيانات التاجر والتواصل
          </h2>
          <dl>
            {fields.map(([title, value]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{value ? <CopyText value={value} /> : "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
        <aside>
          <div>
            <div className="line-up">
              <MapPin size={20} />
              <b>{v.country ?? "البلد غير محدد"}</b>
            </div>
            <span>{v.city ?? v.address}</span>
          </div>
          <Globe2 size={96} strokeWidth={1} />
          <div className="line-up">
            <Mail size={15} />
            <bdi>{v.email ?? "البريد غير متوفر"}</bdi>
          </div>
        </aside>
      </div>
    </>
  );
}

function Card({
  data,
  v,
  act,
  mother,
}: {
  data: Trade;
  v: Supplier;
  act: (v: VendorAction) => void;
  mother: Mother | undefined;
}) {
  const f = useFilters(),
    r = data.me?.companies.find((c) => c.id === v.organization_id)?.role;
  const purchase = r === "admin" || r === "owner" || r === "purchasing",
    record = purchase || r === "accounting",
    edit = purchase || r === "ops";
  const bills = data.bills.filter((b) => b.supplier_id === v.id),
    payments = data.payments.filter((p) => p.supplier_id === v.id),
    orders = data.orders.filter((o) => o.supplier_id === v.id);
  const prices = data.prices.filter((p) => p.supplier_id === v.id);
  const totals = supplyTotals(bills, payments);
  const filter = f.get("search").trim().toLowerCase();
  const items = data.products
    .filter(
      (m) =>
        m.organization_id === v.organization_id &&
        (m.supplier_id === v.id ||
          prices.some((p) => p.mother_id === m.id) ||
          orders.some((o) => o.mother_id === m.id)),
    )
    .map((m) => {
      const history = prices.filter((p) => p.mother_id === m.id),
        last = history[0],
        previous = history[1];
      const changed = !!previous && last?.unit_price_cents !== previous.unit_price_cents;
      const qty = history.reduce((a, p) => a + p.quantity, 0),
        price = last?.unit_price_cents ?? (v.id === m.supplier_id ? m.purchase_price_cents : null);
      const amount = history.reduce((a, p) => a + p.quantity * p.unit_price_cents, 0);
      const order = orders.find((o) => o.mother_id === m.id);
      return { m, price, qty, amount, last, order, changed };
    })
    .filter(
      (x) =>
        (!filter || data.catalog.keywords(x.m).toLowerCase().includes(filter)) &&
        (!f.get("status") ||
          (f.get("status") === "changed" ? x.changed : data.catalog.quantity(x.m) === 0)),
    )
    .sort((a, b) => Number(b.m.id === mother?.id) - Number(a.m.id === mother?.id));
  const pages = usePages(items, f.key, 6);
  const nearest = bills
    .filter((b) => b.due_date && b.paid_cents < b.total_cents)
    .map((b) => b.due_date!)
    .sort()[0];
  const money = (n: number) => (data.ready ? euro(n) : "—");
  const focus = mother ? { mother: mother.id } : {};
  return (
    <>
      <Identity v={v} edit={purchase ? () => act({ mode: "supplier" }) : undefined} />
      <div className="stats">
        <Stat
          title="المتبقي"
          value={money(totals.balance)}
          icon={Clock}
          color="amber"
          foot={
            nearest
              ? "أقرب استحقاق " + nearest
              : totals.balance
                ? "دون تاريخ محدد"
                : "لا استحقاقات مسجّلة"
          }
        />
        <Stat
          title="المدفوع"
          value={money(totals.paid)}
          icon={CheckCircle2}
          foot={<progress max={Math.max(totals.purchases, 1)} value={totals.paid} />}
        />
        <Stat
          title="إجمالي المشتريات"
          value={money(totals.purchases)}
          icon={Wallet}
          color="green"
          foot="وفق الفواتير المسجّلة"
        />
        <Stat
          title="حجم الشغل"
          value={(data.ready ? orders.length : "—") + " طلب"}
          icon={ShoppingBag}
          foot="طلبات الشراء"
        />
      </div>
      {mother && (
        <>
          <Notice
            action={
              edit && (
                <div className="controls">
                  <Btn onClick={() => act({ mode: "link", ...focus })}>تسجيل سعر شراء</Btn>
                  <Btn onClick={() => act({ mode: "order", ...focus })}>طلب الآن</Btn>
                </div>
              )
            }
          >
            {mother.name} · {mother.sku}
          </Notice>
          <MatchPrices data={data} mother={mother} />
        </>
      )}
      <Panel
        title="منتجاته المشتراة"
        hint={items.length + " منتج · الكميات المسجلة من سجل الشراء"}
        icon={ReceiptText}
        tools={
          <>
            {edit && (
              <>
                <Btn onClick={() => act({ mode: "order", ...focus })}>
                  <Plus size={16} />
                  طلب جديد
                </Btn>
                <Btn onClick={() => act({ mode: "link", ...focus })}>
                  <Coins size={16} />
                  ربط منتج
                </Btn>
              </>
            )}
            <SelectFilter
              value={f.get("status")}
              change={(status) => f.update({ status })}
              label="تصفية"
              options={[
                ["zero", "نفد المخزون"],
                ["changed", "تغيّر السعر"],
              ]}
            />
            <SearchBox
              label="ابحث في منتجات التاجر…"
              value={f.get("search")}
              change={(search) => f.update({ search })}
            />
          </>
        }
      >
        {items.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    {[
                      "#",
                      "المنتج",
                      "سعر الشراء",
                      "الكمية المشتراة",
                      "القيمة",
                      "آخر طلب",
                      "الحالة",
                      "إجراءات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pages.visible.map(({ m, qty, price, amount, last, order, changed }, i) => (
                    <tr key={m.id}>
                      <td>{i + pages.offset + 1}</td>
                      <td>
                        <Jump className="item-cell" href={"/mothers?item=" + m.id}>
                          <Thumb size={41} src={m.image_url} />
                          <div>
                            <b>{m.name}</b>
                            <small>
                              {m.sku} · {m.platform_code}
                            </small>
                          </div>
                        </Jump>
                      </td>
                      <td>
                        {euro(price)}
                        {changed && <Pill color="amber">تغيّر السعر</Pill>}
                      </td>
                      <td>
                        <Pill color="blue" dot={false}>
                          {last ? qty : "—"}
                        </Pill>
                      </td>
                      <td>{last ? euro(amount) : "—"}</td>
                      <td>{localDate(order?.created_at ?? last?.created_at ?? null)}</td>
                      <td>
                        {data.catalog.quantity(m) > 0 ? (
                          <Pill color="green">متوفر</Pill>
                        ) : (
                          <Pill color="red">نافد</Pill>
                        )}
                      </td>
                      <td>
                        <Jump href={f.href({ mother: m.id })} className="text-btn">
                          مقارنة
                        </Jump>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages {...pages.controls} />
          </>
        ) : (
          <EmptyState>لا توجد مشتريات مطابقة. سجّل السعر أو اربط فاتورة بالمنتج.</EmptyState>
        )}
      </Panel>
      <SupplyLedger
        v={v}
        catalog={data.catalog}
        act={act}
        orders={orders}
        bills={bills}
        payments={payments}
        purchase={purchase}
        record={record}
        canRead={record}
      />
    </>
  );
}
export function Traders() {
  const f = useFilters(),
    data = useTrade();
  const [action, act] = useState<VendorAction>();
  const v = data.vendors.find((s) => s.id === f.get("trader"));
  const focus = data.products.find(
    (m) => m.id === f.get("mother") && (!v || m.organization_id === v.organization_id),
  );
  const org = v?.organization_id ?? focus?.organization_id ?? data.me?.orgId ?? "";
  const unavailable = (!!f.get("trader") && !v) || (!!f.get("mother") && !focus);
  return (
    <div className="stack">
      <SourceHealth sources={data.sources} />
      {unavailable ? (
        data.ready && (
          <EmptyState
            action={
              <Jump href="/traders" className="control secondary">
                العودة إلى التجار
              </Jump>
            }
          >
            تعذر العثور على التاجر أو المنتج ضمن شركاتك.
          </EmptyState>
        )
      ) : v ? (
        <Card data={data} v={v} act={act} mother={focus} />
      ) : (
        <Directory act={act} data={data} mother={focus} />
      )}
      {action && (
        <SupplyForm
          action={action}
          v={v}
          org={org}
          products={data.products.filter((m) => m.organization_id === org)}
          prices={data.prices}
          close={() => act(undefined)}
          saved={(id) => {
            if (action.mode === "supplier" && !v) f.update({ trader: id, search: "" }, false);
          }}
        />
      )}
    </div>
  );
}
