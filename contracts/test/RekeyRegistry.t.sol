// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "../src/RekeyRegistry.sol";
import "./MockPqcKeyStatus.sol";

contract RekeyRegistryTest is Test {
    address constant PRECOMPILE =
        0x0000000000000000000000000000000000000a02;

    RekeyRegistry public registry;
    MockPqcKeyStatus public mock;

    address public proven = address(0x1111);
    address public legacy = address(0x2222);
    address public unregistered = address(0x3333);
    address public wrongAlgo = address(0x4444);
    address public shortKey = address(0x5555);
    address public len2591 = address(0x5556);
    address public len2593 = address(0x5557);
    address public second = address(0x6666);
    address public zeroKey = address(0x7777);
    address public emptyMode = address(0xeeee);
    address public truncated = address(0xffff);

    function setUp() public {
        registry = new RekeyRegistry();
        mock = new MockPqcKeyStatus();
        vm.etch(PRECOMPILE, address(mock).code);
    }

    /// @dev The etched mock reads `epoch` from the PRECOMPILE's storage.
    function _setEpoch(uint256 e) internal {
        vm.store(PRECOMPILE, bytes32(uint256(0)), bytes32(e));
    }

    // --- happy path ---

    function test_recordProven_countsOnceAndStores() public {
        bytes memory k = mock.keyFor(1);
        vm.expectEmit(true, true, false, true, address(registry));
        emit RekeyRegistry.Upgraded(proven, keccak256(k), block.timestamp);
        registry.record(proven);

        assertTrue(registry.upgraded(proven));
        assertEq(registry.upgradeCount(), 1);
        assertEq(registry.pubkeyHash(proven), keccak256(k));
        assertEq(registry.upgradedAt(proven), block.timestamp);
    }

    function test_recordTwoAccounts_countsTwo() public {
        registry.record(proven);
        registry.record(second);
        assertEq(registry.upgradeCount(), 2);
        assertTrue(registry.upgraded(second));
    }

    function test_recordUpdatesHashAndTimestampOnRekey() public {
        registry.record(proven);
        assertEq(registry.pubkeyHash(proven), keccak256(mock.keyFor(1)));

        // Same account rotates to a fresh key (epoch 2) and is recorded again.
        _setEpoch(2);
        vm.warp(1001);
        registry.record(proven);

        assertEq(registry.upgradeCount(), 1);
        assertEq(registry.pubkeyHash(proven), keccak256(mock.keyFor(9)));
        assertEq(registry.upgradedAt(proven), 1001);
    }

    function test_statusOfReturnsTuple() public view {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        ) = registry.statusOf(proven);
        assertTrue(registered);
        assertEq(algorithmId, 1);
        assertEq(pubkey.length, 2592);
        assertTrue(possessionProven);
    }

    // --- rejections ---

    function test_recordLegacy_revertsPopReason() public {
        vm.expectRevert(
            "The key was registered without a proof of possession"
        );
        registry.record(legacy);
        assertEq(registry.upgradeCount(), 0);
        assertFalse(registry.upgraded(legacy));
    }

    function test_recordUnregistered_reverts() public {
        vm.expectRevert("account has no registered PQC key");
        registry.record(unregistered);
        assertEq(registry.upgradeCount(), 0);
    }

    function test_recordWrongAlgorithm_reverts() public {
        vm.expectRevert("not ML-DSA-87");
        registry.record(wrongAlgo);
        assertEq(registry.upgradeCount(), 0);
    }

    function test_recordShortPubkey_reverts() public {
        vm.expectRevert("unexpected public key length");
        registry.record(shortKey);
        assertEq(registry.upgradeCount(), 0);
    }

    function test_recordDegenerateLength2591_reverts() public {
        vm.expectRevert("unexpected public key length");
        registry.record(len2591);
    }

    function test_recordDegenerateLength2593_reverts() public {
        vm.expectRevert("unexpected public key length");
        registry.record(len2593);
    }

    function test_doubleRecord_countsOnce() public {
        registry.record(proven);
        registry.record(proven);
        assertEq(registry.upgradeCount(), 1);
        assertTrue(registry.upgraded(proven));
    }

    function test_recordAfterKeyBecomesLegacy_reverts() public {
        registry.record(proven);
        // Key rotated away to an unproven one: record must refuse again.
        _setEpoch(1);
        vm.expectRevert(
            "The key was registered without a proof of possession"
        );
        registry.record(proven);
        // Earlier upgrade stays recorded; counter unchanged.
        assertTrue(registry.upgraded(proven));
        assertEq(registry.upgradeCount(), 1);
    }

    // --- precompile failure modes ---

    function test_recordInactivePrecompile_reverts() public {
        vm.expectRevert("precompile not active");
        registry.record(emptyMode);
    }

    function test_recordTruncatedReturn_reverts() public {
        // 96 bytes: enough for the old 3-value head, too short for 4-tuple.
        vm.expectRevert("precompile not active");
        registry.record(truncated);
    }

    // --- documented trust boundary ---

    function test_zeroFilled2592ByteKey_passesLengthCheck() public {
        // The contract checks length, not key content: a degenerate key can
        // never reach it on chain because registration/rotation refuse
        // degenerate keys (pqc code 230). The chain is the content filter.
        registry.record(zeroKey);
        assertEq(registry.upgradeCount(), 1);
    }
}
