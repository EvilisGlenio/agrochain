// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { AgroDAO } from "../../contracts/AgroDAO.sol";
import { AgroToken } from "../../contracts/AgroToken.sol";

/// @dev Alvo das propostas. Conta quantas vezes cada uma foi executada.
contract ExecutionCounter {
    mapping(uint256 => uint256) public executions;

    function record(uint256 id) external {
        executions[id] += 1;
    }
}

contract DaoHandler is Test {
    AgroDAO public immutable dao;
    AgroToken public immutable token;
    ExecutionCounter public immutable counter;
    address[] public actors;

    mapping(uint256 => bool) public seenDefeated;

    constructor(AgroDAO dao_, AgroToken token_, ExecutionCounter counter_, address[] memory actors_) {
        dao = dao_;
        token = token_;
        counter = counter_;
        actors = actors_;
    }

    function propose(uint256 seed) external {
        address actor = _actor(seed);
        if (token.getPastVotes(actor, block.number - 1) < dao.proposalThreshold()) return;

        bytes memory data = abi.encodeCall(ExecutionCounter.record, (dao.proposalCount() + 1));
        vm.prank(actor);
        dao.propose(address(counter), 0, data, "proposta");
    }

    /// @dev Pode ser recusado (voto repetido, votação encerrada). O que importa é o estado que sobra.
    function vote(uint256 seed, uint256 idSeed, bool support) external {
        if (dao.proposalCount() == 0) return;

        uint256 id = _proposal(idSeed); // antes do prank, que só vale para a próxima chamada
        vm.prank(_actor(seed));
        try dao.vote(id, support) { } catch { }
    }

    function execute(uint256 idSeed) external {
        if (dao.proposalCount() == 0) return;

        uint256 id = _proposal(idSeed);
        bool approved = dao.state(id) == AgroDAO.ProposalState.Succeeded;

        try dao.execute(id) {
            assertTrue(approved, "executou proposta nao aprovada");
        } catch {
            assertFalse(approved, "recusou proposta aprovada");
        }
    }

    function transferVotes(uint256 fromSeed, uint256 toSeed, uint256 amount) external {
        address from = _actor(fromSeed);
        amount = bound(amount, 0, token.balanceOf(from));
        vm.prank(from);
        token.transfer(_actor(toSeed), amount);
    }

    function delegate(uint256 fromSeed, uint256 toSeed) external {
        vm.prank(_actor(fromSeed));
        token.delegate(_actor(toSeed));
    }

    function changeQuorum(uint256 quorum) external {
        dao.setVotingParams(100e18, bound(quorum, 1, 50_000e18), 1, 40);
    }

    function passBlocks(uint256 blocks) external {
        vm.roll(block.number + bound(blocks, 1, 60));
        _recordDefeated();
    }

    function passExecutionWindow() external {
        vm.roll(block.number + dao.EXECUTION_WINDOW());
        _recordDefeated();
    }

    function _recordDefeated() internal {
        for (uint256 id = 1; id <= dao.proposalCount(); ++id) {
            if (dao.state(id) == AgroDAO.ProposalState.Defeated) seenDefeated[id] = true;
        }
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    /// @dev Sorteia entre as três mais recentes, para o voto e a execução pegarem propostas ainda no prazo.
    function _proposal(uint256 seed) internal view returns (uint256) {
        uint256 last = dao.proposalCount();
        return bound(seed, last > 3 ? last - 2 : 1, last);
    }
}

contract DaoInvariants is Test {
    AgroDAO internal dao;
    AgroToken internal token;
    ExecutionCounter internal counter;
    DaoHandler internal handler;

    function setUp() public {
        token = new AgroToken(address(this), 100_000e18);
        dao = new AgroDAO(address(this), address(token), 100e18, 1_000e18, 1, 40);
        counter = new ExecutionCounter();
        dao.setAllowedTarget(address(counter), true);

        address[] memory actors = new address[](4);
        for (uint256 i; i < actors.length; ++i) {
            actors[i] = makeAddr(string.concat("eleitor", vm.toString(i)));
            token.transfer(actors[i], 25_000e18);
            vm.prank(actors[i]);
            token.delegate(actors[i]);
        }
        vm.roll(block.number + 1);

        handler = new DaoHandler(dao, token, counter, actors);
        dao.grantRole(dao.PARAMETER_ROLE(), address(handler));
        targetContract(address(handler));
    }

    function invariant_executaNoMaximoUmaVez() public view {
        for (uint256 id = 1; id <= dao.proposalCount(); ++id) {
            assertLe(counter.executions(id), 1);
        }
    }

    function invariant_votosNaoPassamDoTotalDeAgro() public view {
        for (uint256 id = 1; id <= dao.proposalCount(); ++id) {
            (,,,,,,, uint256 forVotes, uint256 againstVotes,,) = dao.proposals(id);
            assertLe(forVotes + againstVotes, token.totalSupply());
        }
    }

    function invariant_derrotadaNaoVoltaAtras() public view {
        for (uint256 id = 1; id <= dao.proposalCount(); ++id) {
            if (handler.seenDefeated(id)) {
                assertEq(uint256(dao.state(id)), uint256(AgroDAO.ProposalState.Defeated));
            }
        }
    }
}
