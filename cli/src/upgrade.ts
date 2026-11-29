// `rekey upgrade` orchestration.
//
// Order of operations (deliberate — the new secret exists on disk before
// anything is sent, and nothing is broadcast without typed confirmation):
//   1. Read chain status; refuse unless the account is registered legacy
//      (possessionProven=false).
//   2. Load the old key file; refuse unless its public key is exactly the
//      key the chain has registered for this account.
//   3. Generate a fresh ML-DSA-87 keypair (CSPRNG seed). Refuse degenerate
//      keys and any new key equal to the old key.
//   4. Write the NEW key file (same classical key, new PQC keypair) with
//      mode 0600 — BEFORE building or sending anything.
//   5. Dual-sign the rotation bytes with old + new secrets; verify both
//      signatures locally; build MsgRotatePQCKey.
//   6. Dry-run (default): print what would be sent and stop. No broadcast.
//   7. --execute: require the typed confirmation, then broadcast the
//      hybrid-signed transaction (old key) and print the tx hash +
//      explorer link.
//
// The new key file keeps the SAME classical secp256k1 key: rotation replaces
// only the post-quantum key; the classical key is the account identity and
// does not change.
//
// Secrets are never printed, never logged, and never leave this process
// except inside the signed transaction bytes (signatures only — the secret
// keys themselves are never transmitted).
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { mldsa87 } from "@qorechain/pqc";
import {
  directSignerFromPrivateKey,
  qorechainRegistry,
  signAndBroadcastHybrid,
} from "@qorechain/sdk";
import { StargateClient } from "@cosmjs/stargate";
import {
  CHAIN_ID,
  CONFIRM_WORD,
  EXPLORER_TX,
  REST_BASE,
  ROTATE_FEE_DENOM,
  ROTATE_FEE_UQOR,
  ROTATE_GAS_LIMIT,
  RPC_BASE,
} from "./constants.js";
import {
  normalizeAddress,
  readAllStatus,
  readCosmosAccount,
} from "./chain.js";
import { loadKeyFile, pubkeyFingerprint, writeKeyFile0600 } from "./keys.js";
import { buildRotateMessage, dualSignRotation } from "./rotate.js";
import { isDegeneratePqcPublicKey } from "@qorechain/sdk";

export class UpgradeError extends Error {}

export interface UpgradeOptions {
  address: string;
  oldKeyFile: string;
  newKeyFile: string;
  execute: boolean;
  /** Non-interactive confirmation. Must equal "ROTATE" when --execute. */
  confirm?: string;
  /** Skip the balance check (tests only). */
  skipBalanceCheck?: boolean;
}

export interface UpgradeResult {
  dryRun: boolean;
  txHash?: string;
  explorerUrl?: string;
  newPubkeyFingerprint: string;
  oldPubkeyFingerprint: string;
  fee: string;
  gas: string;
}

async function readBalanceUqor(qorAddress: string): Promise<bigint> {
  const res = await fetch(
    `${REST_BASE}/cosmos/bank/v1beta1/balances/${qorAddress}`,
  );
  if (!res.ok) return 0n;
  const data = (await res.json()) as {
    balances?: { denom?: string; amount?: string }[];
  };
  const row = (data.balances ?? []).find((b) => b.denom === ROTATE_FEE_DENOM);
  return row?.amount ? BigInt(row.amount) : 0n;
}

async function askConfirmation(qorAddress: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((resolve) => {
    rl.question(
      `\nWARNING: rotation closes any open EVM window for ${qorAddress} and deletes any EIP-7702 consent.\nThe old key stops working as soon as the rotation lands; the new key file is the only way back.\nType ${CONFIRM_WORD} to confirm: `,
      (a) => {
        rl.close();
        resolve(a.trim());
      },
    );
  });
  return answer;
}

export async function runUpgrade(opts: UpgradeOptions): Promise<UpgradeResult> {
  const { qor, evm } = normalizeAddress(opts.address);
  const reads = await readAllStatus(qor, evm);

  if (!reads.evm.registered || !reads.rest.found) {
    throw new UpgradeError(
      `account ${qor} has no registered post-quantum key; nothing to rotate`,
    );
  }
  if (reads.evm.possessionProven) {
    throw new UpgradeError(
      `account ${qor} already has possessionProven=true; no upgrade needed`,
    );
  }
  if (reads.evm.algorithmId !== 1) {
    throw new UpgradeError(
      `account ${qor} uses algorithm ${reads.evm.algorithmId}, not ML-DSA-87 (1); rotation only supports same-algorithm ML-DSA-87`,
    );
  }

  // The old key file must match the key the chain actually has registered.
  const oldKeys = loadKeyFile(opts.oldKeyFile);
  const registeredPub = reads.evm.pubkey;
  if (
    registeredPub.length > 0 &&
    !Buffer.from(oldKeys.pqcPublicKey).equals(Buffer.from(registeredPub))
  ) {
    throw new UpgradeError(
      "old key file's public key does not match the key registered on chain for this account; refusing to rotate",
    );
  }

  if (!opts.skipBalanceCheck) {
    const balance = await readBalanceUqor(qor);
    if (balance < BigInt(ROTATE_FEE_UQOR)) {
      throw new UpgradeError(
        `account balance ${balance} uqor is below the rotation fee ${ROTATE_FEE_UQOR} uqor; fund the account first`,
      );
    }
  }

  // Fresh new keypair. The classical key is unchanged by a rotation.
  const newSeed = randomBytes(32);
  const newPqc = mldsa87.keygen(new Uint8Array(newSeed));
  if (isDegeneratePqcPublicKey(newPqc.publicKey)) {
    throw new UpgradeError("generated new public key is degenerate; aborting");
  }
  if (Buffer.from(newPqc.publicKey).equals(Buffer.from(oldKeys.pqcPublicKey))) {
    throw new UpgradeError("generated new key equals the old key; aborting");
  }
  const newKeys = {
    classicalPrivateKey: oldKeys.classicalPrivateKey,
    pqcSecretKey: newPqc.secretKey,
    pqcPublicKey: newPqc.publicKey,
  };

  // The new secret lands on disk (0600) BEFORE anything is built or sent.
  writeKeyFile0600(opts.newKeyFile, newKeys);

  const { oldSignature, newSignature } = dualSignRotation(
    qor,
    oldKeys.pqcPublicKey,
    newPqc.publicKey,
    oldKeys.pqcSecretKey,
    newPqc.secretKey,
  );
  const msg = buildRotateMessage(
    qor,
    oldKeys.pqcPublicKey,
    newPqc.publicKey,
    oldSignature,
    newSignature,
  );

  const result: UpgradeResult = {
    dryRun: !opts.execute,
    newPubkeyFingerprint: pubkeyFingerprint(newPqc.publicKey),
    oldPubkeyFingerprint: pubkeyFingerprint(oldKeys.pqcPublicKey),
    fee: `${ROTATE_FEE_UQOR} ${ROTATE_FEE_DENOM}`,
    gas: ROTATE_GAS_LIMIT,
  };

  if (!opts.execute) {
    return result;
  }

  // Live broadcast requires the typed confirmation.
  let confirmation = opts.confirm;
  if (confirmation === undefined) {
    if (!process.stdin.isTTY) {
      throw new UpgradeError(
        `refusing to broadcast without confirmation: pass --confirm ${CONFIRM_WORD} (non-interactive) or run in a terminal and type ${CONFIRM_WORD}`,
      );
    }
    confirmation = await askConfirmation(qor);
  }
  if (confirmation !== CONFIRM_WORD) {
    throw new UpgradeError(
      `confirmation word was not ${CONFIRM_WORD}; refusing to broadcast`,
    );
  }

  const signer = await directSignerFromPrivateKey(
    oldKeys.classicalPrivateKey,
    "qor",
  );
  const { accountNumber, sequence } = await readCosmosAccount(qor);
  const transport = await StargateClient.connect(RPC_BASE);
  try {
    const broadcast = await signAndBroadcastHybrid({
      registry: qorechainRegistry(),
      signer,
      pqcKeypair: {
        publicKey: oldKeys.pqcPublicKey,
        secretKey: oldKeys.pqcSecretKey,
      },
      messages: [msg],
      fee: {
        amount: [{ denom: ROTATE_FEE_DENOM, amount: ROTATE_FEE_UQOR }],
        gas: ROTATE_GAS_LIMIT,
      },
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      rest: REST_BASE,
      transport,
      mode: "commit",
    });
    if (broadcast.code !== 0) {
      throw new UpgradeError(
        `rotation transaction failed on chain: code ${broadcast.code} ${broadcast.rawLog ?? ""}`,
      );
    }
    result.dryRun = false;
    result.txHash = broadcast.transactionHash;
    result.explorerUrl = `${EXPLORER_TX}${broadcast.transactionHash}`;
    return result;
  } finally {
    transport.disconnect();
  }
}
