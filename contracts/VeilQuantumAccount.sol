// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// VeilPrime Quantum Mode v3 — ML-DSA-65 smart account (BSC testnet, Hooke/BEP-736).
/// v3 adds Dark Pool / Policy / Receipts / health / epoch actions. Every module
/// contract sees this account as msg.sender, so state is recorded under the
/// Quantum account exactly as a normal wallet's state is under its address.
///
/// Authorization model:
///  - The ONLY authority over this account is an ML-DSA-65 (FIPS 204) key.
///    The account stores keccak256(publicKey) immutably at construction.
///  - Every action requires a pure ML-DSA-65 signature (empty context) over a
///    32-byte digest binding chain id, this account, action, amount,
///    recipient, nonce and deadline. Verification is done by the native
///    Hooke precompile at 0x71 (9,000 gas): input is exactly
///    publicKey(1952) || message(32) || signature(3309), returns 1 or 0.
///  - Open position (executeOpen) additionally binds the collateral amount,
///    the FHE encrypted-cashflow handle and the hash of the FHE input proof
///    into the signed digest, so the gas payer cannot substitute a different
///    cashflow ciphertext or proof. The FHE input proof itself is generated
///    for (contract = CreditEngineV2, user = this Quantum account), so the
///    Quantum account is the FHE actor: CreditEngine debits this account's
///    shielded balance and records the position under this account. Balance
///    and 75% LTV enforcement stay in CreditEngineV2/VaultV2, unchanged.
///  - There is NO ECDSA owner, admin, guardian, upgrade or recovery path.
///    Whoever submits the transaction (any ECDSA EOA / bundler) only pays
///    gas; the submitter cannot authorize, redirect or replay an action.
///  - Replay protection: strictly increasing nonce, consumed before the
///    action runs; deadline bounds signature lifetime.
///
/// Honest limits: the outer transaction envelope is still ECDSA-signed by
/// the gas payer (that key controls nothing here). Hooke is live on BSC
/// testnet (21 Dec 2026); BSC mainnet activation is pending, so this
/// account only works where the 0x71 precompile exists. Lost ML-DSA seed
/// = lost account. Unaudited testnet sample.

interface IVeilUSD {
    function faucet() external;
    function approve(address spender, uint256 value) external returns (bool);
    function transfer(address to, uint256 value) external returns (bool);
}

interface IVeilVault {
    function shield(uint64 amount) external;
    function unshield(uint64 amount) external;
}

interface IVeilCredit {
    function openPosition(uint64 collateral, bytes32 cashflow, bytes calldata proof) external;
    function borrow(uint64 amount) external;
    function repay(uint64 amount) external;
    function pokeHealth(address user) external;
}
interface IVeilPool {
    function submitOrder(bytes32 price, bytes calldata p1, bytes32 qty, bytes calldata p2, bytes32 isBuy, bytes calldata p3) external;
    function closeEpoch() external;
}
interface IVeilPolicy {
    function setPolicy(bytes32 cap, bytes calldata proof, uint64 minHealthBps, address auditor) external;
    function setAllowlist(address target, bool ok) external;
    function revokeAuditor() external;
    function checkSpend(address user, address target, bytes32 amt, bytes calldata proof) external returns (bytes32);
}
interface IVeilReceipt {
    function issue(bytes32 actionHash, bytes32 disclosedHash) external returns (uint256);
}

contract VeilQuantumAccount {
    uint8 internal constant ACT_CLAIM = 0;
    uint8 internal constant ACT_SHIELD = 1;
    uint8 internal constant ACT_UNSHIELD = 2;
    uint8 internal constant ACT_BORROW = 3;
    uint8 internal constant ACT_REPAY = 4;
    uint8 internal constant ACT_SEND_VUSD = 5;
    uint8 internal constant ACT_SEND_TBNB = 6;
    uint8 internal constant ACT_OPEN = 7;
    uint8 internal constant ACT_CLOSE_EPOCH = 8;
    uint8 internal constant ACT_HEALTH = 9;
    uint8 internal constant ACT_POOL_ORDER = 10;
    uint8 internal constant ACT_SET_POLICY = 11;
    uint8 internal constant ACT_ALLOWLIST = 12;
    uint8 internal constant ACT_REVOKE_AUDITOR = 13;
    uint8 internal constant ACT_CHECK_SPEND = 14;
    uint8 internal constant ACT_RECEIPT = 15;

    bytes32 public immutable ownerKeyHash;
    // VeilPrime BSC testnet contracts (chain 97), fixed for this sample.
    IVeilUSD internal constant vusd = IVeilUSD(0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0);
    IVeilVault internal constant vault = IVeilVault(0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f);
    IVeilCredit internal constant credit = IVeilCredit(0xf1e5aAd27116034469F0957A65eA2eDD13549d44);
    IVeilPool internal constant pool = IVeilPool(0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A);
    IVeilPolicy internal constant policy = IVeilPolicy(0x2194eAC7D5585630Af44B3d9d4851926f38846C3);
    IVeilReceipt internal constant receipt = IVeilReceipt(0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0);

    uint256 public nonce;

    error Expired();
    error BadAction();
    error BadSignature();
    error ZeroAmount();
    error ZeroRecipient();
    error TransferFailed();

    constructor(bytes32 ownerKeyHash_) {
        if (ownerKeyHash_ == bytes32(0)) revert ZeroRecipient();
        ownerKeyHash = ownerKeyHash_;
    }

    receive() external payable {}

    function _digest(
        uint8 action,
        uint64 amount,
        address recipient,
        uint256 nonce_,
        uint256 deadline
    ) internal view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "VeilPrimeQuantum",
                block.chainid,
                address(this),
                action,
                amount,
                recipient,
                nonce_,
                deadline
            )
        );
    }

    /// Binds collateral, encrypted-cashflow handle and FHE input proof hash.
    function _digestOpen(
        uint64 collateral,
        bytes32 cashflow,
        bytes32 proofHash,
        uint256 nonce_,
        uint256 deadline
    ) internal view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "VeilPrimeQuantum",
                block.chainid,
                address(this),
                ACT_OPEN,
                collateral,
                address(credit),
                cashflow,
                proofHash,
                nonce_,
                deadline
            )
        );
    }

    function _verifyDigest(
        bytes32 message,
        bytes calldata publicKey,
        bytes calldata signature
    ) internal view returns (bool) {
        if (publicKey.length != 1952 || signature.length != 3309) return false;
        if (keccak256(publicKey) != ownerKeyHash) return false;
        (bool ok, bytes memory result) = address(0x71).staticcall(
            abi.encodePacked(publicKey, message, signature)
        );
        return ok && result.length == 32 && abi.decode(result, (uint256)) == 1;
    }

    function execute(
        uint8 action,
        uint64 amount,
        address recipient,
        uint256 deadline,
        bytes calldata publicKey,
        bytes calldata signature
    ) external {
        if (block.timestamp > deadline) revert Expired();
        if (action > ACT_HEALTH) revert BadAction();
        if (!_verifyDigest(_digest(action, amount, recipient, nonce, deadline), publicKey, signature)) {
            revert BadSignature();
        }
        nonce += 1;

        if (action == ACT_CLAIM) {
            vusd.faucet();
        } else if (action == ACT_SHIELD) {
            if (amount == 0) revert ZeroAmount();
            if (!vusd.approve(address(vault), amount)) revert TransferFailed();
            vault.shield(amount);
        } else if (action == ACT_UNSHIELD) {
            if (amount == 0) revert ZeroAmount();
            vault.unshield(amount);
        } else if (action == ACT_BORROW) {
            if (amount == 0) revert ZeroAmount();
            credit.borrow(amount);
        } else if (action == ACT_REPAY) {
            if (amount == 0) revert ZeroAmount();
            credit.repay(amount);
        } else if (action == ACT_SEND_VUSD) {
            if (recipient == address(0)) revert ZeroRecipient();
            if (!vusd.transfer(recipient, amount)) revert TransferFailed();
        } else if (action == ACT_SEND_TBNB) {
            if (recipient == address(0)) revert ZeroRecipient();
            (bool sent, ) = recipient.call{value: amount}("");
            if (!sent) revert TransferFailed();
        } else if (action == ACT_CLOSE_EPOCH) {
            pool.closeEpoch();
        } else {
            credit.pokeHealth(address(this));
        }

    }

    /// Open a credit position as this Quantum account. The FHE cashflow
    /// input proof must be generated for (CreditEngineV2, this account);
    /// CreditEngineV2 debits this account's shielded balance for the
    /// collateral (reverts "insufficient shielded balance" past it) and
    /// records the position under this account.
    function executeOpen(
        uint64 collateral,
        bytes32 cashflow,
        bytes calldata proof,
        uint256 deadline,
        bytes calldata publicKey,
        bytes calldata signature
    ) external {
        if (block.timestamp > deadline) revert Expired();
        if (collateral == 0) revert ZeroAmount();
        bytes32 message = _digestOpen(collateral, cashflow, keccak256(proof), nonce, deadline);
        if (!_verifyDigest(message, publicKey, signature)) revert BadSignature();
        nonce += 1;

        credit.openPosition(collateral, cashflow, proof);

    }

    function _digestPayload(uint8 action, bytes32 payloadHash, uint256 nonce_, uint256 deadline)
        internal view returns (bytes32)
    {
        return keccak256(abi.encodePacked(
            "VeilPrimeQuantum", block.chainid, address(this), action,
            payloadHash, nonce_, deadline));
    }
    function _authorize(uint8 action, bytes32 payloadHash, uint256 deadline,
        bytes calldata publicKey, bytes calldata signature) internal {
        if (block.timestamp > deadline) revert Expired();
        if (!_verifyDigest(_digestPayload(action, payloadHash, nonce, deadline), publicKey, signature))
            revert BadSignature();
        nonce += 1;
    }

    /// Dark Pool sealed order. FHE proofs generated for (DarkPoolAuction, this account);
    /// signature binds every handle and proof hash.
    function executePoolOrder(bytes32 price, bytes calldata p1, bytes32 qty, bytes calldata p2,
        bytes32 isBuy, bytes calldata p3, uint256 deadline,
        bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_POOL_ORDER, keccak256(abi.encodePacked(
            address(pool), price, keccak256(p1), qty, keccak256(p2), isBuy, keccak256(p3))),
            deadline, publicKey, signature);
        pool.submitOrder(price, p1, qty, p2, isBuy, p3);
    }

    /// Policy save. FHE cap proof generated for (PolicyRegistry, this account).
    function executeSetPolicy(bytes32 cap, bytes calldata proof, uint64 minHealthBps,
        address auditor, uint256 deadline, bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_SET_POLICY, keccak256(abi.encodePacked(
            address(policy), cap, keccak256(proof), minHealthBps, auditor)),
            deadline, publicKey, signature);
        policy.setPolicy(cap, proof, minHealthBps, auditor);
    }
    function executeAllowlist(address target, bool ok, uint256 deadline,
        bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_ALLOWLIST, keccak256(abi.encodePacked(address(policy), target, ok)),
            deadline, publicKey, signature);
        policy.setAllowlist(target, ok);
    }
    function executeRevokeAuditor(uint256 deadline,
        bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_REVOKE_AUDITOR, keccak256(abi.encodePacked(address(policy))),
            deadline, publicKey, signature);
        policy.revokeAuditor();
    }
    /// Pre-flight spend check for this account's policy. FHE amount proof
    /// generated for (PolicyRegistry, this account).
    function executeCheckSpend(address target, bytes32 amt, bytes calldata proof,
        uint256 deadline, bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_CHECK_SPEND, keccak256(abi.encodePacked(
            address(policy), target, amt, keccak256(proof))),
            deadline, publicKey, signature);
        policy.checkSpend(address(this), target, amt, proof);
    }
    function executeReceipt(bytes32 actionHash, bytes32 disclosedHash, uint256 deadline,
        bytes calldata publicKey, bytes calldata signature) external {
        _authorize(ACT_RECEIPT, keccak256(abi.encodePacked(
            address(receipt), actionHash, disclosedHash)),
            deadline, publicKey, signature);
        receipt.issue(actionHash, disclosedHash);
    }
}
