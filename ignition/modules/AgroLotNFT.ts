import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Publica só o contrato de lotes. Os outros três não dependem dele e continuam nos mesmos endereços.
export default buildModule("AgroLotNFTv2", (m) => {
  const nft = m.contract("AgroLotNFT", [m.getAccount(0)]);

  return { nft };
});
