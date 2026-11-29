// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title PqcStatus
/// @notice Shared reader for the QoreChain PQC Key Status precompile.
/// @dev The precompile lives at 0x0000000000000000000000000000000000000a02
///      (lowercase literal — mixed-case literals are rejected) and returns
///      (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)
///      since chain v3.2.4. An inactive precompile answers success with EMPTY
///      data, so the return length is checked before any abi.decode.
library PqcStatus {
    address internal constant PQC_KEY_STATUS =
        0x0000000000000000000000000000000000000a02;

    /// @notice pqcVerify precompile (0x...0a01): verifies an ML-DSA-87
    ///         signature over arbitrary bytes against a public key.
    ///         Distinct from pqcKeyStatus (0x...0a02).
    address internal constant PQC_VERIFY =
        0x0000000000000000000000000000000000000a01;

    /// @notice ML-DSA-87 signature length in bytes.
    uint256 internal constant ML_DSA_87_SIG_LEN = 4627;

    /// @notice ML-DSA-87 algorithm id.
    uint8 internal constant ALGORITHM_ML_DSA_87 = 1;

    /// @notice ML-DSA-87 public key length in bytes.
    uint256 internal constant ML_DSA_87_PUBKEY_LEN = 2592;

    /// @notice Minimum ABI-encoded length of the 4-tuple with an empty pubkey:
    ///         4 head words (128 bytes) + 1 length word (32 bytes).
    uint256 internal constant MIN_RETURN_LEN = 160;

    /// @notice Read the 4-tuple for `account`. Reverts when the precompile is
    ///         not active (empty / truncated return data).
    function read(address account)
        internal
        view
        returns (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        )
    {
        (bool ok, bytes memory ret) = PQC_KEY_STATUS.staticcall(
            abi.encodeWithSignature("pqcKeyStatus(address)", account)
        );
        require(ok && ret.length >= MIN_RETURN_LEN, "precompile not active");
        (registered, algorithmId, pubkey, possessionProven) = abi.decode(
            ret,
            (bool, uint8, bytes, bool)
        );
    }

    /// @notice True only for a registered ML-DSA-87 key with a verified proof
    ///         of possession and a full-length public key.
    function isProven(address account) internal view returns (bool) {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        ) = read(account);
        return
            registered &&
            algorithmId == ALGORITHM_ML_DSA_87 &&
            possessionProven &&
            pubkey.length == ML_DSA_87_PUBKEY_LEN;
    }

    /// @notice Verify an ML-DSA-87 signature with the pqcVerify precompile.
    ///         Returns false (never reverts on a bad signature) when the call
    ///         fails, the return data is short, or the precompile says
    ///         invalid — so callers can use it in a view pre-flight as well
    ///         as in a recording call. An inactive precompile also reads as
    ///         false; on Diana it is active (see the ProbeVerifier proof in
    ///         ~/workspace/qorechain-friend/probes/).
    function verify(
        bytes memory pubkey,
        bytes memory signature,
        bytes memory message
    ) internal view returns (bool) {
        (bool ok, bytes memory ret) = PQC_VERIFY.staticcall(
            abi.encodeWithSignature(
                "pqcVerify(bytes,bytes,bytes)",
                pubkey,
                signature,
                message
            )
        );
        if (!ok || ret.length < 32) return false;
        return abi.decode(ret, (bool));
    }
}
