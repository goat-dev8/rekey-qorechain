// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./PqcStatus.sol";

/// @title PopGate
/// @notice Demo gate: accepts only accounts whose CURRENT key is a registered
///         ML-DSA-87 key with a verified proof of possession. A legacy account
///         (registered without a proof) is refused with the revert reason
///         "The key was registered without a proof of possession".
/// @dev Testnet only: qorechain-diana, EVM chain id 9800.
contract PopGate {
    /// @notice Reverts unless `account` holds a proven ML-DSA-87 key.
    function requireProven(address account) external view {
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
    }

    /// @notice Non-reverting check: true only for a proven ML-DSA-87 key.
    function isProven(address account) external view returns (bool) {
        return PqcStatus.isProven(account);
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
