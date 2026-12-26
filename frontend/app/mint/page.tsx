"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarDays, Loader2, ShieldCheck, Sprout, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { contractAddresses, getNftContract } from "@/lib/contracts";
import { canMint, formatHarvestDate, formatWeight, shortAddress, textFits } from "@/lib/lots";
import { networkLabel, waitForPublicBlock } from "@/lib/network";
import { useHasWallet } from "@/lib/use-has-wallet";
import { connectOnRightNetwork, getWalletErrorMessage } from "@/lib/web3";

const productOptions = [
  { value: "soja", label: "Soja", icon: "🌾" },
  { value: "café", label: "Café", icon: "☕" },
  { value: "cacau", label: "Cacau", icon: "🍫" },
  { value: "queijo", label: "Queijo", icon: "🧀" },
  { value: "milho", label: "Milho", icon: "🌽" },
  { value: "outro", label: "Outro", icon: "+" },
];

const emptyForm = {
  description: "",
  weightKg: "",
  harvestDate: "",
  origin: "",
  producerCode: "",
  certification: "",
};

type FormField = keyof typeof emptyForm;

export default function MintPage() {
  const hasWallet = useHasWallet();
  const [address, setAddress] = useState("");
  const [isMinter, setIsMinter] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState("soja");
  const [customProduct, setCustomProduct] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [mintedId, setMintedId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMinting, setIsMinting] = useState(false);

  const today = new Date().toLocaleDateString("en-CA");
  const productType = selectedProduct === "outro" ? customProduct.trim() : selectedProduct;
  const weightKg = /^[1-9]\d{0,14}$/.test(form.weightKg.trim()) ? Number(form.weightKg) : 0;
  const harvestedAt = form.harvestDate && form.harvestDate <= today ? Date.parse(`${form.harvestDate}T00:00:00Z`) / 1000 : 0;
  const textsFit = [productType, form.description, form.origin, form.producerCode, form.certification].every(textFits);
  const isFormReady = Boolean(productType && form.origin.trim() && weightKg && harvestedAt && textsFit);

  const statusItems = [
    {
      tone: contractAddresses.nft ? "success" : "pending",
      title: "Contrato de lotes",
      detail: contractAddresses.nft ? `Configurado na ${networkLabel}.` : "Falta configurar NEXT_PUBLIC_AGRO_NFT.",
    },
    {
      tone: address ? "success" : "pending",
      title: "Carteira",
      detail: address || "Conecte a carteira para emitir.",
    },
    {
      tone: isMinter ? "success" : address ? "warning" : "pending",
      title: "Permissão para emitir",
      detail: isMinter
        ? "Confirmada no contrato."
        : address
          ? "Esta carteira não pode emitir. Peça a permissão a quem publicou o contrato."
          : "Verificada depois de conectar.",
    },
    {
      tone: isFormReady ? "success" : "pending",
      title: "Dados do lote",
      detail: isFormReady
        ? "Tudo preenchido."
        : textsFit
          ? "Preencha produto, origem, peso em kg inteiros e uma data de colheita que já passou."
          : "Um dos textos está longo demais. O limite é de 160 letras, e as com acento contam em dobro.",
    },
  ] as const;

  function updateField(field: FormField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleConnect() {
    setError("");
    setIsConnecting(true);

    try {
      const connection = await connectOnRightNetwork();
      setAddress(connection.address);
      setIsMinter(await canMint(connection.address));
    } catch (connectError) {
      setError(getWalletErrorMessage(connectError));
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleMint() {
    setError("");
    setMintedId(null);
    setIsMinting(true);

    try {
      const { signer } = await connectOnRightNetwork();
      const nft = getNftContract(signer);
      const tx = await nft.mintLot({
        productType,
        description: form.description.trim(),
        weightKg,
        harvestedAt,
        origin: form.origin.trim(),
        producerCode: form.producerCode.trim(),
        certification: form.certification.trim(),
      });
      const receipt = await tx.wait();
      await waitForPublicBlock(receipt.blockNumber);
      const minted = receipt.logs
        .map((log: { topics: string[]; data: string }) => nft.interface.parseLog(log))
        .find((log: { name: string } | null) => log?.name === "LotMinted");

      setMintedId(Number(minted.args.tokenId));
      setForm(emptyForm);
    } catch (mintError) {
      setError(getWalletErrorMessage(mintError));
    } finally {
      setIsMinting(false);
    }
  }

  return (
    <div className="mint-layout">
      <div className="mint-main">
        <section className="mint-header">
          <p className="mint-breadcrumb"><Link href="/lotes">Lotes</Link> <span>›</span> Emitir</p>
          <div className="mint-header__row">
            <div>
              <h1 className="mint-title">Emitir um lote</h1>
              <p className="mint-subtitle">Os dados ficam gravados no contrato, e o lote ganha uma página pública com QR code.</p>
            </div>
            <div className="mint-wallet-pill">
              <Wallet size={16} />
              {address ? `${shortAddress(address)} · ${networkLabel}` : "Carteira não conectada"}
            </div>
          </div>
        </section>

        <div className="mint-grid">
          <Card className="mint-card mint-card--wide">
            <CardHeader>
              <CardTitle>Produto</CardTitle>
              <CardDescription>Escolha a categoria e descreva o lote.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="chip-group">
                {productOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`select-chip${selectedProduct === option.value ? " select-chip--active" : ""}`}
                    aria-pressed={selectedProduct === option.value}
                    onClick={() => setSelectedProduct(option.value)}
                  >
                    <span>{option.icon}</span>
                    {option.label}
                  </button>
                ))}
              </div>

              {selectedProduct === "outro" ? (
                <div className="field-stack">
                  <Label htmlFor="custom-product">Qual produto?</Label>
                  <Input
                    id="custom-product"
                    value={customProduct}
                    onChange={(event) => setCustomProduct(event.target.value)}
                    placeholder="Ex.: mel, pimenta, algodão"
                  />
                </div>
              ) : null}

              <div className="field-stack">
                <Label htmlFor="description">Descrição (opcional)</Label>
                <Input
                  id="description"
                  value={form.description}
                  onChange={(event) => updateField("description", event.target.value)}
                  placeholder="Ex.: variedade, safra ou detalhe comercial"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="mint-card mint-card--preview">
            <CardHeader>
              <CardTitle>Prévia</CardTitle>
              <CardDescription>É isto que será gravado.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="nft-preview">
                <div className="nft-preview__badge">
                  <Sprout size={18} />
                </div>
                <div className="nft-preview__content">
                  <strong>{productType || "Produto"}</strong>
                  <p className="card__description">O número do lote sai na emissão</p>
                </div>
              </div>

              <div className="preview-meta">
                <PreviewRow label="Origem" value={form.origin.trim() || "A preencher"} />
                <PreviewRow label="Peso" value={weightKg ? formatWeight(weightKg) : "A preencher"} />
                <PreviewRow label="Colheita" value={harvestedAt ? formatHarvestDate(harvestedAt) : "A preencher"} />
                <PreviewRow label="Produtor" value={form.producerCode.trim() || "Não informado"} />
                <PreviewRow label="Certificação" value={form.certification.trim() || "Não informada"} />
              </div>
            </CardContent>
          </Card>

          <Card className="mint-card mint-card--wide">
            <CardHeader>
              <CardTitle>Dados do lote</CardTitle>
              <CardDescription>Tudo aqui fica público e não pode ser apagado. Não coloque CPF nem outros dados pessoais.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mint-form-grid">
                <div className="field-stack">
                  <Label htmlFor="origin">Origem</Label>
                  <Input
                    id="origin"
                    value={form.origin}
                    onChange={(event) => updateField("origin", event.target.value)}
                    placeholder="Ex.: Mossoró, RN"
                  />
                </div>

                <div className="field-stack">
                  <Label htmlFor="weight">Peso (kg)</Label>
                  <Input
                    id="weight"
                    inputMode="numeric"
                    value={form.weightKg}
                    onChange={(event) => updateField("weightKg", event.target.value)}
                    placeholder="Ex.: 2500"
                  />
                </div>

                <div className="field-stack">
                  <Label htmlFor="harvest-date">Data da colheita</Label>
                  <div className="input-with-icon">
                    <Input
                      id="harvest-date"
                      type="date"
                      max={today}
                      value={form.harvestDate}
                      onChange={(event) => updateField("harvestDate", event.target.value)}
                    />
                    <CalendarDays size={16} />
                  </div>
                </div>

                <div className="field-stack">
                  <Label htmlFor="producer-code">Código do produtor (opcional)</Label>
                  <Input
                    id="producer-code"
                    value={form.producerCode}
                    onChange={(event) => updateField("producerCode", event.target.value)}
                    placeholder="Ex.: PROD-00182"
                  />
                </div>

                <div className="field-stack">
                  <Label htmlFor="certification">Certificação (opcional)</Label>
                  <Input
                    id="certification"
                    value={form.certification}
                    onChange={(event) => updateField("certification", event.target.value)}
                    placeholder="Ex.: Orgânico, Fair Trade"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="mint-card mint-card--status">
            <CardHeader>
              <CardTitle>Emissão</CardTitle>
              <CardDescription>O que já está pronto e o que falta.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="status-checklist">
                {statusItems.map((item) => (
                  <div key={item.title} className="status-checklist__item">
                    <span className={`status-dot status-dot--${item.tone}`} />
                    <div>
                      <strong>{item.title}</strong>
                      <p className="card__description" style={{ overflowWrap: "anywhere" }}>{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              {mintedId !== null ? (
                <div className="notice notice--success" role="status">
                  Lote #{mintedId} emitido. <Link href={`/lotes/${mintedId}`} className="text-link">Abrir a página do lote</Link>
                </div>
              ) : null}
              {error ? <div className="notice notice--error" role="alert">{error}</div> : null}
              {!hasWallet ? <p className="field-hint">Para emitir, instale a MetaMask. Ver os lotes não exige carteira.</p> : null}

              <div className="mint-actions">
                <Button onClick={handleConnect} variant="secondary" disabled={isConnecting || !hasWallet}>
                  {isConnecting ? <Loader2 size={16} className="animate-spin" /> : <Wallet size={16} />}
                  {address ? "Carteira conectada" : "Conectar carteira"}
                </Button>
                <Button onClick={handleMint} disabled={isMinting || !isMinter || !isFormReady} size="lg">
                  {isMinting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  {isMinting ? "Emitindo..." : "Emitir lote"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="preview-row">
      <span>{label}</span>
      <strong style={{ overflowWrap: "anywhere" }}>{value}</strong>
    </div>
  );
}
