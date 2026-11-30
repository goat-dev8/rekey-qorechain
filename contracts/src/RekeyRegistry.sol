// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./PqcStatus.sol";

/// @title RekeyRegistry
/// @notice Records post-quantum key upgrades by reading chain state, never by
///         self-report. An upgrade counts only when the account's CURRENT key
///         is a registered ML-DSA-87 key with a verified proof of possession:
///         registered && algorithmId == 1 && possessionProven &&
///         pubkey.length == 2592. A legacy key (registered without a proof)
///         cannot be recorded; rotating to a fresh key flips possessionProven
///         and only then does record() count it.
///
///         Signed records (Pattern A, QoreX signArbitrary): `recordWithSignature`
///         additionally requires the CURRENT key itself to have signed the
///         record text `rekey:record|<0x address>|<0x keccak256(pubkey)>`,
///         verified on chain with pqcVerify over the QoreX-prefixed bytes
///         `qorechain-msg-v1|qorechain-diana|` + record text. The signed
///         record is self-proving, not self-reported: a relayer can submit
///         it but never forge it.
///
///         SIGNED PATH LIVE (30 Nov 2026): the deployed v2 registry
///         (0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd) carries 6+ signed
///         records verified on chain, including the first live-browser
///         QoreX `signArbitrary` click-through — R3, tx
///         0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27,
///         block 10987410, counter 2 → 3. The day-1 probe-gate note
///         ("present but refused in current builds", probe A NOT RUN) is
///         superseded: QoreX signArbitrary works in current builds. The
///         unsigned `record()` below remains the fallback path for proven
///         keys whose signer is stale.
/// @dev Testnet only: qorechain-diana, EVM chain id 9800.
contract RekeyRegistry {
    /// @notice True once an account has been recorded as upgraded.
    mapping(address => bool) public upgraded;

    /// @notice keccak256 of the proven public key at record time.
    mapping(address => bytes32) public pubkeyHash;

    /// @notice block.timestamp of the latest successful record().
    mapping(address => uint256) public upgradedAt;

    /// @notice Number of distinct accounts recorded as upgraded.
    uint256 public upgradeCount;

    event Upgraded(
        address indexed account,
        bytes32 indexed pubkeyHash,
        uint256 upgradedAt
    );

    /// @notice Emitted only by the signed path, with the hash of the exact
    ///         record text the key signed.
    event RecordSigned(
        address indexed account,
        bytes32 indexed pubkeyHash,
        bytes32 indexed dataHash,
        uint256 recordedAt
    );

    /// @notice The record text a key signs (exact bytes, no prefix).
    ///         `newKeyHash` is keccak256 of the account's CURRENT proven
    ///         public key — the key that must have signed.
    function recordData(address account, bytes32 newKeyHash)
        public
        pure
        returns (bytes memory)
    {
        return
            abi.encodePacked(
                "rekey:record|",
                _toHexAddress(account),
                "|",
                _toHexBytes32(newKeyHash)
            );
    }

    /// @notice The exact bytes pqcVerify checks: the QoreX signArbitrary
    ///         prefix plus the record text. QoreX signs
    ///         `"qorechain-msg-v1|<chainId>|" + data` with the account's
    ///         ML-DSA-87 key; the contract rebuilds those bytes itself.
    function prefixedRecordData(address account, bytes32 newKeyHash)
        public
        pure
        returns (bytes memory)
    {
        return
            abi.encodePacked(
                "qorechain-msg-v1|qorechain-diana|",
                recordData(account, newKeyHash)
            );
    }

    /// @notice Record `account` as upgraded. Reverts unless the account's
    ///         current key is proven. Re-recording the same account updates
    ///         its stored hash/timestamp but does NOT increment the counter.
    ///         Unsigned path: anyone may call it for any account; the
    ///         precompile, not the caller, decides.
    function record(address account) external {
        bytes memory pubkey = _requireProven(account);
        _store(account, pubkey);
    }

    /// @notice Signed record (Pattern A). Reverts unless ALL of these hold:
    ///         (1) the account's current key is proven (same check as
    ///         record()); (2) `newKeyHash` is keccak256 of that current
    ///         public key; (3) `signature` is a 4627-byte ML-DSA-87
    ///         signature by that key over `prefixedRecordData(account,
    ///         newKeyHash)`, verified on chain with pqcVerify.
    ///         A signature for another account, another key hash, or any
    ///         other text fails (2)/(3). Replaying the same valid signature
    ///         only re-records the same account: the counter still counts
    ///         distinct accounts, so a replay cannot inflate it.
    function recordWithSignature(
        address account,
        bytes32 newKeyHash,
        bytes calldata signature
    ) external {
        bytes memory pubkey = _requireProven(account);
        require(
            keccak256(pubkey) == newKeyHash,
            "record hash is not the current proven key"
        );
        require(
            signature.length == PqcStatus.ML_DSA_87_SIG_LEN,
            "unexpected signature length"
        );
        require(
            PqcStatus.verify(
                pubkey,
                signature,
                prefixedRecordData(account, newKeyHash)
            ),
            "new key did not sign the record"
        );
        _store(account, pubkey);
        emit RecordSigned(
            account,
            keccak256(pubkey),
            keccak256(recordData(account, newKeyHash)),
            block.timestamp
        );
    }

    /// @notice Pre-flight view for the relayer / web app: true only if
    ///         `recordWithSignature(account, newKeyHash, signature)` would
    ///         succeed right now. Never reverts on a bad signature; returns
    ///         false instead (an inactive precompile also reads as false).
    function verifyRecord(
        address account,
        bytes32 newKeyHash,
        bytes calldata signature
    ) external view returns (bool) {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        ) = PqcStatus.read(account);
        if (
            !registered ||
            algorithmId != 1 ||
            !possessionProven ||
            pubkey.length != 2592
        ) return false;
        if (keccak256(pubkey) != newKeyHash) return false;
        if (signature.length != PqcStatus.ML_DSA_87_SIG_LEN) return false;
        return
            PqcStatus.verify(
                pubkey,
                signature,
                prefixedRecordData(account, newKeyHash)
            );
    }

    /// @notice Read the raw 4-tuple for `account` (view helper for frontends).
    function statusOf(address account)
        external
        view
        returns (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        )
    {
        return PqcStatus.read(account);
    }

    /// @notice Shared proven-key gate. Returns the current public key.
    function _requireProven(address account)
        internal
        view
        returns (bytes memory pubkey)
    {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory key,
            bool possessionProven
        ) = PqcStatus.read(account);

        require(registered, "account has no registered PQC key");
        require(algorithmId == 1, "not ML-DSA-87");
        require(
            possessionProven,
            "The key was registered without a proof of possession"
        );
        require(key.length == 2592, "unexpected public key length");
        return key;
    }

    /// @notice Shared store step: first record increments the distinct
    ///         counter; a re-record updates hash/timestamp only.
    function _store(address account, bytes memory pubkey) internal {
        bytes32 h = keccak256(pubkey);
        if (!upgraded[account]) {
            upgraded[account] = true;
            upgradeCount += 1;
        }
        pubkeyHash[account] = h;
        upgradedAt[account] = block.timestamp;

        emit Upgraded(account, h, block.timestamp);
    }

    bytes16 private constant _HEX = "0123456789abcdef";

    /// @notice Lowercase `0x`-prefixed hex of an address (40 chars).
    function _toHexAddress(address account)
        internal
        pure
        returns (bytes memory)
    {
        return _toHex(abi.encodePacked(account));
    }

    /// @notice Lowercase `0x`-prefixed hex of a bytes32 (64 chars).
    function _toHexBytes32(bytes32 value)
        internal
        pure
        returns (bytes memory)
    {
        return _toHex(abi.encodePacked(value));
    }

    function _toHex(bytes memory raw)
        internal
        pure
        returns (bytes memory)
    {
        bytes memory out = new bytes(2 + raw.length * 2);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < raw.length; i++) {
            out[2 + i * 2] = _HEX[uint8(raw[i]) >> 4];
            out[2 + i * 2 + 1] = _HEX[uint8(raw[i]) & 0x0f];
        }
        return out;
    }
}
