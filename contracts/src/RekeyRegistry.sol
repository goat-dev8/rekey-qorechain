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

    /// @notice Record `account` as upgraded. Reverts unless the account's
    ///         current key is proven. Re-recording the same account updates
    ///         its stored hash/timestamp but does NOT increment the counter.
    function record(address account) external {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        ) = PqcStatus.read(account);

        require(registered, "account has no registered PQC key");
        require(algorithmId == 1, "not ML-DSA-87");
        require(
            possessionProven,
            "The key was registered without a proof of possession"
        );
        require(pubkey.length == 2592, "unexpected public key length");

        bytes32 h = keccak256(pubkey);
        if (!upgraded[account]) {
            upgraded[account] = true;
            upgradeCount += 1;
        }
        pubkeyHash[account] = h;
        upgradedAt[account] = block.timestamp;

        emit Upgraded(account, h, block.timestamp);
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
}
