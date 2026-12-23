// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface AggregatorV3Interface {
    function decimals() external view returns (uint8);

    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}

contract AgroStaking is AccessControl, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant PARAMETER_ROLE = keccak256("PARAMETER_ROLE");

    /// @notice Teto do APR base: 5.000% ao ano.
    uint256 public constant MAX_APR_BPS = 500_000;

    uint256 private constant REWARD_DENOMINATOR = 365 days * 10_000;

    struct StakeInfo {
        uint256 amount;
        uint256 unclaimed;
        uint256 indexPaid;
    }

    IERC20 public immutable token;
    AggregatorV3Interface public immutable priceFeed;

    mapping(address => StakeInfo) public stakeInfo;

    /// @notice Soma dos depósitos. Esse valor nunca é usado para pagar recompensa.
    uint256 public totalStaked;

    uint256 public baseAprBps;

    /// @notice APR que está rendendo agora, já com o ajuste do preço.
    uint256 public activeAprBps;

    /// @dev Soma de APR x segundos desde a publicação. Cada período entra com a taxa da época.
    uint256 private _rewardIndex;
    uint64 private _lastIndexUpdate;

    uint256 public minStake;
    uint256 public staleThreshold;
    int256 public floorPrice;
    int256 public ceilingPrice;

    event Staked(address indexed user, uint256 amount);
    event Claimed(address indexed user, uint256 reward);
    event Unstaked(address indexed user, uint256 amount);
    event AprUpdated(uint256 oldAprBps, uint256 newAprBps);
    event ActiveAprUpdated(uint256 oldAprBps, uint256 newAprBps);
    event OracleParamsUpdated(
        uint256 oldStaleThreshold,
        uint256 newStaleThreshold,
        int256 oldFloorPrice,
        int256 newFloorPrice,
        int256 oldCeilingPrice,
        int256 newCeilingPrice
    );

    constructor(
        address admin,
        address token_,
        address priceFeed_,
        uint256 baseAprBps_,
        uint256 minStake_,
        uint256 staleThreshold_,
        int256 floorPrice_,
        int256 ceilingPrice_
    ) {
        require(admin != address(0), "invalid admin");
        require(token_ != address(0), "invalid token");
        require(priceFeed_ != address(0), "invalid price feed");
        require(baseAprBps_ <= MAX_APR_BPS, "apr too high");
        require(floorPrice_ > 0, "invalid floor price");
        require(ceilingPrice_ >= floorPrice_, "invalid ceiling price");
        require(staleThreshold_ > 0, "invalid stale threshold");

        token = IERC20(token_);
        priceFeed = AggregatorV3Interface(priceFeed_);
        baseAprBps = baseAprBps_;
        activeAprBps = baseAprBps_;
        _lastIndexUpdate = uint64(block.timestamp);
        minStake = minStake_;
        staleThreshold = staleThreshold_;
        floorPrice = floorPrice_;
        ceilingPrice = ceilingPrice_;

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
        _grantRole(PARAMETER_ROLE, admin);
    }

    /// @notice Deposita AGRO. Também atualiza o APR, e por isso exige um preço válido.
    function stake(uint256 amount) external nonReentrant whenNotPaused {
        require(amount >= minStake, "min stake");

        _accrue(msg.sender);
        _setActiveApr(currentAprBps());

        stakeInfo[msg.sender].amount += amount;
        totalStaked += amount;

        token.safeTransferFrom(msg.sender, address(this), amount);

        emit Staked(msg.sender, amount);
    }

    /// @notice Resgata a recompensa. Se a reserva não cobrir tudo, paga o que há e guarda o resto.
    function claim() external nonReentrant whenNotPaused {
        _accrue(msg.sender);

        StakeInfo storage userStake = stakeInfo[msg.sender];
        uint256 owed = userStake.unclaimed;
        require(owed > 0, "no rewards");

        uint256 reserve = rewardReserve();
        require(reserve > 0, "empty reward reserve");

        uint256 reward = owed < reserve ? owed : reserve;
        userStake.unclaimed = owed - reward;

        token.safeTransfer(msg.sender, reward);

        emit Claimed(msg.sender, reward);
    }

    /// @notice Devolve o depósito. Não depende do preço e funciona com o contrato pausado.
    function unstake(uint256 amount) external nonReentrant {
        require(amount > 0, "invalid amount");

        _accrue(msg.sender);

        StakeInfo storage userStake = stakeInfo[msg.sender];
        require(userStake.amount >= amount, "insufficient stake");

        userStake.amount -= amount;
        totalStaked -= amount;

        token.safeTransfer(msg.sender, amount);

        emit Unstaked(msg.sender, amount);
    }

    /// @notice Aplica o preço atual ao APR, daqui para a frente. Qualquer carteira pode chamar.
    function syncApr() external {
        _updateIndex();
        _setActiveApr(currentAprBps());
    }

    function setApr(uint256 newAprBps) external onlyRole(PARAMETER_ROLE) {
        require(newAprBps > 0, "invalid apr");
        require(newAprBps <= MAX_APR_BPS, "apr too high");

        _updateIndex();

        uint256 oldAprBps = baseAprBps;
        baseAprBps = newAprBps;

        emit AprUpdated(oldAprBps, newAprBps);

        _refreshActiveApr();
    }

    function setOracleParams(
        uint256 newStaleThreshold,
        int256 newFloorPrice,
        int256 newCeilingPrice
    ) external onlyRole(PARAMETER_ROLE) {
        require(newStaleThreshold > 0, "invalid stale threshold");
        require(newFloorPrice > 0, "invalid floor price");
        require(newCeilingPrice >= newFloorPrice, "invalid ceiling price");

        _updateIndex();

        uint256 oldStaleThreshold = staleThreshold;
        int256 oldFloorPrice = floorPrice;
        int256 oldCeilingPrice = ceilingPrice;

        staleThreshold = newStaleThreshold;
        floorPrice = newFloorPrice;
        ceilingPrice = newCeilingPrice;

        emit OracleParamsUpdated(
            oldStaleThreshold,
            newStaleThreshold,
            oldFloorPrice,
            newFloorPrice,
            oldCeilingPrice,
            newCeilingPrice
        );

        _refreshActiveApr();
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function earned(address user) external view returns (uint256) {
        StakeInfo storage userStake = stakeInfo[user];
        return userStake.unclaimed + _pendingReward(userStake, _currentIndex());
    }

    /// @notice Saldo que pode pagar recompensas: tudo o que passa do total depositado.
    function rewardReserve() public view returns (uint256) {
        return token.balanceOf(address(this)) - totalStaked;
    }

    /// @notice APR que o preço de agora daria. O que está rendendo é o `activeAprBps`.
    function currentAprBps() public view returns (uint256) {
        (, int256 price,,,) = _latestValidRoundData();
        return _currentAprBps(price);
    }

    function _currentIndex() internal view returns (uint256) {
        return _rewardIndex + activeAprBps * (block.timestamp - _lastIndexUpdate);
    }

    function _updateIndex() internal {
        _rewardIndex = _currentIndex();
        _lastIndexUpdate = uint64(block.timestamp);
    }

    function _accrue(address user) internal {
        _updateIndex();

        StakeInfo storage userStake = stakeInfo[user];
        userStake.unclaimed += _pendingReward(userStake, _rewardIndex);
        userStake.indexPaid = _rewardIndex;
    }

    function _pendingReward(StakeInfo storage userStake, uint256 index) internal view returns (uint256) {
        return (userStake.amount * (index - userStake.indexPaid)) / REWARD_DENOMINATOR;
    }

    function _setActiveApr(uint256 newAprBps) internal {
        uint256 oldAprBps = activeAprBps;

        if (newAprBps != oldAprBps) {
            activeAprBps = newAprBps;
            emit ActiveAprUpdated(oldAprBps, newAprBps);
        }
    }

    /// @dev Sem preço válido, usa o APR base. Assim a DAO consegue mudar a taxa com a Chainlink parada.
    function _refreshActiveApr() internal {
        try this.currentAprBps() returns (uint256 aprBps) {
            _setActiveApr(aprBps);
        } catch {
            _setActiveApr(baseAprBps);
        }
    }

    function _currentAprBps(int256 price) internal view returns (uint256) {
        if (price < floorPrice) {
            return (baseAprBps * 90) / 100;
        }

        if (price > ceilingPrice) {
            return (baseAprBps * 110) / 100;
        }

        return baseAprBps;
    }

    function _latestValidRoundData()
        internal
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        (roundId, answer, startedAt, updatedAt, answeredInRound) = priceFeed.latestRoundData();

        require(answer > 0, "bad oracle");
        require(updatedAt > 0, "incomplete oracle round");
        require(updatedAt <= block.timestamp, "future oracle timestamp");
        require(answeredInRound >= roundId, "stale oracle round");
        require(block.timestamp - updatedAt <= staleThreshold, "stale oracle");
    }
}
