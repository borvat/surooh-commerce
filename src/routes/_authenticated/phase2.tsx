import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Page, Table, Tag, Card } from "@/components/app/page";
import { MotherStockEngine, type ChildOffer, type MotherProduct } from "@/lib/mother-stock";
import { allocateFairScarcity, BolOrderImporter, RepricerLog, ReturnsPortal } from "@/lib/phase2";

// Phase 2 simulation (bol only, writes disabled): order import binding,
// repricer dry-run, returns portal, fair scarcity allocation.
export const Route = createFileRoute("/_authenticated/phase2")({ component: Phase2Page });

const base = {
  bolOfferId: "o",
  fulfillment: "FBR" as const,
  mappingStatus: "CONFIRMED" as const,
  stockCap: null,
  stockFloor: null,
  paused: false,
  lastPushedQty: null,
};

function demo() {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "SUROOH-A-001",
      name: "Moederproduct A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 300,
    },
    {
      id: "b",
      sku: "SUROOH-B-001",
      name: "Moederproduct B",
      onHand: 40,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 200,
    },
  ];
  const children: ChildOffer[] = [
    {
      ...base,
      id: "s1",
      ean: "8785303912801",
      sellerAccount: "IBBO",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
      priceCents: 1495,
      bolName: "Enkel product (bol)",
    },
    {
      ...base,
      id: "pack6",
      ean: "8785303912806",
      sellerAccount: "IBBO",
      recipe: [{ motherId: "a", qtyPerUnit: 6 }],
      priceCents: 4995,
      bolName: "6-pack (bol)",
    },
    {
      ...base,
      id: "bundle",
      ean: "8785303912900",
      sellerAccount: "SOROH",
      priceCents: 999,
      bolName: "Bundel 2A+1B (bol)",
      recipe: [
        { motherId: "a", qtyPerUnit: 2 },
        { motherId: "b", qtyPerUnit: 1 },
      ],
    },
  ];
  const engine = new MotherStockEngine(mothers, children, {
    scarcity: { mode: "fair", threshold: 20 },
  });
  engine.syncChildReferences();
  return engine;
}

const eur = (c: number | null) => (c == null ? "غير مثبت" : `€${(c / 100).toFixed(2)}`);

function Phase2Page() {
  const [tick, setTick] = useState(0);
  const state = useMemo(() => {
    const engine = demo();
    return {
      engine,
      importer: new BolOrderImporter(engine),
      portal: new ReturnsPortal(engine),
      log: new RepricerLog(),
    };
  }, []);
  const [messages, setMessages] = useState<string[]>([]);
  void tick;
  const { engine, importer, portal, log } = state;

  async function importDemo() {
    const r = await importer.importOrder({
      account: "IBBO",
      orderId: `ORD-${importer.importLog.length + 1}`,
      lines: [
        { ean: "8785303912806", reference: "SUROOH-A-001", quantity: 3 },
        { ean: "000-onbekend", quantity: 1 },
      ],
    });
    setMessages(r.map((x) => `${x.ean}: ${x.status} — ${x.reason}`));
    setTick((t) => t + 1);
  }

  const decisions = log.entries.slice(-engine.children.length);
  function runRepricer() {
    const inputs = new Map(
      engine.children.map((c) => [
        `${c.sellerAccount}:${c.ean}`,
        {
          commissionPct: 12.4,
          shippingCents: 600,
          returnsCents: 100,
          competitorPriceCents: 1400,
          weHoldKoopblok: false,
          ceilingCents: 5995,
        },
      ]),
    );
    log.run(engine, inputs);
    setTick((t) => t + 1);
  }

  const scarcity = allocateFairScarcity(10, [
    { accountId: "IBBO", demand: 10, guaranteedReserve: 3 },
    { accountId: "SOROH", demand: 10 },
    { accountId: "NAN", demand: 10 },
  ]);

  return (
    <Page
      title="Fase 2 — bol bestellingen, repricer, retouren"
      intro="Simulatie: bol-schrijven uitgeschakeld, repricer alleen dry-run"
    >
      <Card>
        <h2 className="font-semibold">Bestelimport (simulatie per bol-account)</h2>
        <p className="text-sm text-muted-foreground">
          Moeder A: {engine.mother("a").onHand} op voorraad, {engine.mother("a").reserved}{" "}
          gereserveerd. Onbekende regels gaan naar de review-wachtrij en boeken niets af.
        </p>
        <Button onClick={importDemo}>Importeer demo-bestelling (3× 6-pack + onbekend)</Button>
        {messages.map((m) => (
          <p key={m} className="text-sm">
            {m}
          </p>
        ))}
        <Table head={["Account", "EAN", "Order", "Moeder", "Stuks", "Status"]}>
          {engine.ledger.map((l, i) => (
            <tr key={i}>
              <td>{l.sellerAccount}</td>
              <td>{l.ean}</td>
              <td>{l.orderRef}</td>
              <td>{l.motherSku}</td>
              <td>{l.pieces}</td>
              <td>
                <Tag>{l.event}</Tag>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <h2 className="font-semibold">Repricer per kind (dry-run, geen live prijs)</h2>
        <Button onClick={runRepricer}>Draai repricer (dry-run)</Button>
        <Table head={["Account", "EAN", "Huidig", "Vloer", "Voorstel", "Actie", "Reden"]}>
          {decisions.map((d, i) => (
            <tr key={i}>
              <td>{d.account}</td>
              <td>{d.ean}</td>
              <td>{eur(d.currentCents)}</td>
              <td>{eur(d.floorCents)}</td>
              <td>{eur(d.proposedCents)}</td>
              <td>
                <Tag>{d.action}</Tag>
              </td>
              <td className="text-sm">{d.reason}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <h2 className="font-semibold">Retourportaal (gesimuleerd label)</h2>
        <p className="text-sm text-muted-foreground">
          Aanvraag → label → ontvangst → inspectie → dispositie. Moedervoorraad alleen terug bij
          dispositie “restock”; reparatie/vernietiging nooit.
        </p>
        <Button
          onClick={() => {
            const c = portal.request("IBBO", "ORD-RET", "8785303912801", 1, "verkeerde maat");
            portal.issueLabel(c.id);
            setTick((t) => t + 1);
          }}
        >
          Nieuwe retouraanvraag + label
        </Button>
        <Table head={["Retour", "Account", "EAN", "Status", "Label", "Dispositie", "Refund"]}>
          {portal.cases.map((c) => (
            <tr key={c.id}>
              <td>{c.id}</td>
              <td>{c.account}</td>
              <td>{c.ean}</td>
              <td>
                <Tag>{c.state}</Tag>
              </td>
              <td>{c.label?.tracking ?? "—"}</td>
              <td>{c.disposition ?? "—"}</td>
              <td>{c.refundState}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <h2 className="font-semibold">Eerlijke schaarsteverdeling (aangenomen beleid)</h2>
        <p className="text-sm text-muted-foreground">
          10 stuks schaars, garantie IBBO 3 eerst, rest eerlijk roterend:
          {[...scarcity.allocations.entries()].map(([k, v]) => ` ${k}=${v}`).join(" ·")}
        </p>
      </Card>
    </Page>
  );
}
