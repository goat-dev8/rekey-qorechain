// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title MockPqcVerify
/// @notice Test double for the pqcVerify precompile, etched by tests at
///         0x0000000000000000000000000000000000000a01 with vm.etch.
///
///         IMPORTANT: vm.etch copies CODE only, not storage, so the expected
///         triple is NOT set in the constructor. Tests set the three keccak
///         hashes with vm.store on the PRECOMPILE address:
///           slot 0 = keccak256(expected pubkey)
///           slot 1 = keccak256(expected signature)
///           slot 2 = keccak256(expected message)
///         and pqcVerify returns true only for that exact triple.
///
///         This mock stands in for the precompile the way MockPqcKeyStatus
///         stands in for pqcKeyStatus: it does NOT do ML-DSA-87 maths. The
///         real maths is proven on chain by the ProbeVerifier fixture
///         (test/fixtures/signarbitrary-prefix-fixture.json, vendored
///         from the day-1 probe file):
///         pqcVerify over the prefixed bytes = true, over raw bytes = false.
///         What these tests pin is the CONTRACT logic around the call: the
///         record text is rebuilt exactly, the hash must match the current
///         key, a wrong signature / wrong account / wrong hash reverts, and
///         a replay cannot inflate the counter.
contract MockPqcVerify {
    /// @notice Slot 0: keccak256 of the expected public key.
    bytes32 public expectedPkHash;
    /// @notice Slot 1: keccak256 of the expected signature.
    bytes32 public expectedSigHash;
    /// @notice Slot 2: keccak256 of the expected (prefixed) message.
    bytes32 public expectedMsgHash;

    function pqcVerify(
        bytes calldata pubkey,
        bytes calldata signature,
        bytes calldata message
    ) external view returns (bool) {
        return
            keccak256(pubkey) == expectedPkHash &&
            keccak256(signature) == expectedSigHash &&
            keccak256(message) == expectedMsgHash;
    }
}
