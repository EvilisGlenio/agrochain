"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LotEventForm } from "@/components/lot-event-form";
import {
  LotDetails,
  formatDateTime,
  formatHarvestDate,
  formatWeight,
  loadLot,
  shortAddress,
  stageLabels,
} from "@/lib/lots";
import { networkLabel } from "@/lib/network";
import { getWalletErrorMessage } from "@/lib/web3";

export function LotView({ id }: { id: number }) {
  const [lot, setLot] = useState<LotDetails | null>();
  const [error, setError] = useState("");
  const [pageUrl, setPageUrl] = useState("");

  const refresh = useCallback(async () => {
    try {
      setLot(await loadLot(id));
      setError("");
    } catch (loadError) {
      setError(getWalletErrorMessage(loadError));
    }
  }, [id]);

  useEffect(() => {
    setPageUrl(`${window.location.origin}/lotes/${id}`);
    void refresh();
  }, [id, refresh]);

  if (!lot) {
    return (
      <div className="mint-layout">
        <h1 className="mint-title">Lote #{id}</h1>
        {error ? (
          <div className="notice notice--error" role="alert">Não deu para ler este lote. {error}</div>
        ) : (
          <p className="card__description" role="status">
            {lot === null ? `Este lote não existe na ${networkLabel}.` : "Lendo o lote..."}
          </p>
        )}
        <Link href="/lotes" className="text-link">Ver todos os lotes</Link>
      </div>
    );
  }

  const facts = [
    ["Origem", lot.origin],
    ["Peso", formatWeight(lot.weightKg)],
    ["Colheita", formatHarvestDate(lot.harvestedAt)],
    ["Certificação", lot.certification ? `${lot.certification} (informada pelo produtor)` : "Não informada"],
    ["Código do produtor", lot.producerCode || "Não informado"],
    ["Registrado por", lot.producer],
    ["Dono atual", lot.owner],
  ];

  return (
    <div className="mint-layout">
      <section className="mint-header">
        <p className="mint-breadcrumb"><Link href="/lotes">Lotes</Link> <span>›</span> Lote #{lot.id}</p>
        <div className="mint-header__row">
          <div>
            <h1 className="mint-title lot-title">{lot.productType}</h1>
            {lot.description ? <p className="mint-subtitle">{lot.description}</p> : null}
          </div>
          <span className={`status-tag ${lot.closed ? "status-tag--success" : "status-tag--pending"}`}>
            {lot.closed ? "Vendido" : "Em andamento"}
          </span>
        </div>
      </section>

      <div className="lot-layout">
        <div className="lot-column">
          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Caminho do lote</CardTitle>
              <CardDescription>Cada etapa traz a carteira que registrou e a hora do registro.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="timeline">
                {lot.history.map((item, index) => (
                  <li key={index} className="timeline__item">
                    <strong>{stageLabels[item.stage]}</strong>
                    <p>{item.location}</p>
                    {item.note ? <p className="card__description">{item.note}</p> : null}
                    <p className="card__description">
                      Registrado em {formatDateTime(item.recordedAt)} por <span title={item.author}>{shortAddress(item.author)}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          {lot.closed ? null : <LotEventForm lot={lot} onRecorded={refresh} />}
        </div>

        <div className="lot-column">
          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Dados do lote</CardTitle>
              <CardDescription>Gravados no contrato, na {networkLabel}.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="lot-facts">
                {facts.map(([label, value]) => (
                  <div key={label} className="preview-row">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>QR code</CardTitle>
              <CardDescription>Aponte a câmera para abrir esta página.</CardDescription>
            </CardHeader>
            <CardContent>
              {pageUrl ? (
                <div className="lot-qr">
                  <QRCodeSVG value={pageUrl} size={176} marginSize={2} title={`QR code do lote ${lot.id}`} />
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
