// Rekey companion CLI — argument parsing (pure, no I/O).
//
// Kept in its own module so vitest can import it: cli.ts executes main()
// at import time, which would exit the test worker.
export const USAGE = `rekey — post-quantum key upgrade companion (testnet qorechain-diana only)

Install from the repo (Node 24+), NOT PUBLISHED on npm yet:
  cd cli && npm install && npm run build
  node dist/cli.js status <address>
    Read-only status for an address (same as \`rekey status <address>\`).
    Package name: @qorechain/rekey-cli — plain \`rekey\` is taken on npm
    (an unrelated 2014 package), so the scoped name is the install name
    once it is published.

Usage:
  rekey status <address>
  rekey status --address <address>
    Read-only. Prints pqcKeyStatus (precompile), REST account fields,
    authz grants, EVM window and EIP-7702 consent, each with source + height.

  rekey upgrade <address> --old-key <file> --new-key-out <file> [--execute] [--confirm ROTATE]
  rekey upgrade --address <address> --old-key <file> --new-key-out <file> [--execute]
    Rotate the account's ML-DSA-87 key to a fresh key (same address).
    Dry-run by default: builds and dual-signs, prints what would be sent.
    --execute broadcasts; requires typing ROTATE (or --confirm ROTATE).
    The new key file is written (mode 0600) before anything is sent.
    The CLI detects the account's derivation from the old key file and
    picks the signing lane: eth-native (qor == bech32 of the EVM address)
    rotates through EthNativeSigner and stays recordable in the registry;
    coin-118 legacy rotates through the direct signer but stays invisible
    to the registry (rotation never changes the classical key). A key file
    matching the address under neither derivation refuses at --execute.
    WARNING: rotation closes any open EVM window and deletes EIP-7702 consent.

Key file format (JSON, hex, no 0x prefix):
  {"version":1,"classical_private_key":"<64 hex>","pqc_secret_key":"<9792 hex>","pqc_public_key":"<5184 hex>"}

Secrets: the CLI reads the old key file on this device only. It never
prints a secret, never reads a mnemonic (recovery from a mnemonic is a
wallet's job, not this CLI's), and never sends a secret anywhere — its
only network traffic is reads from the QoreChain testnet endpoints and
the rotation transaction broadcast itself.
`;

export interface CliArgs {
  command?: string;
  address?: string;
  flags: Record<string, string | boolean>;
}

/**
 * Pure argument parsing, exported for tests (main() only dispatches).
 * `--address <addr>` works with no command (means `status`), after
 * `status`, or after `upgrade`. A positional address works the same way.
 */
export function parseCliArgs(argv: string[]): CliArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      positional.push(a);
    } else if (a === "--execute") {
      flags.execute = true;
    } else if (
      a === "--old-key" ||
      a === "--new-key-out" ||
      a === "--confirm" ||
      a === "--address"
    ) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) {
        throw new Error(`${a} requires a value`);
      }
      flags[a.slice(2)] = v;
      i++;
    } else if (a.startsWith("--")) {
      throw new Error(`unknown flag: ${a}`);
    } else {
      positional.push(a);
    }
  }
  const command = positional[0];
  const address =
    typeof flags.address === "string" ? flags.address : positional[1];
  return { command, address, flags };
}
