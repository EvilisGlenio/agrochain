import { id as hashText, isError } from "ethers";
import { contractAddresses, getNftContract } from "@/lib/contracts";
import { getPublicProvider } from "@/lib/network";

export const MAX_TEXT_BYTES = 160;

export const MINTER_ROLE = hashText("MINTER_ROLE");
export const HANDLER_ROLE = hashText("HANDLER_ROLE");

// A ordem é a mesma do enum Stage do contrato.
export const stageLabels = ["Colheita", "Transporte", "Armazenagem", "Venda"] as const;

// A colheita entra sozinha na emissão, então não aparece no formulário.
export const recordableStages = [1, 2, 3] as const;

export type LotEvent = {
  stage: number;
  author: string;
  recordedAt: number;
  location: string;
  note: string;
};

export type LotSummary = {
  id: number;
  productType: string;
  description: string;
  weightKg: number;
  harvestedAt: number;
  origin: string;
  producerCode: string;
  certification: string;
  producer: string;
  createdAt: number;
  closed: boolean;
};

export type LotDetails = LotSummary & {
  owner: string;
  history: LotEvent[];
};

function getPublicNftContract() {
  if (!contractAddresses.nft) {
    throw new Error("O endereço do contrato de lotes não está configurado.");
  }

  return getNftContract(getPublicProvider());
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toSummary(id: number, lot: any, closed: boolean): LotSummary {
  return {
    id,
    productType: lot.data.productType,
    description: lot.data.description,
    weightKg: Number(lot.data.weightKg),
    harvestedAt: Number(lot.data.harvestedAt),
    origin: lot.data.origin,
    producerCode: lot.data.producerCode,
    certification: lot.data.certification,
    producer: lot.producer,
    createdAt: Number(lot.createdAt),
    closed,
  };
}

export async function countLots() {
  return Number(await getPublicNftContract().nextTokenId());
}

/** Lê os lotes de `before - 1` para trás, do mais novo ao mais antigo. */
export async function loadLots(before: number, limit: number) {
  const nft = getPublicNftContract();
  const ids = Array.from({ length: Math.min(before, limit) }, (_, index) => before - 1 - index);

  return Promise.all(
    ids.map(async (id) => {
      const [lot, closed] = await Promise.all([nft.getLot(id), nft.isClosed(id)]);
      return toSummary(id, lot, closed);
    })
  );
}

/** Devolve null quando o lote não existe. */
export async function loadLot(id: number): Promise<LotDetails | null> {
  const nft = getPublicNftContract();

  try {
    const [lot, history, closed, owner] = await Promise.all([
      nft.getLot(id),
      nft.getHistory(id),
      nft.isClosed(id),
      nft.ownerOf(id),
    ]);

    return {
      ...toSummary(id, lot, closed),
      owner,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      history: history.map((item: any) => ({
        stage: Number(item.stage),
        author: item.author,
        recordedAt: Number(item.recordedAt),
        location: item.location,
        note: item.note,
      })),
    };
  } catch (error) {
    // O contrato recusa a leitura (ERC721NonexistentToken). Contrato ausente não traz dados no erro.
    if (isError(error, "CALL_EXCEPTION") && error.data && error.data !== "0x") {
      return null;
    }

    throw error;
  }
}

export async function canMint(address: string): Promise<boolean> {
  return getPublicNftContract().hasRole(MINTER_ROLE, address);
}

export async function canRecord(address: string, lot: LotDetails): Promise<boolean> {
  if (address.toLowerCase() === lot.owner.toLowerCase()) {
    return true;
  }

  return getPublicNftContract().hasRole(HANDLER_ROLE, address);
}

export function textFits(value: string) {
  return new TextEncoder().encode(value).length <= MAX_TEXT_BYTES;
}

export function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatWeight(kg: number) {
  return `${new Intl.NumberFormat("pt-BR").format(kg)} kg`;
}

/** A data da colheita é guardada como meia-noite UTC. Ler em UTC evita mostrar o dia anterior no Brasil. */
export function formatHarvestDate(seconds: number) {
  return new Date(seconds * 1000).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

export function formatDateTime(seconds: number) {
  return new Date(seconds * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
