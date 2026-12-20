import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { Page, Table, Empty, Tag, Card } from "@/components/app/page";
import { CARRIERS, FakeShippingAdapter, scanPack, scanPick, type PickLine } from "@/lib/warehouse";

// Phase 1 tables are not in generated Supabase types yet (migration not
// applied to a live project). Query them through a narrow untyped view;
// regenerate types after the migration lands on staging.
interface Row {
  [key: string]: string | number | boolean | null | undefined;
  id?: string;
  code?: string;
  kind?: string;
  name?: string;
  barcode?: string | null;
  active?: boolean;
  reference?: string | null;
  status?: string;
  expected_at?: string | null;
  currency?: string;
  order_number?: number;
  ship_country?: string | null;
  assigned_carrier?: string | null;
  queue_priority?: number;
  carrier?: string;
  provider?: string;
  tracking_code?: string | null;
  reason?: string | null;
  refund_cents?: number | null;
  refund_state?: string;
  sku?: string;
  available?: number;
  safety_stock?: number;
  suggested_qty?: number;
  component_id?: string;
  quantity_required?: number;
  quantity_picked?: number;
  quantity_packed?: number;
  req?: number;
  picked?: number;
  packed?: number;
  platform_code?: string;
  on_hand?: number;
  location_code?: string;
  counted_qty?: number;
  system_qty?: number;
  variance?: number;
}
async function listRows(table: string, order = "created_at"): Promise<Row[]> {
  const client = supabase as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        order: (
          c: string,
          o: { ascending: boolean },
        ) => {
          limit: (n: number) => Promise<{ data: Row[] | null; error: { message: string } | null }>;
        };
      };
    };
  };
  const { data, error } = await client
    .from(table)
    .select("*")
    .order(order, { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export const Route = createFileRoute("/_authenticated/warehouse")({
  head: () => ({
    meta: [
      { title: "Magazijn · BORVAT" },
      {
        name: "description",
        content: "BORVAT magazijn: locaties, ontvangst, picken, inpakken, verzending en retouren.",
      },
    ],
  }),
  component: WarehousePage,
});

function useRows(table: string) {
  return useQuery({ queryKey: ["warehouse", table], queryFn: () => listRows(table) });
}

function SectionTable({
  head,
  rows,
  cells,
  empty,
}: {
  head: string[];
  rows: Row[] | undefined;
  cells: (r: Row) => (string | number | boolean | null | undefined)[];
  empty: string;
}) {
  return (
    <Table head={head}>
      {!rows || rows.length === 0 ? (
        <Empty cols={head.length} text={empty} />
      ) : (
        rows.map((r, i) => (
          <tr key={String(r.id ?? i)}>
            {cells(r).map((c, j) => (
              <td key={j} className="px-4 py-3">
                {c == null ? "—" : String(c)}
              </td>
            ))}
          </tr>
        ))
      )}
    </Table>
  );
}

function ScanStation() {
  const [lines, setLines] = useState<PickLine[]>([]);
  const [mode, setMode] = useState<"pick" | "pack">("pick");
  const [code, setCode] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const pickLines = useRows("pick_list_lines");

  function loadDemoLines() {
    // Operator loads an open pick list; until then the station stays empty.
    const rows = pickLines.data ?? [];
    setLines(
      rows.map((r) => ({
        component_id: String(r.component_id ?? ""),
        sku: String(r.sku ?? r.component_id ?? ""),
        barcode: r.barcode ? String(r.barcode) : null,
        quantity_required: Number(r.quantity_required ?? 0),
        quantity_picked: Number(r.quantity_picked ?? 0),
        quantity_packed: Number(r.quantity_packed ?? 0),
      })),
    );
    if (rows.length === 0) toast.info("Geen open picklijst gevonden");
  }

  function onScan(e: React.FormEvent) {
    e.preventDefault();
    const next = lines.map((l) => ({ ...l }));
    const result = mode === "pick" ? scanPick(next, code) : scanPack(next, code);
    if (!result.ok) {
      toast.error(
        result.reason === "unknown_code"
          ? "Onbekende barcode"
          : result.reason === "already_complete"
            ? "Regel al compleet"
            : "Lege scan",
      );
    } else {
      setLines(next);
      if (result.complete)
        toast.success(mode === "pick" ? "Picklijst compleet" : "Inpakken compleet");
    }
    setCode("");
    inputRef.current?.focus();
  }

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant={mode === "pick" ? "default" : "outline"} onClick={() => setMode("pick")}>
          Picken
        </Button>
        <Button variant={mode === "pack" ? "default" : "outline"} onClick={() => setMode("pack")}>
          Inpakken
        </Button>
        <Button variant="outline" onClick={loadDemoLines}>
          Laad open picklijst
        </Button>
      </div>
      <form onSubmit={onScan} className="mb-4 flex items-end gap-2">
        <div className="flex-1">
          <Label htmlFor="scan">Scan barcode of SKU</Label>
          <Input
            id="scan"
            ref={inputRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Scan hier…"
            autoFocus
          />
        </div>
        <Button type="submit">Verwerk</Button>
      </form>
      <SectionTable
        head={["SKU", "Nodig", "Gepickt", "Ingepakt"]}
        rows={lines.map((l) => ({
          id: l.component_id,
          sku: l.sku,
          req: l.quantity_required,
          picked: l.quantity_picked,
          packed: l.quantity_packed,
        }))}
        cells={(r) => [r.sku, r.req, r.picked, r.packed]}
        empty="Nog geen picklijst geladen"
      />
    </Card>
  );
}

function WarehousePage() {
  const locations = useRows("warehouse_locations");
  const pos = useRows("purchase_orders");
  const orders = useRows("orders");
  const shipments = useRows("shipments");
  const returns = useRows("returns");
  const reorder = useQuery({
    queryKey: ["warehouse", "v_reorder_suggestions"],
    queryFn: () => listRows("v_reorder_suggestions", "suggested_qty"),
  });

  async function testFakeLabel() {
    const adapter = new FakeShippingAdapter();
    const r = await adapter.createShipment({
      order_id: "test",
      carrier: "postnl",
      idempotency_key: `ui-test-${Date.now()}`,
    });
    toast.success(`Testlabel (fake): ${r.tracking_code} — geen echt label`);
  }

  return (
    <Page
      title="المستودع"
      intro="مواقع ورفوف وجرد بمسح باركود وتصحيح كمية ونقل موقع بسجل حركة. موقع المنتج يظهر ببطاقة الأمية وبالباكبون."
      actions={<Tag tone="warning">Verzending: testmodus (fake adapter)</Tag>}
    >
      <Tabs defaultValue="locaties">
        <TabsList className="mb-4 flex flex-wrap">
          <TabsTrigger value="locaties">Locaties</TabsTrigger>
          <TabsTrigger value="ontvangst">Ontvangst</TabsTrigger>
          <TabsTrigger value="orders">Orderwachtrij</TabsTrigger>
          <TabsTrigger value="scan">Pick &amp; pack</TabsTrigger>
          <TabsTrigger value="verzending">Verzending</TabsTrigger>
          <TabsTrigger value="retouren">Retouren</TabsTrigger>
          <TabsTrigger value="inkoop">Inkoopadvies</TabsTrigger>
          <TabsTrigger value="count">جرد وباركود</TabsTrigger>
        </TabsList>

        <TabsContent value="locaties">
          <SectionTable
            head={["Code", "Type", "Naam", "Barcode", "Actief"]}
            rows={locations.data}
            cells={(r) => [r.code, r.kind, r.name, r.barcode, r.active ? "ja" : "nee"]}
            empty="Nog geen locaties. Maak zones en vakken aan zodra de migratie actief is."
          />
        </TabsContent>

        <TabsContent value="ontvangst">
          <SectionTable
            head={["Referentie", "Status", "Verwacht", "Valuta"]}
            rows={pos.data}
            cells={(r) => [r.reference, r.status, r.expected_at, r.currency]}
            empty="Geen inkooporders. Deelleveringen worden per regel ontvangen."
          />
        </TabsContent>

        <TabsContent value="orders">
          <SectionTable
            head={["Order", "Status", "Land", "Vervoerder", "Prioriteit"]}
            rows={orders.data}
            cells={(r) => [
              r.order_number,
              r.status,
              r.ship_country,
              r.assigned_carrier,
              r.queue_priority,
            ]}
            empty="Geen orders in de wachtrij"
          />
        </TabsContent>

        <TabsContent value="scan">
          <ScanStation />
        </TabsContent>

        <TabsContent value="verzending">
          <Card className="mb-4">
            <p className="mb-3 text-sm text-muted-foreground">
              Vervoerders: {CARRIERS.map((c) => c.label).join(" · ")}. Labels zijn nu testlabels via
              de fake adapter; een echt Sendcloud-account start pas na goedkeuring.
            </p>
            <Button onClick={testFakeLabel}>Maak testlabel</Button>
          </Card>
          <SectionTable
            head={["Vervoerder", "Status", "Provider", "Tracking"]}
            rows={shipments.data}
            cells={(r) => [r.carrier, r.status, r.provider, r.tracking_code]}
            empty="Nog geen zendingen"
          />
        </TabsContent>

        <TabsContent value="retouren">
          <SectionTable
            head={["Status", "Reden", "Terugbetaling", "Status terugbetaling"]}
            rows={returns.data}
            cells={(r) => [
              r.status,
              r.reason,
              r.refund_cents != null ? `€ ${(Number(r.refund_cents) / 100).toFixed(2)}` : null,
              r.refund_state,
            ]}
            empty="Geen retouren. Ontvangst, inspectie en bestemming per regel."
          />
        </TabsContent>

        <TabsContent value="inkoop">
          <SectionTable
            head={["SKU", "Naam", "Beschikbaar", "Veiligheidsvoorraad", "Advies"]}
            rows={reorder.data}
            cells={(r) => [r.sku, r.name, r.available, r.safety_stock, r.suggested_qty]}
            empty="Alles boven de veiligheidsvoorraad"
          />
          <p className="mt-3 text-sm text-muted-foreground">
            Marge per product/kanaal/order verschijnt zodra inkoopprijzen zijn ingevoerd;
            ontbrekende kosten blijven zichtbaar als ontbrekend, nooit geschat.
          </p>
        </TabsContent>
        <TabsContent value="count">
          <CountStation />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function CountStation() {
  const [barcode, setBarcode] = useState("");
  const [location, setLocation] = useState("");
  const [qty, setQty] = useState("");
  const counts = useRows("warehouse_counts");
  const mothers = useRows("mother_products");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const client = supabase as unknown as {
      rpc: (n: string) => Promise<{ data: string | null }>;
      from: (t: string) => {
        insert: (v: unknown) => Promise<{ error: { message: string } | null }>;
        update: (v: unknown) => { eq: (c: string, v: string) => Promise<unknown> };
      };
    };
    const { data: orgId } = await client.rpc("current_org_id");
    const mother = (mothers.data ?? []).find(
      (m) => m.sku === barcode || m.platform_code === barcode,
    );
    const { error } = await client.from("warehouse_counts").insert({
      organization_id: orgId,
      mother_id: mother?.id ?? null,
      barcode,
      location_code: location,
      counted_qty: Number(qty || 0),
      system_qty: mother?.on_hand ?? null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(
        mother && Number(qty) !== Number(mother.on_hand ?? 0)
          ? "تنبيه: فرق جرد عن كمية الأمية"
          : "سُجل الجرد",
      );
      if (mother?.id && location)
        await client
          .from("mother_products")
          .update({ warehouse_location: location })
          .eq("id", mother.id);
      counts.refetch();
    }
  }
  return (
    <Card>
      <form onSubmit={submit} className="mb-4 grid gap-2 sm:grid-cols-4">
        <Input
          placeholder="امسح باركود / SKU / رقم أمية"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          autoFocus
        />
        <Input
          placeholder="الموقع الجديد/الحالي"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />
        <Input
          type="number"
          placeholder="الكمية المعدودة"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
        <Button type="submit">تسجيل جرد/نقل موقع</Button>
      </form>
      <SectionTable
        head={["باركود", "موقع", "معدود", "نظام", "فرق"]}
        rows={counts.data}
        cells={(r) => [r.barcode, r.location_code, r.counted_qty, r.system_qty, r.variance]}
        empty="لا جرد مسجل بعد"
      />
    </Card>
  );
}
