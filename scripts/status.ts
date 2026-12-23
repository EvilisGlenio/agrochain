import { ethers } from "ethers";
import { addresses, formatToken, getContract, provider, runMain, wallet } from "./common";

async function main() {
  const token = getContract("AgroToken", addresses.token);
  const staking = getContract("AgroStaking", addresses.staking);
  const dao = getContract("AgroDAO", addresses.dao);

  const walletAddress = wallet.address;

  const [
    network,
    ethBalance,
    agroBalance,
    votes,
    proposalCount,
    stakeInfo,
  ] = await Promise.all([
    provider.getNetwork(),
    provider.getBalance(walletAddress),
    token.balanceOf(walletAddress),
    token.getVotes(walletAddress),
    dao.proposalCount(),
    staking.stakeInfo(walletAddress),
  ]);

  let currentAprBps: bigint | string = "unavailable";

  try {
    currentAprBps = await staking.currentAprBps();
  } catch {
    // This read depends on the oracle and may revert if the feed is stale.
  }

  const [activeAprBps, rewardReserve, earned] = await Promise.all([
    staking.activeAprBps(),
    staking.rewardReserve(),
    staking.earned(walletAddress),
  ]);

  console.log(`Network: ${network.name} (${network.chainId})`);
  console.log(`Wallet: ${walletAddress}`);
  console.log(`ETH balance: ${ethers.formatEther(ethBalance)}`);
  console.log(`AGRO balance: ${formatToken(agroBalance)}`);
  console.log(`Delegated votes: ${formatToken(votes)}`);
  console.log(`Active APR (bps): ${activeAprBps}`);
  console.log(`APR at current price (bps): ${currentAprBps}`);
  console.log(`Reward reserve: ${formatToken(rewardReserve)}`);
  console.log(`Proposal count: ${proposalCount}`);
  console.log(`Staked amount: ${formatToken(stakeInfo.amount)}`);
  console.log(`Unclaimed rewards: ${formatToken(stakeInfo.unclaimed)}`);
  console.log(`Earned view: ${formatToken(earned)}`);
}

void runMain(main);
