// O contrato guarda a taxa em pontos-base: 100 bps = 1%.
const BPS_PER_PERCENT = 100;

export function percentToBps(percent: number) {
  return Math.round(percent * BPS_PER_PERCENT);
}

export function formatAprPercent(bps: number) {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(bps / BPS_PER_PERCENT)}%`;
}
