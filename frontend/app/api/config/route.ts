import { contractAddresses } from "@/lib/contracts";
import { chainId, networkLabel } from "@/lib/network";

export async function GET() {
  return Response.json({ network: networkLabel, chainId, addresses: contractAddresses });
}
