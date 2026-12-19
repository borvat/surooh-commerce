import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Page, Table, Tag, Card } from "@/components/app/page";
import {
  MotherStockEngine,
  planPushes,
  type ChildOffer,
  type MotherProduct,
} from "@/lib/mother-stock";

// Simulation screen for the three mother-stock scenarios (bol only):
// 1) mother A under 10 EANs, 2) bundle EAN = 2A+1B, 3) pack EANs 2/6.
// Live data binds after the migration lands on staging; bol writes off.
const EANS = Array.from({ length: 10 }, (_, i) => `87853039128${String(i).padStart(2, "0")}`);

function demoEngine() {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "MOEDER-A",
      name: "Moederproduct A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
    },
    { id: "b", sku: "MOEDER-B", name: "Moederproduct B", onHand: 40, reserved: 0, safetyBuffer: 0 },
  ];
  const base = {
    bolOfferId: "",
    sellerAccount: "IBBO",
    fulfillment: "FBR" as const,
    mappingStatus: "CONFIRMED" as const,
    stockCap: null,
    stockFloor: null,
    paused: false,
    lastPushedQty: null,
  };
  const children: ChildOffer[] = [
    ...EANS.map((ean, i) => ({
      ...base,
      id: `single-${i}`,
      ean,
      bolOfferId: `offer-${i}`,
      sellerAccount: i % 2 ? "IBBO" : "SOROH",
      stockCap: i === 0 ? 5 : null,
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    })),
    {
      ...base,
      id: "pack2",
      ean: "8785303912910",
      bolOfferId: "offer-pack2",
      recipe: [{ motherId: "a", qtyPerUnit: 2 }],
    },
    {
      ...base,
      id: "pack6",
      ean: "8785303912911",
      bolOfferId: "offer-pack6",
      recipe: [{ motherId: "a", qtyPerUnit: 6 }],
    },
    {
      ...base,
      id: "bundle",
      ean: "8785303912900",
      bolOfferId: "offer-bundle",
      recipe: [
        { motherId: "a", qtyPerUnit: 2 },
        { motherId: "b", qtyPerUnit: 1 },
      ],
    },
  ];
  return new MotherStockEngine(mothers, children);
}

export const Route = createFileRoute("/_authenticated/mother-stock")({
  head: () => ({
    meta: [
      { title: "Moedervoorraad · BORVAT" },
      {
        name: "description",
        content: "Eén moederpool voor tien bol-EAN's, bundels en verpakkingen.",
      },
    ],
  }),
  component: MotherStockPage,
});

function MotherStockPage() {
  const [engine] = useState(demoEngine);
  const [, setTick] = useState(0);
  const [orderSeq, setOrderSeq] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const targets = useMemo(() => engine.targets(), [engine, orderSeq]);
  const pushes = planPushes(engine);
  const bundle = engine.children.find((c) => c.id === "bundle")!;

  async function sell(ean: string) {
    try {
      await engine.reserve(ean, 1, `DEMO-ORD-${orderSeq}`);
      setOrderSeq((n) => n + 1);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setTick((n) => n + 1);
  }

  function setRecipeQty(motherId: string, qty: number) {
    const line = bundle.recipe.find((l) => l.motherId === motherId);
    if (line && qty > 0) line.qtyPerUnit = qty;
    setTick((n) => n + 1);
  }

  const recipeLabel = (c: ChildOffer) =>
    c.recipe.map((l) => `${l.qtyPerUnit}× ${engine.mother(l.motherId).sku}`).join(" + ");

  return (
    <Page
      title="Moedervoorraad"
      intro="Eén pool per moederproduct: tien EAN's, bundels en verpakkingen trekken allemaal van dezelfde moeder af."
    >
      <div className="mb-4 flex flex-wrap gap-3">
        {[...engine.mothers.values()].map((m) => (
          <Card key={m.id} className="flex items-center gap-3">
            <strong>{m.name}</strong>
            <Tag tone="success">Op voorraad: {m.onHand}</Tag>
            <Tag tone="warning">Gereserveerd: {m.reserved}</Tag>
            <Tag tone="neutral">Beschikbaar: {engine.available(m.id)}</Tag>
          </Card>
        ))}
        <Tag tone="neutral">Testmodus — bol-schrijven uit</Tag>
      </div>
      {error ? <p className="mb-2 text-sm text-destructive">{error}</p> : null}

      <Table
        head={[
          "EAN",
          "Account",
          "Recept (stukken per eenheid)",
          "Cap",
          "Doelvoorraad bol",
          "Actie",
        ]}
      >
        {engine.children.map((c) => (
          <tr key={c.id}>
            <td className="py-2 font-mono">{c.ean}</td>
            <td>{c.sellerAccount}</td>
            <td>{recipeLabel(c)}</td>
            <td>{c.stockCap ?? "—"}</td>
            <td>
              <strong>{targets.get(c.ean)}</strong>
            </td>
            <td>
              <Button size="sm" variant="outline" onClick={() => void sell(c.ean)}>
                Verkoop 1
              </Button>
            </td>
          </tr>
        ))}
      </Table>

      <Card className="mt-4">
        <h2 className="mb-2 font-semibold">Recept bundel-EAN {bundle.ean} bewerken</h2>
        <div className="flex flex-wrap items-end gap-4">
          {bundle.recipe.map((l) => (
            <label key={l.motherId} className="text-sm">
              Stukken {engine.mother(l.motherId).sku} per bundel
              <Input
                type="number"
                min={1}
                className="mt-1 w-24"
                value={l.qtyPerUnit}
                onChange={(e) => setRecipeQty(l.motherId, Number(e.target.value))}
              />
            </label>
          ))}
          <p className="text-sm text-muted-foreground">
            Bundelbeschikbaarheid nu: <strong>{targets.get(bundle.ean)}</strong> (laagste component
            bepaalt). Geneste bundels: fase 2.
          </p>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="mb-2 font-semibold">Laatste afboekingen (EAN + order + component)</h2>
        {engine.ledger.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nog geen verkopen in deze simulatie.</p>
        ) : (
          <Table head={["Gebeurtenis", "EAN", "Order", "Component", "Stukken", "Beschikbaar na"]}>
            {[...engine.ledger].reverse().map((l, i) => (
              <tr key={i}>
                <td className="py-1">{l.event}</td>
                <td className="font-mono">{l.ean ?? "—"}</td>
                <td>{l.orderRef ?? "—"}</td>
                <td>{engine.mother(l.motherId).sku}</td>
                <td>{l.pieces}</td>
                <td>{l.onHandAfter - l.reservedAfter}</td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-2 text-sm text-muted-foreground">
          Gesimuleerde bol-pushes in outbox: {pushes.length}. Er wordt niets naar bol gestuurd
          zolang schrijven uit staat.
        </p>
      </Card>
    </Page>
  );
}
