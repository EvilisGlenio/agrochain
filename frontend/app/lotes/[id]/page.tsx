import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LotView } from "@/components/lot-view";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Lote #${id} | AgroChain`,
    description: "Origem, dados e caminho do lote, da colheita à venda, gravados em blockchain.",
  };
}

export default async function LotPage({ params }: Props) {
  const { id } = await params;

  if (!/^\d{1,15}$/.test(id)) {
    notFound();
  }

  return <LotView id={Number(id)} />;
}
