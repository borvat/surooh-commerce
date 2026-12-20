import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Page, Table, Tag, Card } from "@/components/app/page";
import {
  MotherStockEngine,
  planAccountPushes,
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
      sku: "SUROOH-A-001",
      supplierReference: "SUP-A-991",
      basePriceCents: 300,
      internalBarcode: "INT-A-001",
      name: "Moederproduct A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
    },
    {
      id: "b",
      sku: "SUROOH-B-001",
      name: "Moederproduct B",
      onHand: 40,
      reserved: 0,
      safetyBuffer: 0,
    },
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
  const engine = new MotherStockEngine(mothers, children, {
    accounts: [
      {
        id: "IBBO",
        name: "bol-account IBBO",
        credentialRef: "bol-ibbo",
        priority: 1,
        marginScore: 10,
        active: true,
      },
      {
        id: "SOROH",
        name: "bol-account SOROH",
        credentialRef: "bol-soroh",
        priority: 2,
        marginScore: 20,
        active: true,
      },
    ],
    policies: [{ accountId: "IBBO", motherId: "a", guaranteedReserve: 30 }],
    scarcity: { mode: "fair", threshold: 10 },
  });
  engine.syncChildReferences(); // children copy mother SKU/reference
  engine.children.forEach((c, i) => {
    c.priceCents = 995 + i * 100; // each child its own price (demo)
    c.bolName = `Bol-titel ${c.ean}`; // read-only mirror from bol
  });
  return engine;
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
  const [search, setSearch] = useState("");
  const [ledgerAccount, setLedgerAccount] = useState("");
  // The local simulator mutates recipes as well as sales on the same engine.
  const targets = engine.targets();
  const pushes = planAccountPushes(engine);
  const bundle = engine.children.find((c) => c.id === "bundle")!;

  async function sell(ean: string) {
    try {
      const offer = engine.children.find((c) => c.ean === ean);
      await engine.reserve(ean, 1, `DEMO-ORD-${orderSeq}`, offer?.sellerAccount);
      setOrderSeq((n) => n + 1);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setTick((n) => n + 1);
  }

  function setRecipeQty(motherId: string, qty: number) {
    const line = bundle.recipe.find((l) => l.motherId === motherId);
    if (line && Number.isSafeInteger(qty) && qty > 0) line.qtyPerUnit = qty;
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
            <span className="font-mono text-sm">{m.sku}</span>
            {m.basePriceCents != null ? (
              <Tag tone="neutral">Basisprijs: €{(m.basePriceCents / 100).toFixed(2)}</Tag>
            ) : null}
            {m.supplierReference ? (
              <span className="text-sm text-muted-foreground">
                Leverancier: {m.supplierReference}
              </span>
            ) : null}
            <Tag tone="success">Op voorraad: {m.onHand}</Tag>
            <Tag tone="warning">Gereserveerd: {m.reserved}</Tag>
            <Tag tone="neutral">Beschikbaar: {engine.available(m.id)}</Tag>
          </Card>
        ))}
        <Tag tone="neutral">Testmodus — bol-schrijven uit</Tag>
      </div>
      {error ? <p className="mb-2 text-sm text-destructive">{error}</p> : null}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input
          className="w-72"
          placeholder="Zoek op SKU / referentie / EAN"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search ? (
          <span className="text-sm">
            Gevonden moeder:{" "}
            {engine
              .searchMothers(search)
              .map((m) => m.sku)
              .join(", ") || "—"}
          </span>
        ) : null}
        {engine.accounts().map((a) => (
          <Tag key={a.id} tone="neutral">
            {a.name} · pool A: {engine.accountPool(a.id, "a")}
          </Tag>
        ))}
      </div>
      <p className="mb-2 text-sm text-muted-foreground">
        De hoeveelheid van de moeder IS de hoeveelheid van de kinderen: één getal bij de moeder, elk
        kind toont datzelfde getal (bundel/verpakking afgeleid via recept). Verkoop ergens = moeder
        daalt = alle kinderen dalen mee. De moeder bezit ook de basis-SKU/referentie; alle kinderen
        (EAN's, bundels, verpakkingen, alle bol-accounts) kopiëren die. EAN onderscheidt het aanbod,
        SKU de moederfamilie.
      </p>
      <Table
        head={[
          "EAN",
          "Account",
          "Gekopieerde moederreferentie",
          "Recept (stukken per eenheid)",
          "Cap",
          "Doelvoorraad bol",
          "Bol-naam (alleen-lezen)",
          "Eigen prijs",
          "Marge",
          "Actie",
        ]}
      >
        {engine.children.map((c) => (
          <tr key={c.id}>
            <td className="py-2 font-mono">{c.ean}</td>
            <td>{c.sellerAccount}</td>
            <td className="font-mono">{c.accountReference ?? engine.inheritedReference(c)}</td>
            <td>{recipeLabel(c)}</td>
            <td>{c.stockCap ?? "—"}</td>
            <td>
              <strong>{targets.get(c.ean)}</strong>
            </td>
            <td className="text-sm text-muted-foreground">{c.bolName ?? "—"}</td>
            <td>{c.priceCents != null ? `€${(c.priceCents / 100).toFixed(2)}` : "—"}</td>
            <td>
              {engine.childLoss(c)?.losing ? (
                <Tag tone="danger">
                  Verlies €{((engine.childLoss(c)?.lossPerSaleCents ?? 0) / 100).toFixed(2)}/verkoop
                </Tag>
              ) : null}{" "}
              {engine.childMargin(c)
                ? `€${(engine.childMargin(c)!.marginCents / 100).toFixed(2)} (${engine.childMargin(c)!.marginPct}%)`
                : "غير مثبت"}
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
        <h2 className="mb-2 font-semibold">
          Verliezende kinderen (الخسرانين) — op basis van moeder-basisprijs
        </h2>
        {engine.losingChildren().length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Geen verliezende kinderen op basisprijsbasis. Kanaalkosten ontbreken in deze simulatie,
            dus basis = alleen moeder-basisprijs.
          </p>
        ) : (
          <Table head={["Account", "EAN", "Verlies/verkoop", "Basis", "Voorgestelde min. prijs"]}>
            {engine.losingChildren().map((l) => (
              <tr key={l.offer.id}>
                <td className="py-1">{l.offer.sellerAccount}</td>
                <td className="font-mono">{l.offer.ean}</td>
                <td>
                  <Tag tone="danger">€{(l.lossPerSaleCents / 100).toFixed(2)}</Tag>
                </td>
                <td>{l.basis === "base_only" ? "alleen basisprijs" : "basis + kanaal"}</td>
                <td>
                  {l.suggestedMinPriceCents != null
                    ? `€${(l.suggestedMinPriceCents / 100).toFixed(2)}`
                    : "—"}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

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
        <h2 className="mb-2 font-semibold">
          Laatste afboekingen (account + EAN + order + component)
        </h2>
        <div className="mb-2 flex gap-2">
          {["", ...engine.accounts().map((a) => a.id)].map((id) => (
            <Button
              key={id || "all"}
              size="sm"
              variant={ledgerAccount === id ? "default" : "outline"}
              onClick={() => setLedgerAccount(id)}
            >
              {id || "Alle accounts"}
            </Button>
          ))}
        </div>
        {engine.ledger.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nog geen verkopen in deze simulatie.</p>
        ) : (
          <Table
            head={[
              "Gebeurtenis",
              "Account",
              "EAN",
              "Order",
              "Component",
              "Stukken",
              "Beschikbaar na",
            ]}
          >
            {[...engine.ledger]
              .reverse()
              .filter((l) => !ledgerAccount || l.sellerAccount === ledgerAccount)
              .map((l, i) => (
                <tr key={i}>
                  <td className="py-1">{l.event}</td>
                  <td>{l.sellerAccount ?? "—"}</td>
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
