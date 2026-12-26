import { Contract, ContractRunner } from "ethers";
import agroTokenAbi from "@/abi/AgroToken.json";
import agroLotNftAbi from "@/abi/AgroLotNFT.json";
import agroStakingAbi from "@/abi/AgroStaking.json";
import agroDaoAbi from "@/abi/AgroDAO.json";
import { SEPOLIA_CHAIN_ID, chainId } from "@/lib/network";

const noAddresses = { token: "", nft: "", staking: "", dao: "" };

// Contratos da demonstração pública. Na Sepolia, o app funciona sem configurar nada.
const sepoliaAddresses = {
  token: "0xB0241A4ACA4Aa36eaa49A68630e2dAD38a514a04",
  nft: "0x44F48Bc1B924DD43e0c61D4C04472cb8eA5409a6",
  staking: "0x44bcBC06E08BB6f7ec5023cA988875F3CdBE8196",
  dao: "0x921764a5cb266B76790E1484A7024473E778f867",
};

const defaultAddresses = chainId === SEPOLIA_CHAIN_ID ? sepoliaAddresses : noAddresses;

export const contractAddresses = {
  token: process.env.NEXT_PUBLIC_AGRO_TOKEN || defaultAddresses.token,
  nft: process.env.NEXT_PUBLIC_AGRO_NFT || defaultAddresses.nft,
  staking: process.env.NEXT_PUBLIC_AGRO_STAKING || defaultAddresses.staking,
  dao: process.env.NEXT_PUBLIC_AGRO_DAO || defaultAddresses.dao,
};

export const contractAbis = {
  token: agroTokenAbi,
  nft: agroLotNftAbi,
  staking: agroStakingAbi,
  dao: agroDaoAbi,
};

export function getTokenContract(runner: ContractRunner) {
  return new Contract(contractAddresses.token, contractAbis.token, runner);
}

export function getNftContract(runner: ContractRunner) {
  return new Contract(contractAddresses.nft, contractAbis.nft, runner);
}

export function getStakingContract(runner: ContractRunner) {
  return new Contract(contractAddresses.staking, contractAbis.staking, runner);
}

export function getDaoContract(runner: ContractRunner) {
  return new Contract(contractAddresses.dao, contractAbis.dao, runner);
}

/** Com o provider público, só lê. Com o signer da carteira, também envia transações. */
export function getContracts(runner: ContractRunner) {
  return {
    token: getTokenContract(runner),
    nft: getNftContract(runner),
    staking: getStakingContract(runner),
    dao: getDaoContract(runner),
  };
}

export function getMissingAddressKeys() {
  return Object.entries(contractAddresses)
    .filter(([, value]) => !value)
    .map(([key]) => key);
}
