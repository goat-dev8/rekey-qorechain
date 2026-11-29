// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import {stdJson} from "forge-std/StdJson.sol";
import "../src/RekeyRegistry.sol";
import "./MockPqcKeyStatus.sol";
import "./MockPqcVerify.sol";

/// @notice Signed-record (Pattern A) tests for RekeyRegistry.
///         The pqcVerify precompile is mocked (MockPqcVerify): it returns
///         true only for the exact (pubkey, signature, prefixed-message)
///         triple the test sets, so these tests pin the CONTRACT logic —
///         the record text is rebuilt exactly, the hash must be the current
///         key's, a wrong signature/account/hash reverts, and a replay
///         cannot inflate the counter. The ML-DSA-87 maths itself is proven
///         on chain by the ProbeVerifier fixture (see
///         test_realFixtureShapePinsLengths below); the mock does not do it.
contract RekeyRegistrySignedTest is Test {
    address constant STATUS_PRECOMPILE =
        0x0000000000000000000000000000000000000a02;
    address constant VERIFY_PRECOMPILE =
        0x0000000000000000000000000000000000000a01;

    RekeyRegistry public registry;
    MockPqcKeyStatus public statusMock;
    MockPqcVerify public verifyMock;

    address public proven = address(0x1111);
    address public legacy = address(0x2222);
    address public second = address(0x6666);

    function setUp() public {
        registry = new RekeyRegistry();
        statusMock = new MockPqcKeyStatus();
        verifyMock = new MockPqcVerify();
        vm.etch(STATUS_PRECOMPILE, address(statusMock).code);
        vm.etch(VERIFY_PRECOMPILE, address(verifyMock).code);
    }

    /// @dev 4627-byte signature, real length, mock-matched content.
    function _sig() internal pure returns (bytes memory) {
        bytes memory sig = new bytes(4627);
        sig[0] = 0xab;
        sig[4626] = 0xcd;
        return sig;
    }

    /// @dev Tell the verify mock to accept exactly (current key, sig,
    ///      prefixed record bytes) for `account`.
    function _expectValidSig(address account) internal {
        bytes memory pk = statusMock.keyFor(_marker(account));
        bytes32 h = keccak256(pk);
        bytes memory sig = _sig();
        bytes memory message = registry.prefixedRecordData(account, h);
        vm.store(VERIFY_PRECOMPILE, bytes32(uint256(0)), keccak256(pk));
        vm.store(VERIFY_PRECOMPILE, bytes32(uint256(1)), keccak256(sig));
        vm.store(VERIFY_PRECOMPILE, bytes32(uint256(2)), keccak256(message));
    }

    function _marker(address account) internal pure returns (uint8) {
        if (account == address(0x1111)) return 1;
        if (account == address(0x6666)) return 6;
        return 0;
    }

    function _keyHash(address account) internal view returns (bytes32) {
        return keccak256(statusMock.keyFor(_marker(account)));
    }

    // --- the record text itself ---

    function test_recordDataIsExact() public view {
        bytes memory data = registry.recordData(
            proven,
            _keyHash(proven)
        );
        string memory expected = string.concat(
            "rekey:record|0x0000000000000000000000000000000000001111|0x",
            _hexLower(keccak256(statusMock.keyFor(1)))
        );
        assertEq(string(data), expected);
    }

    function test_prefixedRecordDataHasQorexPrefix() public view {
        bytes memory prefixed = registry.prefixedRecordData(
            proven,
            _keyHash(proven)
        );
        bytes memory data = registry.recordData(proven, _keyHash(proven));
        bytes memory expected = abi.encodePacked(
            "qorechain-msg-v1|qorechain-diana|",
            data
        );
        assertEq(keccak256(prefixed), keccak256(expected));
    }

    // --- happy path ---

    function test_recordWithSignature_countsOnceAndEmitsBoth() public {
        _expectValidSig(proven);
        bytes32 h = _keyHash(proven);
        bytes memory sig = _sig();

        // recordWithSignature emits Upgraded (from _store) first, then
        // RecordSigned — expect them in that order.
        vm.expectEmit(true, true, false, true, address(registry));
        emit RekeyRegistry.Upgraded(proven, h, block.timestamp);
        vm.expectEmit(true, true, true, true, address(registry));
        emit RekeyRegistry.RecordSigned(
            proven,
            h,
            keccak256(registry.recordData(proven, h)),
            block.timestamp
        );
        registry.recordWithSignature(proven, h, sig);

        assertTrue(registry.upgraded(proven));
        assertEq(registry.upgradeCount(), 1);
        assertEq(registry.pubkeyHash(proven), h);
    }

    function test_verifyRecordView_trueBeforeAndAfterRecord() public {
        _expectValidSig(proven);
        assertTrue(
            registry.verifyRecord(proven, _keyHash(proven), _sig())
        );
        registry.recordWithSignature(proven, _keyHash(proven), _sig());
        assertTrue(
            registry.verifyRecord(proven, _keyHash(proven), _sig())
        );
    }

    function test_replayOfSameSignature_countsOnce() public {
        _expectValidSig(proven);
        registry.recordWithSignature(proven, _keyHash(proven), _sig());
        registry.recordWithSignature(proven, _keyHash(proven), _sig());
        assertEq(registry.upgradeCount(), 1);
    }

    function test_signedRecordThenUnsignedRecord_countsOnce() public {
        _expectValidSig(proven);
        registry.recordWithSignature(proven, _keyHash(proven), _sig());
        registry.record(proven);
        assertEq(registry.upgradeCount(), 1);
    }

    // --- rejections ---

    function test_wrongSignature_reverts() public {
        _expectValidSig(proven);
        bytes memory bad = _sig();
        bad[100] = 0x01; // same length, different content
        bytes32 h = _keyHash(proven); // hoisted: _keyHash calls the mock,
        // and any call after expectRevert would consume the expectation
        vm.expectRevert("new key did not sign the record");
        registry.recordWithSignature(proven, h, bad);
        assertEq(registry.upgradeCount(), 0);
    }

    function test_signatureForAnotherAccount_reverts() public {
        // The mock only accepts the triple for `proven`; the same bytes
        // presented for `second` rebuild a different record text.
        _expectValidSig(proven);
        bytes32 h = _keyHash(second); // hoisted: see above
        vm.expectRevert("new key did not sign the record");
        registry.recordWithSignature(second, h, _sig());
        assertEq(registry.upgradeCount(), 0);
    }

    function test_wrongKeyHash_reverts() public {
        _expectValidSig(proven);
        bytes32 wrongHash = keccak256(statusMock.keyFor(6)); // hoisted
        vm.expectRevert("record hash is not the current proven key");
        registry.recordWithSignature(proven, wrongHash, _sig());
        assertEq(registry.upgradeCount(), 0);
    }

    function test_staleHashAfterRotation_reverts() public {
        // Record with the epoch-1 key, rotate (epoch 2 = fresh key), then
        // replay the old signature + old hash: the hash no longer matches
        // the current key.
        _expectValidSig(proven);
        registry.recordWithSignature(proven, _keyHash(proven), _sig());
        vm.store(STATUS_PRECOMPILE, bytes32(uint256(0)), bytes32(uint256(2)));
        bytes32 h = _keyHash(proven); // hoisted: see above
        vm.expectRevert("record hash is not the current proven key");
        registry.recordWithSignature(proven, h, _sig());
        assertEq(registry.upgradeCount(), 1);
    }

    function test_legacyKey_signedRecord_reverts() public {
        vm.expectRevert(
            "The key was registered without a proof of possession"
        );
        registry.recordWithSignature(legacy, bytes32(0), _sig());
        assertEq(registry.upgradeCount(), 0);
    }

    function test_shortSignature_reverts() public {
        bytes32 h = _keyHash(proven); // hoisted: _keyHash calls the mock,
        // and any call after expectRevert would consume the expectation
        vm.expectRevert("unexpected signature length");
        registry.recordWithSignature(proven, h, new bytes(4626));
    }

    function test_verifyRecordView_falseOnWrongSignature() public {
        _expectValidSig(proven);
        bytes memory bad = _sig();
        bad[100] = 0x01;
        assertFalse(
            registry.verifyRecord(proven, _keyHash(proven), bad)
        );
    }

    function test_verifyRecordView_falseOnLegacy() public view {
        assertFalse(
            registry.verifyRecord(legacy, bytes32(0), _sig())
        );
    }

    // --- real fixture shape (contract-side proof, not a live QoreX sig) ---

    function test_realFixtureShapePinsLengths() public view {
        // The day-1 contract-side proof fixture (public parts only):
        // a real ML-DSA-87 public key + a real signArbitrary signature
        // whose pqcVerify over the prefixed bytes is true on chain
        // (ProbeVerifier, tx 0xb94b23…; see probes/README.md). This pins
        // the shapes the signed path depends on: 2592-byte key, 4627-byte
        // signature, and the exact prefix the contract rebuilds.
        //
        // Vendored copy: test/fixtures/signarbitrary-prefix-fixture.json
        // (byte-identical to the day-1 probe file). It used to be read
        // from outside the repo (../../probes/…), which exists on the
        // dev VM but not in a fresh clone — CI failed on it (45/46).
        // The fixture holds public parts only: no secret, no key file.
        string memory json = vm.readFile(
            "test/fixtures/signarbitrary-prefix-fixture.json"
        );
        string memory pkHex = stdJson.readString(json, ".pk");
        string memory sigHex = stdJson.readString(json, ".sig");
        string memory data = stdJson.readString(json, ".data");
        string memory prefixed = stdJson.readString(json, ".prefixed");
        bytes memory pk = vm.parseBytes(string.concat("0x", pkHex));
        bytes memory sig = vm.parseBytes(string.concat("0x", sigHex));
        assertEq(pk.length, 2592);
        assertEq(sig.length, 4627);
        assertEq(
            prefixed,
            string.concat("qorechain-msg-v1|qorechain-diana|", data)
        );
    }

    // --- helpers ---

    function _hexLower(bytes32 v) internal pure returns (string memory) {
        bytes16 hexAlphabet = "0123456789abcdef";
        bytes memory out = new bytes(64);
        for (uint256 i = 0; i < 32; i++) {
            out[i * 2] = hexAlphabet[uint8(v[i]) >> 4];
            out[i * 2 + 1] = hexAlphabet[uint8(v[i]) & 0x0f];
        }
        return string(out);
    }
}
