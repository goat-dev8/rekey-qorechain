// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title MockPqcKeyStatus
/// @notice Test double for the PQC Key Status precompile, etched by tests at
///         0x0000000000000000000000000000000000000a02 with vm.etch.
///
///         IMPORTANT: vm.etch copies CODE only, not storage. A stateful mock
///         (mapping of statuses) would read empty storage at the precompile
///         address, so this mock is deliberately DETERMINISTIC: the 4-tuple
///         is a pure function of the queried address, plus one storage word
///         `epoch` (slot 0) that tests flip with
///         `vm.store(PRECOMPILE, bytes32(0), bytes32(epoch))` to simulate a
///         key rotation / status change for the proven account.
///
///         Scenario table (addresses are the test accounts):
///           0x1111 proven    (true, 1, key(1), true)   epoch 1 -> PoP false,
///                                                       epoch 2 -> key(9), PoP true
///           0x2222 legacy    (true, 1, key(2), false)
///           0x3333 unreg     (false, 0, "", false)      (default)
///           0x4444 wrongAlgo (true, 2, key(1), true)
///           0x5555 shortKey  (true, 1, 100 bytes, true)
///           0x5556 len2591   (true, 1, 2591 bytes, true)
///           0x5557 len2593   (true, 1, 2593 bytes, true)
///           0x6666 second    (true, 1, key(6), true)
///           0x7777 zeroKey   (true, 1, 2592 zero bytes, true)
///           0xeeee empty     returns EMPTY data (inactive precompile)
///           0xffff trunc     returns 96 bytes (too short for the 4-tuple)
contract MockPqcKeyStatus {
    /// @notice Slot 0. 0 = baseline, 1 = proven account lost its proof,
    ///         2 = proven account rotated to a fresh key. Set in tests via
    ///         vm.store on the PRECOMPILE address (see header note).
    uint256 public epoch;

    function setEpoch(uint256 e) external {
        epoch = e;
    }

    /// @notice Deterministic 2592-byte test key; first byte is the marker.
    function keyFor(uint8 marker) public pure returns (bytes memory) {
        bytes memory k = new bytes(2592);
        k[0] = bytes1(marker);
        return k;
    }

    function _keyOfLen(uint256 len) internal pure returns (bytes memory) {
        return new bytes(len);
    }

    function pqcKeyStatus(address account)
        external
        view
        returns (bool, uint8, bytes memory, bool)
    {
        if (account == address(0xeeee)) {
            assembly {
                return(0, 0)
            }
        }
        if (account == address(0xffff)) {
            bytes memory r = new bytes(96);
            assembly {
                return(add(r, 32), mload(r))
            }
        }
        if (account == address(0x1111)) {
            if (epoch == 1) return (true, 1, keyFor(1), false);
            if (epoch == 2) return (true, 1, keyFor(9), true);
            return (true, 1, keyFor(1), true);
        }
        if (account == address(0x2222)) return (true, 1, keyFor(2), false);
        if (account == address(0x4444)) return (true, 2, keyFor(1), true);
        if (account == address(0x5555)) {
            return (true, 1, _keyOfLen(100), true);
        }
        if (account == address(0x5556)) {
            return (true, 1, _keyOfLen(2591), true);
        }
        if (account == address(0x5557)) {
            return (true, 1, _keyOfLen(2593), true);
        }
        if (account == address(0x6666)) return (true, 1, keyFor(6), true);
        if (account == address(0x7777)) return (true, 1, keyFor(0), true);
        return (false, 0, "", false);
    }
}
