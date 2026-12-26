import { shortAddress } from "@/lib/lots";
import { networkLabel } from "@/lib/network";

export function WalletPill({ address }: { address: string }) {
  return (
    <div className="mint-wallet-pill">
      <span className={`status-dot status-dot--${address ? "success" : "pending"}`} />
      {address ? `${shortAddress(address)} · ${networkLabel}` : `${networkLabel} · só leitura`}
    </div>
  );
}
