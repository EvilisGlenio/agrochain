"use client";

import { useSyncExternalStore } from "react";
import { hasEthereum } from "@/lib/web3";

function subscribe(onChange: () => void) {
  // Algumas carteiras aparecem na página depois que ela carrega e avisam por este evento.
  window.addEventListener("ethereum#initialized", onChange);
  return () => window.removeEventListener("ethereum#initialized", onChange);
}

// No servidor não existe carteira. O hook refaz a checagem no navegador, e o botão destrava.
export function useHasWallet() {
  return useSyncExternalStore(subscribe, hasEthereum, () => false);
}
