"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, Wallet } from "lucide-react";
import { ethers } from "ethers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WalletPill } from "@/components/wallet-pill";
import { formatAprPercent } from "@/lib/apr";
import { getContracts, getMissingAddressKeys } from "@/lib/contracts";
import { getPublicProvider, waitForPublicBlock } from "@/lib/network";
import { useHasWallet } from "@/lib/use-has-wallet";
import { connectOnRightNetwork, getConnectedAddress, getWalletErrorMessage } from "@/lib/web3";

type Protocol = {
  totalStaked: bigint;
  rewardReserve: bigint;
  minStake: bigint;
  aprBps: number;
};

type Position = {
  address: string;
  balance: bigint;
  staked: bigint;
  earned: bigint;
};

type Mode = "stake" | "unstake";
type Action = "connect" | Mode | "claim";

const ZERO = BigInt(0);
const REFRESH_INTERVAL_MS = 15_000;
const emptyPosition: Position = { address: "", balance: ZERO, staked: ZERO, earned: ZERO };

const modeLabels: Record<Mode, string> = { stake: "Depositar", unstake: "Sacar" };

export default function StakingPage() {
  const hasWallet = useHasWallet();
  const [protocol, setProtocol] = useState<Protocol | null>(null);
  const [position, setPosition] = useState(emptyPosition);
  const [mode, setMode] = useState<Mode>("stake");
  const [amountText, setAmountText] = useState("100");
  const [busy, setBusy] = useState<Action | null>(null);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const isConnected = Boolean(position.address);
  const amount = parseAmount(amountText);
  const available = mode === "stake" ? position.balance : position.staked;
  const isBelowMinimum = mode === "stake" && protocol !== null && amount < protocol.minStake;
  const isAboveAvailable = isConnected && amount > available;
  const canSubmit = isConnected && busy === null && amount > ZERO && !isBelowMinimum && !isAboveAvailable;
  const canClaim = position.earned > ZERO && protocol !== null && protocol.rewardReserve > ZERO;

  const nextStaked = mode === "stake" ? position.staked + amount : position.staked - amount;
  const yearlyReward = protocol ? (toNumber(nextStaked) * protocol.aprBps) / 10_000 : 0;

  async function load(address: string) {
    const missing = getMissingAddressKeys();

    if (missing.length > 0) {
      throw new Error(`Faltam endereços de contrato: ${missing.join(", ")}.`);
    }

    const { token, staking } = getContracts(getPublicProvider());
    const [totalStaked, rewardReserve, minStake, aprBps] = await Promise.all([
      staking.totalStaked(),
      staking.rewardReserve(),
      staking.minStake(),
      staking.activeAprBps(),
    ]);

    setProtocol({ totalStaked, rewardReserve, minStake, aprBps: Number(aprBps) });

    if (address) {
      const [balance, stakeInfo, earned] = await Promise.all([
        token.balanceOf(address),
        staking.stakeInfo(address),
        staking.earned(address),
      ]);

      setPosition({ address, balance, staked: stakeInfo.amount, earned });
    }
  }

  async function run(action: Action, task: () => Promise<void>) {
    setError("");
    setSuccess("");
    setBusy(action);

    try {
      await task();
    } catch (taskError) {
      setError(getWalletErrorMessage(taskError));
    } finally {
      setBusy(null);
    }
  }

  const handleConnect = () =>
    run("connect", async () => {
      const { address } = await connectOnRightNetwork();
      await load(address);
    });

  const handleStake = () =>
    run("stake", async () => {
      const { signer, address } = await connectOnRightNetwork();
      const { token, staking } = getContracts(signer);
      const spender = await staking.getAddress();

      if ((await token.allowance(address, spender)) < amount) {
        await (await token.approve(spender, amount)).wait();
      }

      const receipt = await (await staking.stake(amount)).wait();
      await waitForPublicBlock(receipt.blockNumber);
      await load(address);
      setSuccess("Depósito confirmado. A recompensa já começou a render.");
    });

  const handleUnstake = () =>
    run("unstake", async () => {
      const { signer, address } = await connectOnRightNetwork();
      const receipt = await (await getContracts(signer).staking.unstake(amount)).wait();
      await waitForPublicBlock(receipt.blockNumber);
      await load(address);
      setSuccess("Saque confirmado. O AGRO voltou para a sua carteira.");
    });

  const handleClaim = () =>
    run("claim", async () => {
      const { signer, address } = await connectOnRightNetwork();
      const receipt = await (await getContracts(signer).staking.claim()).wait();
      await waitForPublicBlock(receipt.blockNumber);
      await load(address);
      setSuccess("Recompensa resgatada.");
    });

  useEffect(() => {
    getConnectedAddress()
      .then(load)
      .catch((loadError) => setError(getWalletErrorMessage(loadError)));
  }, []);

  // A recompensa cresce a cada bloco. Uma leitura que falha é refeita na próxima volta.
  useEffect(() => {
    if (!position.address || busy !== null) {
      return;
    }

    const timer = setInterval(() => void load(position.address).catch(() => undefined), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [position.address, busy]);

  return (
    <div className="staking-layout">
      <section className="staking-header">
        <div>
          <h1 className="mint-title">Staking de AGRO</h1>
          <p className="mint-subtitle">Deposite AGRO, acompanhe a recompensa e saque quando quiser.</p>
        </div>
        <WalletPill address={position.address} />
      </section>

      <section className="staking-metrics">
        <MetricCard label="Taxa atual" value={protocol ? formatAprPercent(protocol.aprBps) : "..."} caption="ao ano" highlight />
        <MetricCard label="Total em staking" value={protocol ? formatAmount(protocol.totalStaked) : "..."} caption="AGRO de todas as carteiras" />
        <MetricCard label="Reserva" value={protocol ? formatAmount(protocol.rewardReserve) : "..."} caption="AGRO para pagar recompensas" />
        <MetricCard label="Seu saldo" value={isConnected ? formatAmount(position.balance) : "–"} caption={isConnected ? "AGRO na carteira" : "conecte a carteira para ver"} />
      </section>

      {error ? <div className="notice notice--error" role="alert">{error}</div> : null}
      {success ? <div className="notice notice--success" role="status">{success}</div> : null}

      <div className="staking-grid">
        <div className="staking-main">
          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Depositar ou sacar</CardTitle>
              <CardDescription>O saque não tem prazo de espera, e funciona até com o contrato pausado.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="chip-group">
                {(Object.keys(modeLabels) as Mode[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`select-chip${mode === value ? " select-chip--active" : ""}`}
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                  >
                    {modeLabels[value]}
                  </button>
                ))}
              </div>

              <div className="field-stack">
                <div className="field-inline-header">
                  <Label htmlFor="stake-amount">Quantidade</Label>
                  <button
                    type="button"
                    className="hint-pill hint-pill--button"
                    disabled={!isConnected}
                    onClick={() => setAmountText(ethers.formatUnits(available, 18))}
                  >
                    Usar tudo
                  </button>
                </div>
                <div className="stake-input-row">
                  <Input
                    id="stake-amount"
                    inputMode="decimal"
                    value={amountText}
                    onChange={(event) => setAmountText(event.target.value)}
                    placeholder="100"
                  />
                  <span className="stake-input-row__suffix">AGRO</span>
                </div>
                {isConnected ? (
                  <p className="field-hint">
                    {mode === "stake" ? "Na carteira" : "Em staking"}: {formatAmount(available)} AGRO.
                  </p>
                ) : null}
                {isBelowMinimum ? <p className="field-hint">O depósito mínimo é de {formatAmount(protocol.minStake)} AGRO.</p> : null}
                {isAboveAvailable ? <p className="field-hint">A quantidade passa do que você tem.</p> : null}
              </div>

              {!isAboveAvailable ? (
                <div className="stake-estimate-box">
                  <EstimateRow label={mode === "stake" ? "Em staking depois do depósito" : "Em staking depois do saque"} value={isConnected || mode === "stake" ? `${formatAmount(nextStaked)} AGRO` : "–"} />
                  <EstimateRow label="Rendimento em um ano, na taxa atual" value={isConnected || mode === "stake" ? `${formatNumber(yearlyReward)} AGRO` : "–"} />
                </div>
              ) : null}

              <div className="staking-actions">
                {isConnected ? (
                  <Button onClick={mode === "stake" ? handleStake : handleUnstake} size="lg" disabled={!canSubmit}>
                    {busy === mode ? <Loader2 size={16} className="animate-spin" /> : null}
                    {mode === "stake" ? "Depositar AGRO" : "Sacar AGRO"}
                  </Button>
                ) : (
                  <Button onClick={handleConnect} size="lg" disabled={busy !== null || !hasWallet}>
                    {busy === "connect" ? <Loader2 size={16} className="animate-spin" /> : <Wallet size={16} />}
                    {hasWallet ? "Conectar carteira" : "Precisa da MetaMask"}
                  </Button>
                )}
              </div>

              <p className="field-hint">
                {mode === "stake"
                  ? "No primeiro depósito a carteira pede duas confirmações: uma libera o AGRO, a outra deposita."
                  : "A recompensa que já rendeu continua guardada depois do saque."}
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="staking-side">
          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Sua recompensa</CardTitle>
              <CardDescription>
                {isConnected ? `Você tem ${formatAmount(position.staked)} AGRO em staking.` : "Conecte a carteira para ver a sua posição."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="reward-highlight">
                <div>
                  <strong className="reward-highlight__value">{isConnected ? formatAmount(position.earned) : "–"}</strong>
                  <span className="reward-highlight__unit">AGRO</span>
                </div>
                <p className="card__description">{canClaim ? "pronto para resgatar" : "nada para resgatar ainda"}</p>
              </div>

              <div className="dual-cta-grid">
                <Button onClick={handleClaim} variant="outline" size="lg" disabled={busy !== null || !canClaim}>
                  {busy === "claim" ? <Loader2 size={16} className="animate-spin" /> : null}
                  Resgatar
                </Button>
                <Link href="/governanca" className="dual-cta-link">
                  Ir para governança
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Como funciona</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="how-it-works-list">
                <HowStep index="1" text="Você deposita AGRO no contrato, e ele começa a render na taxa atual." />
                <HowStep index="2" text="A taxa muda por votação, e varia até 10% conforme o preço do ETH." />
                <HowStep index="3" text="A recompensa sai de uma reserva separada. O depósito de ninguém é usado para pagar outra pessoa." />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, caption, highlight = false }: { label: string; value: string; caption: string; highlight?: boolean }) {
  return (
    <article className={`metric-card${highlight ? " metric-card--highlight" : ""}`}>
      <span className="metric-card__label">{label}</span>
      <strong className="metric-card__value">{value}</strong>
      <p className="metric-card__caption">{caption}</p>
    </article>
  );
}

function EstimateRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="estimate-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function HowStep({ index, text }: { index: string; text: string }) {
  return (
    <div className="how-step">
      <span className="how-step__index">{index}</span>
      <p>{text}</p>
    </div>
  );
}

/** Aceita vírgula ou ponto nos decimais. Texto inválido vale zero, e o botão fica travado. */
function parseAmount(value: string) {
  const normalized = value.trim().replace(",", ".");
  return /^\d+(\.\d{1,18})?$/.test(normalized) ? ethers.parseUnits(normalized, 18) : ZERO;
}

function toNumber(value: bigint) {
  return Number(ethers.formatUnits(value, 18));
}

function formatAmount(value: bigint) {
  return formatNumber(toNumber(value));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: value >= 1000 ? 0 : value >= 10 ? 2 : 4,
  }).format(value);
}
