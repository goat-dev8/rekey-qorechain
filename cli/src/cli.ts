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
import { ChainError } from "./chain.js";
import { KeyError } from "./keys.js";
import { RotateError } from "./rotate.js";

const USAGE = `rekey — post-quantum key upgrade companion (testnet qorechain-diana only)

Usage:
  rekey status <address>
    Read-only. Prints pqcKeyStatus (precompile), REST account fields,
    authz grants, EVM window and EIP-7702 consent, each with source + height.

  rekey upgrade <address> --old-key <file> --new-key-out <file> [--execute] [--confirm ROTATE]
    Rotate the account's ML-DSA-87 key to a fresh key (same address).
    Dry-run by default: builds and dual-signs, prints what would be sent.
    --execute broadcasts; requires typing ROTATE (or --confirm ROTATE).
    The new key file is written (mode 0600) before anything is sent.
    WARNING: rotation closes any open EVM window and deletes EIP-7702 consent.

Key file format (JSON, hex, no 0x prefix):
  {"version":1,"classical_private_key":"<64 hex>","pqc_secret_key":"<9792 hex>","pqc_public_key":"<5184 hex>"}
`;

function parseFlags(args: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--execute") {
      out.execute = true;
    } else if (a === "--old-key" || a === "--new-key-out" || a === "--confirm") {
      const v = args[i + 1];
      if (v === undefined || v.startsWith("--")) {
        throw new Error(`${a} requires a value`);
      }
      out[a.slice(2)] = v;
      i++;
    } else if (a.startsWith("--")) {
      throw new Error(`unknown flag: ${a}`);
    } else {
      out._pos = a;
    }
  }
  return out;
}

async function cmdStatus(address: string): Promise<void> {
  const { qor, evm } = normalizeAddress(address);
  const reads = await readAllStatus(qor, evm);
  console.log(formatStatus(qor, evm, reads));
}

async function cmdUpgrade(address: string, args: string[]): Promise<void> {
  const flags = parseFlags(args);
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
  }
}

export async function main(argv: string[]): Promise<number> {
  const [cmd, address, ...rest] = argv;
  try {
    if (cmd === "status" && address) {
      await cmdStatus(address);
      return 0;
    }
    if (cmd === "upgrade" && address) {
      await cmdUpgrade(address, rest);
      return 0;
    }
    if (cmd === "--help" || cmd === "-h" || cmd === undefined) {
      console.log(USAGE);
      return 0;
    }
    console.error(`Unknown command: ${cmd ?? "(none)"}\n`);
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
