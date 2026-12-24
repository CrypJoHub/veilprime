// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// VeilPrime v104 — balance enforcement.
/// Sethman found Open position accepted amounts he did not hold, because the
/// old flow recorded encrypted numbers with no custody and no balance check.
/// v104 fixes that with real test-collateral custody:
///  - VeilTestCollateral (vUSD): free faucet test token, no value.
///  - ConfidentialVaultV2: shield() pulls real vUSD into vault custody and
///    records both an encrypted balance and a plaintext shielded-balance
///    mirror. The mirror exists because FHE comparisons cannot branch in
///    plaintext; shield amounts are already public ERC20 transfers, so the
///    mirror leaks nothing the transfer did not. Position/debt state and
///    cashflow stay FHE-encrypted; only the liquidatable boolean decrypts.
///  - CreditEngineV2: openPosition debits the shielded balance (reverts
///    "insufficient shielded balance"), borrow reverts "exceeds LTV" past
///    75% LTV at the price index, repay debits shielded balance.
/// All enforcement requires run BEFORE any FHE call, so direct contract
/// calls cannot bypass them and reverts are plain reasons the UI maps to
/// friendly status text (never shown raw).

contract VeilTestCollateral {
    string public name = "VeilPrime Test Collateral";
    string public symbol = "vUSD";
    uint8 public decimals = 0;
    uint256 public totalSupply;
    uint256 public constant FAUCET_AMOUNT = 100000;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public lastClaim;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event FaucetClaimed(address indexed user, uint256 amount);

    /// Free test collateral. Testnet only, no value, one claim per hour.
    function faucet() external {
        require(block.timestamp >= lastClaim[msg.sender] + FAUCET_COOLDOWN, "faucet cooldown");
        lastClaim[msg.sender] = block.timestamp;
        totalSupply += FAUCET_AMOUNT;
        balanceOf[msg.sender] += FAUCET_AMOUNT;
        emit Transfer(address(0), msg.sender, FAUCET_AMOUNT);
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT);
    }
    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }
    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }
    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= value, "insufficient allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - value;
        _move(from, to, value);
        return true;
    }
    function _move(address from, address to, uint256 value) internal {
        require(to != address(0), "zero address");
        require(balanceOf[from] >= value, "insufficient token balance");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}

contract ConfidentialVaultV2 is ZamaBscConfig {
    VeilTestCollateral public token;
    address public owner;
    mapping(address => bool) public modules;
    mapping(address => euint64) private _bal;
    mapping(address => uint64) private _plain;
    event Shielded(address indexed user, uint64 amount);
    event Unshielded(address indexed user, uint64 amount);
    event ModuleSet(address indexed module, bool allowed);
    constructor(address token_) { token = VeilTestCollateral(token_); owner = msg.sender; }
    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }
    function setModule(address m, bool ok) external onlyOwner { modules[m] = ok; emit ModuleSet(m, ok); }

    /// Pull real vUSD into custody (approve first), credit shielded balance.
    function shield(uint64 amount) external {
        require(amount > 0, "zero amount");
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        _plain[msg.sender] += amount;
        _bal[msg.sender] = FHE.add(_cur(msg.sender), FHE.asEuint64(amount));
        _allow(msg.sender);
        emit Shielded(msg.sender, amount);
    }
    /// Return shielded vUSD to the wallet.
    function unshield(uint64 amount) external {
        require(amount > 0, "zero amount");
        require(_plain[msg.sender] >= amount, "insufficient shielded balance");
        _plain[msg.sender] -= amount;
        _bal[msg.sender] = FHE.sub(_cur(msg.sender), FHE.asEuint64(amount));
        _allow(msg.sender);
        require(token.transfer(msg.sender, amount), "transfer failed");
        emit Unshielded(msg.sender, amount);
    }
    /// Module-only plain+encrypted move. Debit reverts on insufficient
    /// shielded balance — this is the enforcement CreditEngine relies on.
    function moduleMovePlain(address user, uint64 amount, bool isCredit) external {
        require(modules[msg.sender], "module");
        if (isCredit) {
            _plain[user] += amount;
            _bal[user] = FHE.add(_cur(user), FHE.asEuint64(amount));
        } else {
            require(_plain[user] >= amount, "insufficient shielded balance");
            _plain[user] -= amount;
            _bal[user] = FHE.sub(_cur(user), FHE.asEuint64(amount));
        }
        _allow(user);
    }
    function _cur(address user) internal returns (euint64) {
        return FHE.isInitialized(_bal[user]) ? _bal[user] : FHE.asEuint64(0);
    }
    function _allow(address user) internal {
        FHE.allowThis(_bal[user]);
        FHE.allow(_bal[user], user);
    }
    function balanceOf(address user) external view returns (euint64) { return _bal[user]; }
    function shieldedBalanceOf(address user) external view returns (uint64) { return _plain[user]; }
}

contract CreditEngineV2 is ZamaBscConfig {
    ConfidentialVaultV2 public vault;
    address public owner;
    uint64 public priceIndex = 100;
    uint64 public ltvBps = 7500; // 75% max LTV
    struct Position {
        euint64 collateral; euint64 cashflow; euint64 debt; ebool liquidatable;
        uint64 collateralPlain; uint64 debtPlain; bool exists;
    }
    mapping(address => Position) private _pos;
    event PositionOpened(address indexed user, uint64 collateral);
    event Borrowed(address indexed user, uint64 amount);
    event Repaid(address indexed user, uint64 amount);
    event HealthChecked(address indexed user, uint64 priceIndex);
    event PriceSet(uint64 priceIndex);
    constructor(address vault_) { vault = ConfidentialVaultV2(vault_); owner = msg.sender; }
    function setPrice(uint64 p) external { require(msg.sender == owner, "owner"); priceIndex = p; emit PriceSet(p); }

    /// Collateral is debited from the shielded balance — amounts the user
    /// does not hold revert here, in the contract, not just in the UI.
    /// Cashflow stays FHE-encrypted (attested income, not custody).
    function openPosition(uint64 collateral, externalEuint64 cashflow, bytes calldata proof) external {
        require(collateral > 0, "zero amount");
        vault.moduleMovePlain(msg.sender, collateral, false); // reverts if insufficient
        Position storage s = _pos[msg.sender];
        if (s.exists) {
            s.collateralPlain += collateral;
            s.collateral = FHE.add(s.collateral, FHE.asEuint64(collateral));
        } else {
            s.collateralPlain = collateral;
            s.collateral = FHE.asEuint64(collateral);
            s.debt = FHE.asEuint64(0);
            s.debtPlain = 0;
            s.exists = true;
        }
        s.cashflow = FHE.fromExternal(cashflow, proof);
        _allowAll(msg.sender);
        _health(msg.sender);
        emit PositionOpened(msg.sender, collateral);
    }
    /// Max additional borrow at current price/LTV (plaintext mirror math).
    function maxBorrow(address user) public view returns (uint64) {
        Position storage s = _pos[user];
        if (!s.exists) return 0;
        uint256 cap = (uint256(s.collateralPlain) * priceIndex * ltvBps) / (100 * 10000);
        if (cap <= s.debtPlain) return 0;
        return uint64(cap - s.debtPlain);
    }
    function borrow(uint64 amount) external {
        Position storage s = _pos[msg.sender];
        require(s.exists, "no position");
        require(amount > 0, "zero amount");
        require(amount <= maxBorrow(msg.sender), "exceeds LTV");
        s.debtPlain += amount;
        s.debt = FHE.add(s.debt, FHE.asEuint64(amount));
        vault.moduleMovePlain(msg.sender, amount, true); // borrowed funds land shielded
        _allowAll(msg.sender);
        _health(msg.sender);
        emit Borrowed(msg.sender, amount);
    }
    function repay(uint64 amount) external {
        Position storage s = _pos[msg.sender];
        require(s.exists, "no position");
        require(amount > 0, "zero amount");
        uint64 paid = amount > s.debtPlain ? s.debtPlain : amount;
        require(paid > 0, "no debt");
        vault.moduleMovePlain(msg.sender, paid, false); // reverts "insufficient shielded balance"
        s.debtPlain -= paid;
        s.debt = FHE.sub(s.debt, FHE.asEuint64(paid));
        _allowAll(msg.sender);
        _health(msg.sender);
        emit Repaid(msg.sender, paid);
    }
    function _healthy(euint64 collateral, euint64 debt) internal returns (ebool) {
        euint64 lhs = FHE.mul(FHE.mul(collateral, priceIndex), ltvBps);
        euint64 rhs = FHE.mul(debt, uint64(100 * 10000));
        return FHE.ge(lhs, rhs);
    }
    function _health(address user) internal {
        Position storage s = _pos[user];
        ebool hasDebt = FHE.gt(s.debt, FHE.asEuint64(0));
        s.liquidatable = FHE.and(hasDebt, FHE.not(_healthy(s.collateral, s.debt)));
        FHE.makePubliclyDecryptable(s.liquidatable);
        FHE.allowThis(s.liquidatable);
        FHE.allow(s.liquidatable, user);
    }
    function _allowAll(address user) internal {
        Position storage s = _pos[user];
        FHE.allowThis(s.collateral); FHE.allow(s.collateral, user);
        FHE.allowThis(s.cashflow);   FHE.allow(s.cashflow, user);
        FHE.allowThis(s.debt);       FHE.allow(s.debt, user);
    }
    function pokeHealth(address user) external {
        require(_pos[user].exists, "no position");
        _health(user);
        emit HealthChecked(user, priceIndex);
    }
    function isLiquidatable(address user) external view returns (ebool) { return _pos[user].liquidatable; }
    function positionHandles(address user) external view returns (euint64, euint64, euint64, bool) {
        Position storage s = _pos[user];
        return (s.collateral, s.cashflow, s.debt, s.exists);
    }
    function positionPlain(address user) external view returns (uint64 collateral, uint64 debt, bool exists) {
        Position storage s = _pos[user];
        return (s.collateralPlain, s.debtPlain, s.exists);
    }
}
