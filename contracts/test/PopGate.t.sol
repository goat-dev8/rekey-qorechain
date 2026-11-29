// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "../src/PopGate.sol";
import "./MockPqcKeyStatus.sol";

contract PopGateTest is Test {
    address constant PRECOMPILE =
        0x0000000000000000000000000000000000000a02;

    PopGate public gate;
    MockPqcKeyStatus public mock;

    address public proven = address(0x1111);
    address public legacy = address(0x2222);
    address public unregistered = address(0x3333);
    address public wrongAlgo = address(0x4444);
    address public shortKey = address(0x5555);
    address public emptyMode = address(0xeeee);
    address public truncated = address(0xffff);

    function setUp() public {
        gate = new PopGate();
        mock = new MockPqcKeyStatus();
        vm.etch(PRECOMPILE, address(mock).code);
    }

    function test_requireProven_provenPasses() public view {
        gate.requireProven(proven);
    }

    function test_requireProven_legacyRevertsPopReason() public {
        vm.expectRevert(
            "The key was registered without a proof of possession"
        );
        gate.requireProven(legacy);
    }

    function test_requireProven_unregisteredReverts() public {
        vm.expectRevert("account has no registered PQC key");
        gate.requireProven(unregistered);
    }

    function test_requireProven_wrongAlgorithmReverts() public {
        vm.expectRevert("not ML-DSA-87");
        gate.requireProven(wrongAlgo);
    }

    function test_requireProven_shortPubkeyReverts() public {
        vm.expectRevert("unexpected public key length");
        gate.requireProven(shortKey);
    }

    function test_requireProven_inactivePrecompileReverts() public {
        vm.expectRevert("precompile not active");
        gate.requireProven(emptyMode);
    }

    function test_requireProven_truncatedReturnReverts() public {
        vm.expectRevert("precompile not active");
        gate.requireProven(truncated);
    }

    function test_isProven_matrix() public view {
        assertTrue(gate.isProven(proven));
        assertFalse(gate.isProven(legacy));
        assertFalse(gate.isProven(unregistered));
        assertFalse(gate.isProven(wrongAlgo));
        assertFalse(gate.isProven(shortKey));
    }

    function test_isProven_inactivePrecompileReverts() public {
        vm.expectRevert("precompile not active");
        gate.isProven(emptyMode);
    }

    function test_statusOf_returnsTuple() public view {
        (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        ) = gate.statusOf(legacy);
        assertTrue(registered);
        assertEq(algorithmId, 1);
        assertEq(pubkey.length, 2592);
        assertFalse(possessionProven);
    }
}
