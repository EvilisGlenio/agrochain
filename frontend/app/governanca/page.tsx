"use client";

import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { Loader2, Vote, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WalletPill } from "@/components/wallet-pill";
import { formatAprPercent, percentToBps } from "@/lib/apr";
import { contractAddresses, getContracts, getMissingAddressKeys } from "@/lib/contracts";
import { shortAddress } from "@/lib/lots";
import { LOCAL_CHAIN_ID, chainId, getPublicProvider, networkLabel, waitForPublicBlock } from "@/lib/network";
import { useHasWallet } from "@/lib/use-has-wallet";
import { connectOnRightNetwork, getConnectedAddress, getWalletErrorMessage } from "@/lib/web3";

type ProposalState = "unknown" | "pending" | "active" | "defeated" | "succeeded" | "executed" | "expired";

type Dao = {
  proposalCount: number;
  currentBlock: number;
  quorumVotes: number;
  proposalThreshold: number;
  aprBps: number;
};

type Voter = {
  address: string;
  balance: number;
  votingPower: number;
  delegate: string;
};

type Proposal = {
  id: number;
  title: string;
  state: ProposalState;
  snapshotBlock: number;
  deadlineBlock: number;
  forVotes: number;
  againstVotes: number;
  quorumVotes: number;
  hasVoted: boolean;
  /** Peso do voto da carteira nesta proposta, contado no bloco em que a votação abriu. */
  voteWeight: number;
};

// A ordem é a mesma do enum ProposalState do contrato.
const proposalStates: ProposalState[] = ["unknown", "pending", "active", "defeated", "succeeded", "executed", "expired"];

const stateLabels: Record<ProposalState, string> = {
  unknown: "Desconhecida",
  pending: "Pendente",
  active: "Em votação",
  defeated: "Derrotada",
  succeeded: "Aprovada",
  executed: "Executada",
  expired: "Expirada",
};

// O contrato de staking recusa taxas acima disso.
const MAX_APR_BPS = 500_000;

const stakingInterface = new ethers.Interface(["function setApr(uint256 newAprBps)"]);
const emptyVoter: Voter = { address: "", balance: 0, votingPower: 0, delegate: ethers.ZeroAddress };

export default function GovernancePage() {
  const hasWallet = useHasWallet();
  const [dao, setDao] = useState<Dao | null>(null);
  const [voter, setVoter] = useState(emptyVoter);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [aprPercentInput, setAprPercentInput] = useState("15");
  const [busy, setBusy] = useState("");
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const isConnected = Boolean(voter.address);
  const aprBps = percentToBps(Number(aprPercentInput.replace(",", ".")) || 0);
  const isAprValid = aprBps > 0 && aprBps <= MAX_APR_BPS;
  const hasVotesToPropose = dao !== null && voter.votingPower >= dao.proposalThreshold;
  const hasOwnDelegation = voter.delegate === voter.address;

  async function load(address: string) {
    const missing = getMissingAddressKeys();

    if (missing.length > 0) {
      throw new Error(`Faltam endereços de contrato: ${missing.join(", ")}.`);
    }

    const provider = getPublicProvider();
    const contracts = getContracts(provider);
    const [proposalCount, quorumVotes, proposalThreshold, currentBlock, currentAprBps] = await Promise.all([
      contracts.dao.proposalCount(),
      contracts.dao.quorumVotes(),
      contracts.dao.proposalThreshold(),
      provider.getBlockNumber(),
      contracts.staking.activeAprBps(),
    ]);

    setDao({
      proposalCount: Number(proposalCount),
      currentBlock,
      quorumVotes: toNumber(quorumVotes),
      proposalThreshold: toNumber(proposalThreshold),
      aprBps: Number(currentAprBps),
    });

    if (address) {
      const [balance, votingPower, delegate] = await Promise.all([
        contracts.token.balanceOf(address),
        contracts.token.getVotes(address),
        contracts.token.delegates(address),
      ]);

      setVoter({ address, balance: toNumber(balance), votingPower: toNumber(votingPower), delegate });
    }

    const ids = Array.from({ length: Number(proposalCount) }, (_, index) => Number(proposalCount) - index);
    setProposals(await Promise.all(ids.map((id) => loadProposal(id, address))));
  }

  async function run(action: string, successMessage: string, task: () => Promise<void>) {
    setError("");
    setSuccess("");
    setBusy(action);

    try {
      await task();
      setSuccess(successMessage);
    } catch (taskError) {
      setError(getWalletErrorMessage(taskError));
    } finally {
      setBusy("");
    }
  }

  function send(
    action: string,
    successMessage: string,
    transact: (contracts: ReturnType<typeof getContracts>, address: string) => Promise<ethers.ContractTransactionResponse>
  ) {
    return run(action, successMessage, async () => {
      const { signer, address } = await connectOnRightNetwork();
      const receipt = await (await transact(getContracts(signer), address)).wait();
      await waitForPublicBlock(receipt!.blockNumber);
      await load(address);
    });
  }

  const handleConnect = () =>
    run("connect", "", async () => {
      const { address } = await connectOnRightNetwork();
      await load(address);
    });

  const handleDelegate = () =>
    send("delegate", "Votos ativados. Eles valem para as próximas propostas.", ({ token }, address) => token.delegate(address));

  const handlePropose = () =>
    send("propose", "Proposta criada.", (contracts) =>
      contracts.dao.propose(
        contractAddresses.staking,
        0,
        stakingInterface.encodeFunctionData("setApr", [aprBps]),
        proposalTitle(aprBps)
      )
    );

  const handleVote = (id: number, support: boolean) =>
    send(`${support ? "for" : "against"}-${id}`, "Voto registrado.", (contracts) => contracts.dao.vote(id, support));

  const handleExecute = (id: number) =>
    send(`execute-${id}`, "Proposta executada. A nova taxa já está valendo.", (contracts) => contracts.dao.execute(id));

  const handleMineBlocks = (blocks: number) =>
    run(`mine-${blocks}`, "", async () => {
      await getPublicProvider().send("hardhat_mine", [ethers.toQuantity(blocks)]);
      await load(voter.address);
    });

  useEffect(() => {
    getConnectedAddress()
      .then(load)
      .catch((loadError) => setError(getWalletErrorMessage(loadError)));
  }, []);

  const spinner = (action: string) => (busy === action ? <Loader2 size={16} className="animate-spin" /> : null);

  const connectButton = (
    <Button onClick={handleConnect} size="lg" disabled={busy !== "" || !hasWallet}>
      {spinner("connect") ?? <Wallet size={16} />}
      {hasWallet ? "Conectar carteira" : "Precisa da MetaMask"}
    </Button>
  );

  return (
    <div className="governance-layout">
      <section className="staking-header">
        <div>
          <h1 className="mint-title">Governança</h1>
          <p className="mint-subtitle">Quem tem AGRO decide a taxa do staking por votação. O contrato aplica o resultado.</p>
        </div>
        <WalletPill address={voter.address} />
      </section>

      <section className="staking-metrics governance-metrics">
        <MetricCard label="Taxa em vigor" value={dao ? formatAprPercent(dao.aprBps) : "..."} caption="do staking, ao ano" highlight />
        <MetricCard label="Propostas" value={dao ? String(dao.proposalCount) : "..."} caption="criadas até hoje" />
        <MetricCard label="Quórum" value={dao ? formatCompact(dao.quorumVotes) : "..."} caption="AGRO a favor para aprovar" />
        <MetricCard label="Bloco atual" value={dao ? formatInteger(dao.currentBlock) : "..."} caption={networkLabel} />
      </section>

      {error ? <div className="notice notice--error" role="alert">{error}</div> : null}
      {success ? <div className="notice notice--success" role="status">{success}</div> : null}

      <div className="staking-grid governance-grid">
        <div className="proposal-list">
          {dao === null || proposals.length < dao.proposalCount ? (
            error ? null : <p className="card__description">Lendo as propostas...</p>
          ) : proposals.length === 0 ? (
            <Card className="staking-panel">
              <CardContent>
                <p className="card__description">Nenhuma proposta ainda. Quem tem votos suficientes pode criar a primeira.</p>
              </CardContent>
            </Card>
          ) : (
            proposals.map((item) => {
              const totalVotes = item.forVotes + item.againstVotes;
              const forPercent = totalVotes > 0 ? (item.forVotes / totalVotes) * 100 : 0;
              const againstPercent = totalVotes > 0 ? 100 - forPercent : 0;
              const canVote = busy === "" && !item.hasVoted && item.voteWeight > 0;

              return (
                <article key={item.id} className="proposal-card">
                  <div className="proposal-card__top">
                    <span className={`proposal-state-badge proposal-state-badge--${item.state}`}>{stateLabels[item.state]}</span>
                    <span className="card__description">Proposta #{item.id}</span>
                  </div>
                  <h2 className="proposal-card__title">{item.title}</h2>
                  <p className="card__description">{getStateHint(item)}</p>

                  <div className="proposal-vote-summary">
                    <span className="proposal-vote-summary__for">A favor · {formatToken(item.forVotes)}{totalVotes > 0 ? ` · ${Math.round(forPercent)}%` : ""}</span>
                    <span className="proposal-vote-summary__against">Contra · {formatToken(item.againstVotes)}{totalVotes > 0 ? ` · ${Math.round(againstPercent)}%` : ""}</span>
                  </div>

                  <div className="proposal-vote-bar">
                    <span className="proposal-vote-bar__for" style={{ width: `${forPercent}%` }} />
                    <span className="proposal-vote-bar__against" style={{ width: `${againstPercent}%` }} />
                  </div>

                  <div className="proposal-meta-grid">
                    <MetaMini label="Início da votação" value={`bloco ${formatInteger(item.snapshotBlock)}`} />
                    <MetaMini label="Fim da votação" value={`bloco ${formatInteger(item.deadlineBlock)}`} />
                    <MetaMini label="Quórum" value={`${formatToken(item.quorumVotes)} · ${item.forVotes >= item.quorumVotes ? "atingido" : "pendente"}`} />
                  </div>

                  {isConnected && item.state === "active" ? (
                    <>
                      <div className="proposal-inline-callout">{getVoteHint(item)}</div>
                      <div className="proposal-actions-row">
                        <Button onClick={() => handleVote(item.id, true)} variant="outline" disabled={!canVote}>
                          {spinner(`for-${item.id}`)}
                          Votar a favor
                        </Button>
                        <Button onClick={() => handleVote(item.id, false)} variant="outline" disabled={!canVote}>
                          {spinner(`against-${item.id}`)}
                          Votar contra
                        </Button>
                      </div>
                    </>
                  ) : null}

                  {isConnected && item.state === "succeeded" ? (
                    <div className="proposal-actions-row">
                      <Button onClick={() => handleExecute(item.id)} disabled={busy !== ""}>
                        {spinner(`execute-${item.id}`)}
                        Executar
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>

        <div className="staking-side">
          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Seus votos</CardTitle>
              <CardDescription>Cada AGRO na carteira vale um voto, depois de ativado. O que está em staking não conta.</CardDescription>
            </CardHeader>
            <CardContent>
              {isConnected ? (
                <>
                  <div className="reward-highlight">
                    <div>
                      <strong className="reward-highlight__value">{formatCompact(voter.votingPower)}</strong>
                      <span className="reward-highlight__unit">votos</span>
                    </div>
                    <p className="card__description">{formatToken(voter.balance)} na carteira</p>
                  </div>
                  {hasOwnDelegation ? (
                    <p className="field-hint">Seus votos estão ativos e acompanham o saldo da carteira.</p>
                  ) : (
                    <>
                      <p className="field-hint">
                        {voter.delegate === ethers.ZeroAddress
                          ? "Seus votos ainda não estão ativos. Ative uma vez e eles passam a acompanhar o saldo."
                          : `Seus votos estão delegados para ${shortAddress(voter.delegate)}.`}
                      </p>
                      <Button onClick={handleDelegate} size="lg" disabled={busy !== "" || voter.balance === 0}>
                        {spinner("delegate")}
                        {voter.delegate === ethers.ZeroAddress ? "Ativar meus votos" : "Trazer meus votos de volta"}
                      </Button>
                      {voter.balance === 0 ? <p className="field-hint">Esta carteira não tem AGRO.</p> : null}
                    </>
                  )}
                </>
              ) : (
                connectButton
              )}
            </CardContent>
          </Card>

          {isConnected ? (
            <Card className="staking-panel">
              <CardHeader>
                <CardTitle>Nova proposta</CardTitle>
                <CardDescription>Escolha a nova taxa anual do staking.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="field-stack">
                  <Label htmlFor="new-apr-percent">Taxa proposta (%)</Label>
                  <Input
                    id="new-apr-percent"
                    inputMode="decimal"
                    value={aprPercentInput}
                    onChange={(event) => setAprPercentInput(event.target.value)}
                    placeholder="15"
                  />
                  {!isAprValid ? <p className="field-hint">Use um valor acima de 0 e até {formatAprPercent(MAX_APR_BPS)}.</p> : null}
                </div>
                <Button onClick={handlePropose} size="lg" disabled={busy !== "" || !hasVotesToPropose || !isAprValid}>
                  {spinner("propose") ?? <Vote size={16} />}
                  Criar proposta
                </Button>
                {dao && !hasVotesToPropose ? <p className="field-hint">Para propor, você precisa de {formatCompact(dao.proposalThreshold)} votos ativos.</p> : null}
              </CardContent>
            </Card>
          ) : null}

          <Card className="staking-panel">
            <CardHeader>
              <CardTitle>Como funciona</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="how-it-works-list">
                <HowStep index="1" text="Alguém com votos suficientes propõe uma nova taxa." />
                <HowStep index="2" text="A votação fica aberta por um número fixo de blocos. O peso é o saldo de quando ela abriu." />
                <HowStep index="3" text="Com quórum e maioria a favor, qualquer carteira pode executar, e a taxa muda no contrato." />
              </div>

              {chainId === LOCAL_CHAIN_ID ? (
                <div className="local-tools-box">
                  <strong>Só na rede local</strong>
                  <div className="local-tools-actions">
                    {[1, 20].map((blocks) => (
                      <Button key={blocks} onClick={() => handleMineBlocks(blocks)} variant="secondary" disabled={busy !== ""}>
                        {spinner(`mine-${blocks}`)}
                        Avançar {blocks} {blocks === 1 ? "bloco" : "blocos"}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

async function loadProposal(id: number, address: string): Promise<Proposal> {
  const { dao, token } = getContracts(getPublicProvider());
  const [raw, stateIndex, hasVoted] = await Promise.all([
    dao.proposals(id),
    dao.state(id),
    address ? dao.hasVoted(id, address) : false,
  ]);
  const state = proposalStates[Number(stateIndex)] ?? "unknown";

  return {
    id,
    title: decodeTitle(id, raw.data),
    state,
    snapshotBlock: Number(raw.snapshotBlock),
    deadlineBlock: Number(raw.deadlineBlock),
    forVotes: toNumber(raw.forVotes),
    againstVotes: toNumber(raw.againstVotes),
    quorumVotes: toNumber(raw.quorumVotes),
    hasVoted,
    voteWeight: address && state === "active" ? toNumber(await token.getPastVotes(address, raw.snapshotBlock)) : 0,
  };
}

function proposalTitle(aprBps: number) {
  return `Mudar a taxa do staking para ${formatAprPercent(aprBps)}`;
}

function decodeTitle(id: number, data: string) {
  try {
    return proposalTitle(Number(stakingInterface.decodeFunctionData("setApr", data)[0]));
  } catch {
    return `Proposta #${id}`;
  }
}

function getStateHint(proposal: Proposal) {
  switch (proposal.state) {
    case "pending":
      return "A votação ainda não começou.";
    case "active":
      return "Votação aberta.";
    case "succeeded":
      return "Aprovada. Falta alguém executar.";
    case "executed":
      return "Aprovada e aplicada no contrato.";
    case "defeated":
      return proposal.forVotes < proposal.quorumVotes ? "Não atingiu o quórum." : "A maioria votou contra.";
    case "expired":
      return "Aprovada, mas o prazo para executar acabou.";
    default:
      return "Estado não reconhecido.";
  }
}

function getVoteHint(proposal: Proposal) {
  if (proposal.hasVoted) {
    return "Seu voto já foi registrado.";
  }

  if (proposal.voteWeight === 0) {
    return "Você não tinha votos ativos quando esta votação abriu.";
  }

  return `Seu voto vale ${formatToken(proposal.voteWeight)} nesta proposta.`;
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

function MetaMini({ label, value }: { label: string; value: string }) {
  return (
    <div className="proposal-meta-box">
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

function formatCompact(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    notation: value >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: value >= 1000 ? 1 : value >= 10 ? 2 : 3,
  }).format(value);
}

function formatToken(value: number) {
  return `${formatCompact(value)} AGRO`;
}

function toNumber(value: bigint) {
  return Number(ethers.formatUnits(value, 18));
}

function formatInteger(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}
