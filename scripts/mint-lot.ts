import { addresses, getContract, runMain, wallet } from "./common";

async function main() {
  const nft = getContract("AgroLotNFT", addresses.nft);

  const productType = process.env.PRODUCT_TYPE ?? "queijo";

  const oneDayAgo = Math.floor(Date.now() / 1000) - 24 * 60 * 60;

  const tx = await nft.mintLot({
    productType,
    description: process.env.LOT_DESCRIPTION ?? "",
    weightKg: BigInt(process.env.LOT_WEIGHT_KG ?? "100"),
    harvestedAt: oneDayAgo,
    origin: process.env.LOT_ORIGIN ?? "Natal, RN",
    producerCode: process.env.LOT_PRODUCER_CODE ?? "",
    certification: process.env.LOT_CERTIFICATION ?? "",
  });
  const receipt = await tx.wait();

  console.log(`Minter: ${wallet.address}`);
  console.log(`Product type: ${productType}`);
  console.log(`Transaction hash: ${receipt?.hash ?? tx.hash}`);
}

void runMain(main);
