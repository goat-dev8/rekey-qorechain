#!/usr/bin/env node
// Rekey companion CLI entry point.
//
// Usage:
//   rekey status <address>
//   rekey upgrade <address> --old-key <file> --new-key-out <file> [--execute] [--confirm ROTATE]
//
// Testnet only (qorechain-diana). The CLI holds the old key on the user's own
// device; it never prints a secret, never reads a mnemonic from argv, and
// never logs keys. See cli/README.md for the threat model.
import { normalizeAddress, readAllStatus } from "./chain.js";
import { formatStatus } from "./status.js";
import { runUpgrade, UpgradeError } from "./upgrade.js";
import { derivationNote } from "./derivation.js";
import { ChainError } from "./chain.js";
import { KeyError } from "./keys.js";
import { RotateError } from "./rotate.js";
import { USAGE, parseCliArgs, type CliArgs } from "./args.js";

async function cmdStatus(address: string): Promise<void> {
  const { qor, evm } = normalizeAddress(address);
  const reads = await readAllStatus(qor, evm);
  console.log(formatStatus(qor, evm, reads));
}

async function cmdUpgrade(
  address: string,
  flags: Record<string, string | boolean>,
): Promise<void> {
  const oldKey = flags["old-key"];
  const newKeyOut = flags["new-key-out"];
  if (typeof oldKey !== "string" || oldKey.length === 0) {
    throw new Error("upgrade requires --old-key <file>");
  }
  if (typeof newKeyOut !== "string" || newKeyOut.length === 0) {
    throw new Error("upgrade requires --new-key-out <file>");
  }
  const result = await runUpgrade({
    address,
    oldKeyFile: oldKey,
    newKeyFile: newKeyOut,
    execute: flags.execute === true,
    confirm: typeof flags.confirm === "string" ? flags.confirm : undefined,
  });
  console.log(`New key written to ${newKeyOut} (mode 0600).`);
  console.log(`Old key fingerprint: sha256…${result.oldPubkeyFingerprint}`);
  console.log(`New key fingerprint: sha256…${result.newPubkeyFingerprint}`);
  console.log(`Derivation: ${derivationNote(result.derivation)}`);
  console.log(`Fee: ${result.fee}, gas limit: ${result.gas}`);
  if (result.dryRun) {
    console.log(
      "DRY RUN — rotation built and dual-signed, nothing broadcast.",
    );
    console.log(
      "Re-run with --execute (and type ROTATE) to broadcast the rotation.",
    );
  } else {
    console.log(`Rotation broadcast. Tx hash: ${result.txHash}`);
    console.log(`Explorer: ${result.explorerUrl}`);
    console.log(
      "Re-run `rekey status` to confirm possession_proven=true.",
    );
    console.log(
      "Next: open the site, paste the address, and use 'Record it' " +
        "(QoreX signs the record). Signing is verified live (day-1 " +
        "probe A, 29 Nov 2026: 4,627-byte ML-DSA-87 signature, on-chain " +
        "pqcVerify) — see docs/PART_B.md.",
    );
  }
}

export async function main(argv: string[]): Promise<number> {
  let parsed: CliArgs;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    console.error(
      `rekey: ${err instanceof Error ? err.message : "bad arguments"}`,
    );
    console.error(USAGE);
    return 2;
  }
  const { command, address, flags } = parsed;
  try {
    // No command + --address means status.
    if ((command === "status" || command === undefined) && address) {
      await cmdStatus(address);
      return 0;
    }
    if (command === "upgrade" && address) {
      await cmdUpgrade(address, flags);
      return 0;
    }
    if (command === "--help" || command === "-h" || command === undefined) {
      console.log(USAGE);
      return 0;
    }
    console.error(`Unknown command: ${command ?? "(none)"}\n`);
    console.error(USAGE);
    return 2;
  } catch (err) {
    if (
      err instanceof ChainError ||
      err instanceof KeyError ||
      err instanceof RotateError ||
      err instanceof UpgradeError ||
      err instanceof Error
    ) {
      // Error messages are written to name the problem, never a secret value.
      console.error(`rekey: ${err.message}`);
      return 1;
    }
    console.error("rekey: unexpected failure");
    return 1;
  }
}

const code = await main(process.argv.slice(2));
process.exit(code);
