// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { AgroStaking } from "../../contracts/AgroStaking.sol";
import { AgroToken } from "../../contracts/AgroToken.sol";
import { MockV3Aggregator } from "../../contracts/mocks/MockV3Aggregator.sol";

/// @dev Ações que o Foundry sorteia. Cada uma só recebe valores que o contrato deve aceitar,
/// então qualquer revert inesperado já é uma falha (fail_on_revert).
contract StakingHandler is Test {
    AgroToken public immutable token;
    AgroStaking public immutable staking;
    MockV3Aggregator public immutable priceFeed;
    address[] public actors;

    constructor(AgroToken token_, AgroStaking staking_, MockV3Aggregator priceFeed_, address[] memory actors_) {
        token = token_;
        staking = staking_;
        priceFeed = priceFeed_;
        actors = actors_;
    }

    function stake(uint256 seed, uint256 amount) external {
        address actor = _actor(seed);
        uint256 balance = token.balanceOf(actor);
        if (staking.paused() || _priceIsStale() || balance < staking.minStake()) return;

        amount = bound(amount, staking.minStake(), balance);
        vm.startPrank(actor);
        token.approve(address(staking), amount);
        staking.stake(amount);
        vm.stopPrank();
    }

    /// @dev Sem checar pausa nem preço: sacar tem que funcionar sempre.
    function unstake(uint256 seed, uint256 amount) external {
        address actor = _actor(seed);
        (uint256 staked,,) = staking.stakeInfo(actor);
        if (staked == 0) return;

        vm.prank(actor);
        staking.unstake(bound(amount, 1, staked));
    }

    function claim(uint256 seed) external {
        address actor = _actor(seed);
        uint256 owed = staking.earned(actor);
        uint256 reserve = staking.rewardReserve();
        if (staking.paused() || owed == 0 || reserve == 0) return;

        uint256 balance = token.balanceOf(actor);
        vm.prank(actor);
        staking.claim();

        uint256 paid = token.balanceOf(actor) - balance;
        assertEq(paid, owed < reserve ? owed : reserve, "resgate pagou valor errado");
        assertEq(staking.earned(actor), owed - paid, "o que faltou pagar sumiu");
    }

    function setPrice(uint256 price) external {
        price = bound(price, 1_000e8, 5_000e8);
        priceFeed.setRoundData(1, int256(price), block.timestamp, block.timestamp, 1);
    }

    function syncApr() external {
        if (_priceIsStale()) return;

        uint256[] memory rewards = _earned();
        staking.syncApr();
        _assertSameRewards(rewards);
    }

    function setApr(uint256 aprBps) external {
        uint256[] memory rewards = _earned();
        staking.setApr(bound(aprBps, 1, staking.MAX_APR_BPS()));
        _assertSameRewards(rewards);
    }

    function togglePause() external {
        staking.paused() ? staking.unpause() : staking.pause();
    }

    function passTime(uint256 elapsed) external {
        vm.warp(block.timestamp + bound(elapsed, 1, 30 days));
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _priceIsStale() internal view returns (bool) {
        (,,, uint256 updatedAt,) = priceFeed.latestRoundData();
        return block.timestamp - updatedAt > staking.staleThreshold();
    }

    function _earned() internal view returns (uint256[] memory rewards) {
        rewards = new uint256[](actors.length);
        for (uint256 i; i < actors.length; ++i) {
            rewards[i] = staking.earned(actors[i]);
        }
    }

    function _assertSameRewards(uint256[] memory rewards) internal view {
        for (uint256 i; i < actors.length; ++i) {
            assertEq(staking.earned(actors[i]), rewards[i], "a taxa nova mudou o passado");
        }
    }
}

contract StakingInvariants is Test {
    AgroToken internal token;
    AgroStaking internal staking;
    StakingHandler internal handler;

    function setUp() public {
        vm.warp(1_700_000_000);

        token = new AgroToken(address(this), 100_000e18);
        MockV3Aggregator priceFeed = new MockV3Aggregator(8, 2_500e8);
        staking = new AgroStaking(
            address(this), address(token), address(priceFeed), 300_000, 10e18, 1 days, 2_000e8, 3_000e8
        );
        token.transfer(address(staking), 20_000e18);

        address[] memory actors = new address[](4);
        for (uint256 i; i < actors.length; ++i) {
            actors[i] = makeAddr(string.concat("usuario", vm.toString(i)));
            token.transfer(actors[i], 10_000e18);
        }

        handler = new StakingHandler(token, staking, priceFeed, actors);
        staking.grantRole(staking.PARAMETER_ROLE(), address(handler));
        staking.grantRole(staking.PAUSER_ROLE(), address(handler));
        targetContract(address(handler));
    }

    function invariant_depositosSempreCobertos() public view {
        assertGe(token.balanceOf(address(staking)), staking.totalStaked());
    }

    function invariant_totalIgualSomaDosDepositos() public view {
        uint256 sum;
        for (uint256 i; i < handler.actorCount(); ++i) {
            (uint256 staked,,) = staking.stakeInfo(handler.actors(i));
            sum += staked;
        }
        assertEq(staking.totalStaked(), sum);
    }

    function invariant_todosConseguemSacar() public {
        uint256 snapshot = vm.snapshotState();

        for (uint256 i; i < handler.actorCount(); ++i) {
            address actor = handler.actors(i);
            (uint256 staked,,) = staking.stakeInfo(actor);
            if (staked == 0) continue;

            uint256 balance = token.balanceOf(actor);
            vm.prank(actor);
            staking.unstake(staked);
            assertEq(token.balanceOf(actor), balance + staked);
        }
        assertEq(staking.totalStaked(), 0);

        vm.revertToState(snapshot);
    }
}
