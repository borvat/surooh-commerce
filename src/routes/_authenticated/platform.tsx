import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Page, Table, Tag, Card } from "@/components/app/page";
import {
  accountingExport,
  buildInvoice,
  carrierRule,
  deadStock,
  distributionSuggestion,
  INTEGRATIONS,
  pickWaves,
  reorderForecast,
  stockHealthScore,
  supplierScorecard,
} from "@/lib/platform";

// Platform completion overview (simulated connections, bol only live).
// Handheld-friendly: cards stack, tables scroll horizontally.
export const Route = createFileRoute("/_authenticated/platform")({ component: PlatformPage });

function PlatformPage() {
  const data = useMemo(() => {
    const suggestion = distributionSuggestion({
      lvbStock: 20,
      dailySales: 5,
      targetCoverDays: 14,
      warehouseAvailable: 100,
      inTransit: 10,
    });
    const forecast = reorderForecast({
      available: 30,
      inTransit: 0,
      dailySales: 5,
      leadTimeDays: 10,
      safetyDays: 4,
      moq: 50,
    });
    const invoice = buildInvoice("2026-001", "IBBO", "BE", [
      { description: "Product", qty: 2, unitPriceInclVatCents: 1495, vatRatePct: 21 },
    ]);
    const waves = pickWaves(
      Array.from({ length: 7 }, (_, i) => ({
        orderId: `ORD-${i + 1}`,
        account: "IBBO",
        country: i % 3 ? "NL" : "BE",
        weightGrams: 800,
        lines: 1,
      })),
      3,
    );
    return { suggestion, forecast, invoice, waves };
  }, []);
  const health = stockHealthScore({
    available: 100,
    reserved: 10,
    dailySales: 5,
    losingChildren: 1,
    conflicts: 0,
  });
  const dead = deadStock([
    { sku: "SUROOH-OLD-001", onHand: 50, lastSaleDaysAgo: 120, basePriceCents: 300 },
  ]);
  const suppliers = supplierScorecard([
    { supplier: "Leverancier X", orders: 10, onTime: 9, defects: 5, units: 1000, priceScore: 80 },
    { supplier: "Leverancier Y", orders: 10, onTime: 5, defects: 50, units: 1000, priceScore: 95 },
  ]);

  return (
    <Page
      title="Platform — distributie, inkoop, facturen, marges"
      intro="Alle externe koppelingen gesimuleerd; alleen bol read-only live"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Distributie / LVB</h2>
          <p className="text-sm">
            LVB-dekking {data.suggestion.coverDays} dagen — advies:{" "}
            {data.suggestion.suggestedPieces} stuks aanvullen. {data.suggestion.reason}
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Inkoopvoorspelling</h2>
          <p className="text-sm">
            Bestelpunt {data.forecast.reorderPoint}, besteladvies {data.forecast.orderQty} stuks,
            leeg over {data.forecast.daysUntilStockout} dagen{" "}
            {data.forecast.urgent ? <Tag>urgent</Tag> : null}
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Voorraadgezondheid</h2>
          <p className="text-sm">
            Score {health.score}/100 — {health.label}. Dode voorraad:{" "}
            {dead
              .map((d) => `${d.sku} €${((d.tiedCapitalCents ?? 0) / 100).toFixed(2)} vast`)
              .join(", ")}
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Pickgolven + vervoerderregels</h2>
          <p className="text-sm">
            NL licht: {carrierRule("NL", 800).carrier}, BE: {carrierRule("BE", 800).carrier}.
            Golven:{" "}
            {data.waves.map((w) => `#${w.wave} ${w.carrier} (${w.orderIds.length})`).join(" · ")}
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">
          BTW/OSS-factuur + boekhoudexport (bestand, geen live koppeling)
        </h2>
        <Table head={["Factuur", "Account", "Land", "OSS", "Excl.", "BTW", "Incl."]}>
          <tr>
            <td>{data.invoice.number}</td>
            <td>{data.invoice.account}</td>
            <td>{data.invoice.country}</td>
            <td>{data.invoice.oss ? "ja" : "nee"}</td>
            <td>€{(data.invoice.netCents / 100).toFixed(2)}</td>
            <td>€{(data.invoice.vatCents / 100).toFixed(2)}</td>
            <td>€{(data.invoice.grossCents / 100).toFixed(2)}</td>
          </tr>
        </Table>
        <pre className="overflow-x-auto text-xs">
          {accountingExport([data.invoice], "eboekhouden")}
        </pre>
      </Card>

      <Card>
        <h2 className="font-semibold">Leveranciersscorekaart</h2>
        <Table head={["Leverancier", "Orders", "Op tijd", "Defect", "Score"]}>
          {suppliers.map((s) => (
            <tr key={s.supplier}>
              <td>{s.supplier}</td>
              <td>{s.orders}</td>
              <td>{s.onTimePct}%</td>
              <td>{s.defectPct}%</td>
              <td>{s.total}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <h2 className="font-semibold">Integraties (register)</h2>
        <Table head={["Integratie", "Type", "Status", "Live schrijven"]}>
          {INTEGRATIONS.map((i) => (
            <tr key={i.id}>
              <td>{i.id}</td>
              <td>{i.kind}</td>
              <td>
                <Tag>{i.state}</Tag>
              </td>
              <td>uit</td>
            </tr>
          ))}
        </Table>
        <p className="text-sm text-muted-foreground">
          E-mailtemplates, service-inbox, rollen/audit, API + webhooks: gesimuleerd in de
          platformbibliotheek, klaar voor live koppeling na goedkeuring.
        </p>
      </Card>
    </Page>
  );
}
