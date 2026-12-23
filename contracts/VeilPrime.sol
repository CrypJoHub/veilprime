// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {FHE, ebool, euint64, externalEbool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// VeilPrime — shared confidential core + modules for BNB Privacy Hackathon.
/// Heavy engine: CreditEngine (FHE health checks, selective boolean disclosure).
/// DarkPoolAuction is a scoped adapter: sealed order intake + epoch lifecycle only;
/// uniform-clearing FHE matching is roadmap and is NOT claimed here.

contract ConfidentialVault is ZamaBscConfig {
    address public owner;
    mapping(address => bool) public modules;
    mapping(address => euint64) private _bal;
    event Shielded(address indexed user);
    event ModuleSet(address indexed module, bool allowed);
    constructor(){ owner = msg.sender; }
    modifier onlyOwner(){ require(msg.sender==owner,"owner"); _; }
    function setModule(address m,bool ok) external onlyOwner { modules[m]=ok; emit ModuleSet(m,ok); }
    function shield(externalEuint64 amt, bytes calldata proof) external {
        euint64 a = FHE.fromExternal(amt, proof);
        euint64 cur = FHE.isInitialized(_bal[msg.sender]) ? _bal[msg.sender] : FHE.asEuint64(0);
        _bal[msg.sender] = FHE.add(cur, a);
        FHE.allowThis(_bal[msg.sender]); FHE.allow(_bal[msg.sender], msg.sender);
        emit Shielded(msg.sender);
    }
    /// Module-only encrypted credit/debit. Debit is branchless: insufficient funds debit 0.
    function moduleMove(address user, euint64 amt, bool isCredit) external returns (euint64 moved) {
        require(modules[msg.sender],"module");
        euint64 cur = FHE.isInitialized(_bal[user]) ? _bal[user] : FHE.asEuint64(0);
        if (isCredit) { moved = amt; _bal[user] = FHE.add(cur, amt); }
        else { ebool enough = FHE.ge(cur, amt); moved = FHE.select(enough, amt, FHE.asEuint64(0)); _bal[user] = FHE.sub(cur, moved); }
        FHE.allowThis(_bal[user]); FHE.allow(_bal[user], user); FHE.allow(moved, msg.sender);
    }
    function balanceOf(address user) external view returns (euint64) { return _bal[user]; }
}

contract PolicyRegistry is ZamaBscConfig {
    struct Policy { euint64 dailyCap; uint64 minHealthBps; address auditor; bool exists; }
    mapping(address => Policy) private _p;
    mapping(address => mapping(address => bool)) public allowlisted;
    event PolicySet(address indexed user, address auditor);
    event AllowlistSet(address indexed user, address indexed target, bool ok);
    function setPolicy(externalEuint64 cap, bytes calldata proof, uint64 minHealthBps, address auditor) external {
        euint64 c = FHE.fromExternal(cap, proof);
        _p[msg.sender] = Policy(c, minHealthBps, auditor, true);
        FHE.allowThis(c); FHE.allow(c, msg.sender); if (auditor!=address(0)) FHE.allow(c, auditor);
        emit PolicySet(msg.sender, auditor);
    }
    function setAllowlist(address target,bool ok) external { allowlisted[msg.sender][target]=ok; emit AllowlistSet(msg.sender,target,ok); }
    function revokeAuditor() external { _p[msg.sender].auditor = address(0); }
    /// Pre-flight: encrypted cap check AND plaintext allowlist. Only the ebool leaves.
    function checkSpend(address user, address target, externalEuint64 amt, bytes calldata proof) external returns (ebool ok) {
        require(_p[user].exists,"no policy");
        euint64 a = FHE.fromExternal(amt, proof);
        ok = FHE.and(FHE.le(a,_p[user].dailyCap), FHE.asEbool(allowlisted[user][target]));
        FHE.allowThis(ok); FHE.allow(ok, user);
    }
    function policyOf(address user) external view returns (uint64 minHealthBps, address auditor, bool exists) {
        Policy storage p=_p[user]; return (p.minHealthBps,p.auditor,p.exists);
    }
}

contract CreditEngine is ZamaBscConfig {
    ConfidentialVault public vault;
    address public owner;
    uint64 public priceIndex = 100;      // public oracle index (demo keeper-set)
    uint64 public ltvBps = 7500;         // 75% max LTV
    struct Position { euint64 collateral; euint64 cashflow; euint64 debt; ebool liquidatable; bool exists; }
    mapping(address => Position) private _pos;
    event PositionOpened(address indexed user);
    event BorrowChecked(address indexed user);
    event HealthChecked(address indexed user, uint64 priceIndex);
    event PriceSet(uint64 priceIndex);
    constructor(address vault_){ vault=ConfidentialVault(vault_); owner=msg.sender; }
    function setPrice(uint64 p) external { require(msg.sender==owner,"owner"); priceIndex=p; emit PriceSet(p); }

    function openPosition(externalEuint64 collateral, bytes calldata p1,
                          externalEuint64 cashflow, bytes calldata p2) external {
        Position storage s=_pos[msg.sender];
        s.collateral=FHE.fromExternal(collateral,p1);
        s.cashflow=FHE.fromExternal(cashflow,p2);
        s.debt=FHE.asEuint64(0); s.exists=true;
        _allowAll(msg.sender); _health(msg.sender);
        emit PositionOpened(msg.sender);
    }
    /// Homomorphic health: collateral*priceIndex*ltvBps >= debt*100*10000, all ciphertext.
    function _healthy(euint64 collateral, euint64 debt) internal returns (ebool) {
        euint64 lhs = FHE.mul(FHE.mul(collateral, priceIndex), ltvBps);
        euint64 rhs = FHE.mul(debt, uint64(100*10000));
        return FHE.ge(lhs, rhs);
    }
    function _health(address user) internal {
        Position storage s=_pos[user];
        ebool hasDebt = FHE.gt(s.debt, FHE.asEuint64(0));
        s.liquidatable = FHE.and(hasDebt, FHE.not(_healthy(s.collateral, s.debt)));
        // Selective disclosure: ONLY this boolean is publicly decryptable.
        FHE.makePubliclyDecryptable(s.liquidatable);
        FHE.allowThis(s.liquidatable); FHE.allow(s.liquidatable, user);
    }
    function _allowAll(address user) internal {
        Position storage s=_pos[user];
        FHE.allowThis(s.collateral); FHE.allow(s.collateral,user);
        FHE.allowThis(s.cashflow);   FHE.allow(s.cashflow,user);
        FHE.allowThis(s.debt);       FHE.allow(s.debt,user);
    }
    /// Borrow: approved only if post-draw position stays healthy; branchless select.
    function borrow(externalEuint64 amt, bytes calldata proof) external returns (euint64 approved) {
        Position storage s=_pos[msg.sender]; require(s.exists,"no position");
        euint64 a=FHE.fromExternal(amt,proof);
        euint64 newDebt=FHE.add(s.debt,a);
        ebool ok=_healthy(s.collateral,newDebt);
        approved=FHE.select(ok,a,FHE.asEuint64(0));
        s.debt=FHE.select(ok,newDebt,s.debt);
        FHE.allow(approved,msg.sender); FHE.allow(approved,address(vault));
        vault.moduleMove(msg.sender, approved, true);
        _allowAll(msg.sender); _health(msg.sender);
        emit BorrowChecked(msg.sender);
    }
    function repay(externalEuint64 amt, bytes calldata proof) external {
        Position storage s=_pos[msg.sender]; require(s.exists,"no position");
        euint64 a=FHE.fromExternal(amt,proof);
        ebool enough=FHE.ge(s.debt,a);
        euint64 paid=FHE.select(enough,a,s.debt);
        s.debt=FHE.sub(s.debt,paid);
        FHE.allow(paid,address(vault));
        vault.moduleMove(msg.sender, paid, false);
        _allowAll(msg.sender); _health(msg.sender);
    }
    /// Keeper/oracle poke: recompute flag at current price. Numbers stay encrypted.
    function pokeHealth(address user) external { require(_pos[user].exists,"no position"); _health(user); emit HealthChecked(user,priceIndex); }
    function isLiquidatable(address user) external view returns (ebool) { return _pos[user].liquidatable; }
    function positionHandles(address user) external view returns (euint64,euint64,euint64,bool) {
        Position storage s=_pos[user]; return (s.collateral,s.cashflow,s.debt,s.exists);
    }
}

/// SCOPED ADAPTER — sealed order intake + epoch lifecycle. No FHE matching claimed.
contract DarkPoolAuction is ZamaBscConfig {
    struct Order { address trader; euint64 price; euint64 qty; ebool isBuy; uint64 epoch; }
    uint64 public epoch; uint64 public epochEnds; uint64 public constant EPOCH_SECS = 30;
    Order[] public orders;
    event OrderSealed(uint64 indexed epoch, address indexed trader);
    event EpochClosed(uint64 indexed epoch, uint256 orderCount);
    constructor(){ epochEnds=uint64(block.timestamp)+EPOCH_SECS; }
    function submitOrder(externalEuint64 price, bytes calldata p1, externalEuint64 qty, bytes calldata p2,
                         externalEbool isBuy, bytes calldata p3) external {
        require(block.timestamp<epochEnds,"epoch closed");
        Order storage o=orders.push();
        o.trader=msg.sender; o.epoch=epoch;
        o.price=FHE.fromExternal(price,p1); o.qty=FHE.fromExternal(qty,p2); o.isBuy=FHE.fromExternal(isBuy,p3);
        FHE.allowThis(o.price); FHE.allow(o.price,msg.sender);
        FHE.allowThis(o.qty);   FHE.allow(o.qty,msg.sender);
        FHE.allowThis(o.isBuy); FHE.allow(o.isBuy,msg.sender);
        emit OrderSealed(epoch,msg.sender);
    }
    function closeEpoch() external {
        require(block.timestamp>=epochEnds,"epoch open");
        emit EpochClosed(epoch,orders.length);
        epoch++; epochEnds=uint64(block.timestamp)+EPOCH_SECS;
    }
    function orderCount() external view returns (uint256){ return orders.length; }
}

contract PrivacyReceipt {
    struct Receipt { address user; bytes32 actionHash; bytes32 disclosedHash; uint64 ts; }
    Receipt[] public receipts;
    event ReceiptIssued(uint256 indexed id, address indexed user, bytes32 actionHash, bytes32 disclosedHash);
    function issue(bytes32 actionHash, bytes32 disclosedHash) external returns (uint256 id) {
        id=receipts.length;
        receipts.push(Receipt(msg.sender,actionHash,disclosedHash,uint64(block.timestamp)));
        emit ReceiptIssued(id,msg.sender,actionHash,disclosedHash);
    }
    function count() external view returns (uint256){ return receipts.length; }
}
