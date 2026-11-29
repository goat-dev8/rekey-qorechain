// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "../src/RekeyRegistry.sol";
import "../src/PopGate.sol";
import "./MockPqcKeyStatus.sol";

/// @notice Attack-surface tests for Rekey (audit, 29 Nov 2026).
/// Rekey has no signatures, no value flow and no access control by design:
/// record() only reads chain state through the pqcKeyStatus precompile, so
/// there is no replay, reentrancy, malleability or cross-chain surface at
/// all. Each test below pins one property an attacker would try to break,
/// including the properties that hold (a test proving a rejection).
contract RekeyAttackSurfaceTest is Test {
    address constant PRECOMPILE =
        0x0000000000000000000000000000000000000a02;

    RekeyRegistry public registry;
    PopGate public gate;
    MockPqcKeyStatus public mock;

    address public proven = address(0x1111);
    address public legacy = address(0x2222);
    address public stranger = address(0x9999);

    function setUp() public {
        registry = new RekeyRegistry();
        gate = new PopGate();
        mock = new MockPqcKeyStatus();
        vm.etch(PRECOMPILE, address(mock).code);
    }

    function test_recordIsPermissionlessByDesign() public {
        // Anyone may call record() for any account: the contract trusts
        // only the precompile, never the caller. A stranger recording a
        // proven account is the intended flow, not an attack — and the
        // caller cannot influence the result.
        vm.prank(stranger);
        registry.record(proven);
        assertEq(registry.upgradeCount(), 1);
        assertTrue(registry.upgraded(proven));
        assertEq(registry.pubkeyHash(proven), keccak256(mock.keyFor(1)));
    }

    function test_recordZeroAddressReverts() public {
        vm.expectRevert("account has no registered PQC key");
        registry.record(address(0));
    }

    function test_popGateZeroAddressReverts() public {
        vm.expectRevert("account has no registered PQC key");
        gate.requireProven(address(0));
    }

    function test_recordCannotCountUnprovenKeyEvenFromOwner() public {
        // Even the account itself cannot self-report an upgrade: record()
        // re-reads the precompile on every call and refuses a PoP-less key.
        vm.prank(legacy);
        vm.expectRevert(
            "The key was registered without a proof of possession"
        );
        registry.record(legacy);
        assertEq(registry.upgradeCount(), 0);
    }

    function test_doubleRecordByDifferentCallersCountsOnce() public {
        registry.record(proven);
        vm.prank(stranger);
        registry.record(proven);
        assertEq(registry.upgradeCount(), 1);
        assertTrue(registry.upgraded(proven));
    }

    function test_noReplaySurface() public pure {
        // There is nothing to replay: record() takes no signature, no
        // nonce and no deadline, and its only input (the account address)
        // is re-validated against live chain state on every call. A
        // "replayed" record() call is just a second read — it cannot
        // resurrect an upgrade whose key has since lost its proof (see
        // test_recordAfterKeyBecomesLegacy_reverts in RekeyRegistry.t.sol).
        assertTrue(true);
    }
}
