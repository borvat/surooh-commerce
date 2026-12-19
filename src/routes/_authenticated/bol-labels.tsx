import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Page, Table, Tag, Card } from "@/components/app/page";
import {
  BolLabelService,
  bulkPurchaseLabels,
  filterDeliveryOptions,
  marginAfterLabel,
  pickDeliveryOption,
  resolveShippingMethod,
  type DeliveryOption,
  type LabelOrderContext,
} from "@/lib/bol-labels";

// bol geeft zelf verzendlabels: Verzenden via bol (VVB) + regulier
// bol-label, naast eigen vervoerder en LVB. Simulatie: geen live aankoop,
// bol-schrijven uitgeschakeld.
export const Route = createFileRoute("/_authenticated/bol-labels")({
  component: BolLabelsPage,
});

const eur = (c: number | null) => (c == null ? "غير مثبت" : `€${(c / 100).toFixed(2)}`);

const options: DeliveryOption[] = [
  {
    shippingLabelOfferId: "sim-tnt-parcel",
    labelPriceCents: 590,
    validUntilDate: "2026-12-20",
    transporterCode: "TNT",
    labelType: "PARCEL",
    recommended: true,
    destinationCountries: ["NL", "BE"],
    packageRestrictions: { maxWeightGrams: 23000, maxLengthCm: 100 },
    handoverDetails: {
      meetsCustomerExpectations: true,
      earliestHandoverDateTime: "2026-12-19T08:00:00+01:00",
      latestHandoverDateTime: "2026-12-19T17:00:00+01:00",
      collectionMethod: "DROP_OFF",
    },
  },
  {
    shippingLabelOfferId: "sim-dhl-parcel",
    labelPriceCents: 534,
    validUntilDate: "2026-12-20",
    transporterCode: "DHLFORYOU",
    labelType: "PARCEL",
    recommended: false,
    destinationCountries: ["NL", "BE"],
    packageRestrictions: { maxWeightGrams: 20000, maxLengthCm: 120 },
  },
  {
    shippingLabelOfferId: "sim-tnt-mailbox",
    labelPriceCents: 349,
    validUntilDate: "2026-12-20",
    transporterCode: "TNT_BRIEF",
    labelType: "MAILBOX",
    recommended: false,
    destinationCountries: ["NL"],
    packageRestrictions: { maxWeightGrams: 2000, maxLengthCm: 38 },
  },
];

const orders: LabelOrderContext[] = [
  {
    sellerAccount: "IBBO",
    bolOrderId: "SIM-1001",
    orderItems: [{ orderItemId: "item-1" }],
    fulfilmentMethod: "FBR",
    distributionParty: "BOL",
    destinationCountry: "NL",
    pickupPoint: false,
    timeFrameType: "REGULAR",
    accountDefaultMethod: "vvb",
    vvbRegistered: null,
  },
  {
    sellerAccount: "IBBO",
    bolOrderId: "SIM-1002",
    orderItems: [{ orderItemId: "item-2" }],
    fulfilmentMethod: "FBR",
    distributionParty: "RETAILER",
    destinationCountry: "BE",
    pickupPoint: true,
    timeFrameType: "REGULAR",
    accountDefaultMethod: "bol_label",
    vvbRegistered: null,
  },
  {
    sellerAccount: "SOROH",
    bolOrderId: "SIM-1003",
    orderItems: [{ orderItemId: "item-3" }],
    fulfilmentMethod: "FBB",
    distributionParty: "BOL",
    destinationCountry: "NL",
    pickupPoint: false,
    timeFrameType: "REGULAR",
    accountDefaultMethod: "bol_label",
    vvbRegistered: null,
  },
];

function BolLabelsPage() {
  const service = useMemo(() => new BolLabelService(), []);
  const [tick, setTick] = useState(0);
  const [results, setResults] = useState<string[]>([]);
  void tick;

  function buyBulk() {
    const jobs = orders
      .filter((o) => resolveShippingMethod(o).method !== "lvb")
      .map((ctx) => ({ ctx, option: pickDeliveryOption(filterDeliveryOptions(options, ctx))! }))
      .filter((j) => j.option);
    const out = bulkPurchaseLabels(service, jobs);
    setResults(
      out.map((r) =>
        r.ok
          ? `${r.bolOrderId} (${r.sellerAccount}): ${r.label!.method} ${r.label!.transporterCode} ${eur(r.label!.labelPriceCents)} — ${r.label!.trackAndTrace} (simulatie)`
          : `${r.bolOrderId} (${r.sellerAccount}): mislukt — ${r.error}`,
      ),
    );
    setTick((t) => t + 1);
  }

  const margin = marginAfterLabel({
    revenueCents: 4000,
    productCostCents: 1200,
    commissionCents: 635,
    labelPriceCents: 590,
  });

  return (
    <Page
      title="Verzenden via bol & bol-labels"
      intro="bol geeft zelf labels: VVB, regulier bol-label, eigen vervoerder of LVB. Simulatie — geen live aankoop, bol-schrijven uit."
    >
      <Card>
        <h2 className="font-semibold">Verzendmethode per bestelling/account</h2>
        <Table head={["Account", "Order", "Bestemming", "Methode", "Reden", "Aanbevolen label"]}>
          {orders.map((o) => {
            const resolved = resolveShippingMethod(o);
            const picked = pickDeliveryOption(filterDeliveryOptions(options, o));
            return (
              <tr key={o.bolOrderId}>
                <td>{o.sellerAccount}</td>
                <td>{o.bolOrderId}</td>
                <td>
                  {o.destinationCountry}
                  {o.pickupPoint ? " · afhaalpunt" : ""}
                </td>
                <td>
                  <Tag>{resolved.method}</Tag>
                </td>
                <td className="text-sm">{resolved.reason}</td>
                <td>
                  {resolved.method === "lvb" || !picked
                    ? "—"
                    : `${picked.transporterCode} ${picked.labelType} ${eur(picked.labelPriceCents)}`}
                </td>
              </tr>
            );
          })}
        </Table>
        <p className="text-sm text-muted-foreground">
          VVB-registratie per account: غير مثبت (aanmelden via Seller Dashboard &gt; Instellingen
          &gt; Diensten). Labelprijs wordt pas belast bij verzendregistratie met shippingLabelId;
          herprint is hetzelfde label, nooit dubbel belast. Marge na label (voorbeeld €40):
          {eur(margin.marginCents)}.
        </p>
        <Button onClick={buyBulk}>Koop labels bulk (simulatie) + printwachtrij</Button>
        {results.map((r) => (
          <p key={r} className="text-sm">
            {r}
          </p>
        ))}
      </Card>
    </Page>
  );
}
