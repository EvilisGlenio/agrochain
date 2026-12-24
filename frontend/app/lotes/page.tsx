"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { LotSummary, countLots, formatHarvestDate, formatWeight, loadLots } from "@/lib/lots";
import { networkLabel } from "@/lib/network";
import { getWalletErrorMessage } from "@/lib/web3";

const PAGE_SIZE = 12;

export default function LotsPage() {
  const [lots, setLots] = useState<LotSummary[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  useEffect(() => {
    let ignore = false;

    async function loadFirstPage() {
      try {
        const count = await countLots();
        const firstPage = await loadLots(count, PAGE_SIZE);

        if (!ignore) {
          setLots(firstPage);
          setTotal(count);
        }
      } catch (loadError) {
        if (!ignore) setError(getWalletErrorMessage(loadError));
      }
    }

    void loadFirstPage();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleLoadMore() {
    setError("");
    setIsLoadingMore(true);

    try {
      const nextPage = await loadLots(lots[lots.length - 1].id, PAGE_SIZE);
      setLots((current) => [...current, ...nextPage]);
    } catch (loadError) {
      setError(getWalletErrorMessage(loadError));
    } finally {
      setIsLoadingMore(false);
    }
  }

  return (
    <div className="mint-layout">
      <section className="mint-header__row">
        <div>
          <h1 className="mint-title">Lotes</h1>
          <p className="mint-subtitle">Lidos direto do contrato na {networkLabel}. Você não precisa de carteira para consultar.</p>
        </div>
        <Link href="/mint" className="card__link">Emitir um lote</Link>
      </section>

      {error ? <div className="notice notice--error" role="alert">Não deu para ler os lotes. {error}</div> : null}
      {total === null && !error ? <p className="card__description" role="status">Lendo os lotes...</p> : null}
      {total === 0 ? <p className="card__description">Nenhum lote emitido ainda.</p> : null}

      <div className="lot-grid">
        {lots.map((lot) => (
          <Link key={lot.id} href={`/lotes/${lot.id}`} className="lot-card">
            <div className="lot-card__top">
              <span className="card__description">Lote #{lot.id}</span>
              <span className={`status-tag ${lot.closed ? "status-tag--success" : "status-tag--pending"}`}>
                {lot.closed ? "Vendido" : "Em andamento"}
              </span>
            </div>
            <h2 className="lot-card__title">{lot.productType}</h2>
            <p className="card__description">{lot.origin}</p>
            <p className="card__description">{formatWeight(lot.weightKg)} · colhido em {formatHarvestDate(lot.harvestedAt)}</p>
          </Link>
        ))}
      </div>

      {total !== null && lots.length < total ? (
        <Button onClick={handleLoadMore} variant="outline" className="lot-more" disabled={isLoadingMore}>
          {isLoadingMore ? "Lendo..." : "Mostrar mais"}
        </Button>
      ) : null}
    </div>
  );
}
