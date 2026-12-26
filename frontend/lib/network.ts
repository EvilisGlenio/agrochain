import { JsonRpcProvider, toQuantity } from "ethers";

export const LOCAL_CHAIN_ID = 31337;
export const SEPOLIA_CHAIN_ID = 11155111;

const defaultRpcUrls: Record<number, string> = {
  [LOCAL_CHAIN_ID]: "http://127.0.0.1:8545",
  [SEPOLIA_CHAIN_ID]: "https://ethereum-sepolia-rpc.publicnode.com",
};

const networkLabels: Record<number, string> = {
  [LOCAL_CHAIN_ID]: "rede local",
  [SEPOLIA_CHAIN_ID]: "Sepolia",
};

export const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || SEPOLIA_CHAIN_ID);
export const chainIdHex = toQuantity(chainId);
export const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || defaultRpcUrls[chainId] || "";
export const networkLabel = networkLabels[chainId] ?? process.env.NEXT_PUBLIC_NETWORK_NAME ?? `rede ${chainId}`;

let publicProvider: JsonRpcProvider | undefined;

// Leitura sem carteira: quem só quer ver o app não precisa da MetaMask.
export function getPublicProvider() {
  if (!rpcUrl) {
    throw new Error("Configure NEXT_PUBLIC_RPC_URL para ler os contratos nesta rede.");
  }

  publicProvider ??= new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
  return publicProvider;
}

const SYNC_ATTEMPTS = 15;
const SYNC_INTERVAL_MS = 1_000;

/**
 * A carteira e a leitura pública podem usar nós diferentes. Espera o nó público chegar ao bloco
 * da transação, para a tela não mostrar os dados de antes dela.
 */
export async function waitForPublicBlock(blockNumber: number) {
  for (let attempt = 0; attempt < SYNC_ATTEMPTS; attempt += 1) {
    if ((await getPublicProvider().getBlockNumber()) >= blockNumber) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, SYNC_INTERVAL_MS));
  }
}
