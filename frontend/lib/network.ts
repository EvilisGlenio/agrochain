import { JsonRpcProvider, toQuantity } from "ethers";

const LOCAL_CHAIN_ID = 31337;
const SEPOLIA_CHAIN_ID = 11155111;

const defaultRpcUrls: Record<number, string> = {
  [LOCAL_CHAIN_ID]: "http://127.0.0.1:8545",
  [SEPOLIA_CHAIN_ID]: "https://ethereum-sepolia-rpc.publicnode.com",
};

const networkLabels: Record<number, string> = {
  [LOCAL_CHAIN_ID]: "rede local",
  [SEPOLIA_CHAIN_ID]: "Sepolia",
};

export const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? SEPOLIA_CHAIN_ID);
export const chainIdHex = toQuantity(chainId);
export const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || defaultRpcUrls[chainId] || "";
export const networkLabel = networkLabels[chainId] ?? process.env.NEXT_PUBLIC_NETWORK_NAME ?? `rede ${chainId}`;

let publicProvider: JsonRpcProvider | undefined;

// Leitura sem carteira: quem abre o link de um lote não precisa da MetaMask.
export function getPublicProvider() {
  if (!rpcUrl) {
    throw new Error("Configure NEXT_PUBLIC_RPC_URL para ler os lotes nesta rede.");
  }

  publicProvider ??= new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
  return publicProvider;
}
