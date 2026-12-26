"use client";

import { useState } from "react";
import { Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getNftContract } from "@/lib/contracts";
import { LotDetails, canRecord, recordableStages, stageLabels, textFits } from "@/lib/lots";
import { waitForPublicBlock } from "@/lib/network";
import { useHasWallet } from "@/lib/use-has-wallet";
import { connectOnRightNetwork, getWalletErrorMessage } from "@/lib/web3";

const SALE_STAGE = 3;

export function LotEventForm({ lot, onRecorded }: { lot: LotDetails; onRecorded: () => Promise<void> }) {
  const hasWallet = useHasWallet();
  const [isAllowed, setIsAllowed] = useState<boolean | null>(null);
  const [stage, setStage] = useState<number>(recordableStages[0]);
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const textsFit = textFits(location) && textFits(note);

  async function run(action: () => Promise<void>) {
    setError("");
    setIsBusy(true);

    try {
      await action();
    } catch (actionError) {
      setError(getWalletErrorMessage(actionError));
    } finally {
      setIsBusy(false);
    }
  }

  const handleConnect = () =>
    run(async () => {
      const { address } = await connectOnRightNetwork();
      setIsAllowed(await canRecord(address, lot));
    });

  const handleRecord = () =>
    run(async () => {
      const { signer } = await connectOnRightNetwork();
      const tx = await getNftContract(signer).addEvent(lot.id, stage, location.trim(), note.trim());
      const receipt = await tx.wait();
      await waitForPublicBlock(receipt.blockNumber);
      setLocation("");
      setNote("");
      await onRecorded();
    });

  return (
    <Card className="staking-panel">
      <CardHeader>
        <CardTitle>Registrar etapa</CardTitle>
        <CardDescription>Só o dono do lote e carteiras autorizadas, como transportadoras e armazéns.</CardDescription>
      </CardHeader>
      <CardContent>
        {isAllowed ? (
          <>
            <div className="chip-group">
              {recordableStages.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`select-chip${stage === value ? " select-chip--active" : ""}`}
                  aria-pressed={stage === value}
                  onClick={() => setStage(value)}
                >
                  {stageLabels[value]}
                </button>
              ))}
            </div>
            <div className="field-stack">
              <Label htmlFor="event-location">Local</Label>
              <Input id="event-location" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Ex.: Natal, RN" />
            </div>
            <div className="field-stack">
              <Label htmlFor="event-note">Observação (opcional)</Label>
              <Input id="event-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: caminhão refrigerado" />
            </div>
            {!textsFit ? <p className="field-hint">Texto longo demais. O limite é de 160 letras, e as com acento contam em dobro.</p> : null}
            {stage === SALE_STAGE ? <p className="field-hint">A venda encerra o histórico. Depois dela, o lote não aceita novas etapas.</p> : null}
            <Button onClick={handleRecord} disabled={isBusy || !location.trim() || !textsFit}>
              {isBusy ? <Loader2 size={16} className="animate-spin" /> : null}
              {isBusy ? "Registrando..." : "Registrar etapa"}
            </Button>
          </>
        ) : (
          <>
            {isAllowed === false ? <p className="field-hint">Esta carteira não pode registrar etapas neste lote.</p> : null}
            <Button onClick={handleConnect} variant="secondary" disabled={isBusy || !hasWallet}>
              {isBusy ? <Loader2 size={16} className="animate-spin" /> : <Wallet size={16} />}
              {hasWallet ? "Conectar carteira" : "Precisa da MetaMask"}
            </Button>
          </>
        )}
        {error ? <div className="notice notice--error" role="alert">{error}</div> : null}
      </CardContent>
    </Card>
  );
}
