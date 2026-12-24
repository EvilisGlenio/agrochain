"use client";

import { BrowserProvider, Eip1193Provider, JsonRpcSigner } from "ethers";
import { chainId, chainIdHex, networkLabel, rpcUrl } from "@/lib/network";

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export function hasEthereum() {
  return typeof window !== "undefined" && typeof window.ethereum !== "undefined";
}

export function getBrowserProvider() {
  if (!hasEthereum()) {
    throw new Error("No injected wallet found");
  }

  const ethereum = window.ethereum;

  if (!ethereum) {
    throw new Error("No injected wallet found");
  }

  return new BrowserProvider(ethereum);
}

export async function connectWallet() {
  const provider = getBrowserProvider();
  await provider.send("eth_requestAccounts", []);

  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const network = await provider.getNetwork();

  return {
    provider,
    signer,
    address,
    network,
  };
}

export async function getConnectedWallet() {
  const provider = getBrowserProvider();
  const accounts = (await provider.send("eth_accounts", [])) as string[];

  if (accounts.length === 0) {
    return null;
  }

  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const network = await provider.getNetwork();

  return {
    provider,
    signer,
    address,
    network,
  };
}

export async function getSigner(): Promise<JsonRpcSigner> {
  const { signer } = await connectWallet();
  return signer;
}

const UNKNOWN_CHAIN = 4902;

/** Conecta a carteira e pede a troca de rede quando ela está em outra. */
export async function connectOnRightNetwork() {
  const connection = await connectWallet();

  if (Number(connection.network.chainId) === chainId) {
    return connection;
  }

  try {
    await window.ethereum!.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
  } catch (error) {
    if ((error as { code?: number }).code !== UNKNOWN_CHAIN) {
      throw new Error(`Troque a rede da carteira para ${networkLabel} e tente de novo.`);
    }

    await window.ethereum!.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: networkLabel,
          rpcUrls: [rpcUrl],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }

  // O provider antigo ficou preso à rede anterior.
  return connectWallet();
}

export function getWalletErrorMessage(error: unknown) {
  const { code, reason } = (error ?? {}) as { code?: string | number; reason?: string | null };

  if (code === "ACTION_REJECTED" || code === 4001) {
    return "Você recusou o pedido na carteira.";
  }

  if (reason) {
    return `O contrato recusou: ${reason}.`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "object" && error !== null) {
    const candidate = error as { shortMessage?: string; message?: string };
    return candidate.shortMessage ?? candidate.message ?? "Unknown wallet error";
  }

  return "Unknown wallet error";
}
