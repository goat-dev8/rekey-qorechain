// Status report: assemble and format `rekey status` output.
// Every value is printed with its source and block height. Nothing secret is
// ever printed: only public keys (as a short fingerprint + length), never
// secret keys, mnemonics or signatures.
import { pubkeyFingerprint } from "./keys.js";
import type { StatusReads } from "./chain.js";

export function boolWord(v: boolean | undefined): string {
  if (v === undefined) return "unknown";
  return v ? "true" : "false";
}

/** One-line verdict for the account: what the upgrade path is, if any. */
export function statusVerdict(reads: StatusReads): string {
  const { evm, rest } = reads;
  if (!evm.registered && !rest.found) {
    return "UNREGISTERED — no post-quantum key on chain for this address. Nothing to upgrade; the account needs a first registration, not a rotation.";
  }
  if (evm.registered && evm.possessionProven) {
    return "PROVEN — key is registered with proof of possession. No upgrade needed.";
  }
  if (evm.registered && !evm.possessionProven) {
    return "LEGACY — key is registered WITHOUT proof of possession. Upgradeable with `rekey upgrade` (holder of the old key only).";
  }
  if (rest.found && rest.possessionProven === false) {
    return "LEGACY (REST) — REST reports possession_proven=false. Upgradeable with `rekey upgrade`.";
  }
  return "UNKNOWN — precompile and REST disagree; check the sources below before acting.";
}

export function formatStatus(
  qorAddress: string,
  evmAddress: string,
  reads: StatusReads,
): string {
  const { evm, rest, authzGrants, evmWindow, evmConsent } = reads;
  const lines: string[] = [];
  lines.push(`Rekey status — ${qorAddress}`);
  lines.push(`  EVM address: ${evmAddress}`);
  lines.push("");
  lines.push("Post-quantum key status (precompile pqcKeyStatus):");
  lines.push(`  registered:        ${boolWord(evm.registered)}`);
  lines.push(`  algorithm_id:      ${evm.algorithmId} (1 = ML-DSA-87)`);
  lines.push(
    `  pubkey:            ${evm.pubkey.length} bytes` +
      (evm.pubkey.length > 0 ? ` (sha256…${pubkeyFingerprint(evm.pubkey)})` : ""),
  );
  lines.push(`  possession_proven: ${boolWord(evm.possessionProven)}`);
  lines.push(`  source: ${evm.source}`);
  lines.push(`  block height (EVM): ${evm.height}`);
  lines.push("");
  lines.push("Post-quantum key status (REST):");
  lines.push(`  found:               ${boolWord(rest.found)}`);
  lines.push(`  possession_proven:   ${boolWord(rest.possessionProven)}`);
  lines.push(`  algorithm_id:        ${rest.algorithmId ?? "unknown"} (${rest.algorithmName ?? "unknown"})`);
  lines.push(`  key_type:            ${rest.keyType ?? "unknown"}`);
  lines.push(`  classical_key_source: ${rest.classicalKeySource ?? "unknown"}`);
  lines.push(`  created_at_height:   ${rest.createdAtHeight ?? "unknown"}`);
  lines.push(`  migration_public_key: ${rest.migrationPublicKey ?? "none"}`);
  lines.push(`  source: ${rest.source}`);
  lines.push(`  block height (Cosmos): ${rest.height}`);
  lines.push("");
  lines.push("Standing permissions the rotation will touch:");
  lines.push(`  authz grants:        ${authzGrants.count} grant(s)`);
  if (authzGrants.count > 0) {
    for (const g of authzGrants.grants) {
      lines.push(`    - ${JSON.stringify(g)}`);
    }
  }
  lines.push(`  source: ${authzGrants.source} (height ${authzGrants.height})`);
  const win = evmWindow as Record<string, unknown>;
  lines.push(
    `  EVM window:          ${win.live ? "OPEN" : "none"}` +
      (win.live
        ? ` (opened ${win.opened_height}, expires ${win.expiry_height}, ${win.remaining_txs} txs left)`
        : ""),
  );
  lines.push(`  source: ${evmWindow.source} (height ${evmWindow.height})`);
  const con = evmConsent as Record<string, unknown>;
  lines.push(
    `  EIP-7702 consent:    ${con.live ? `LIVE (delegate ${con.delegate ?? con.current_delegate ?? "?"})` : "none"}`,
  );
  lines.push(`  source: ${evmConsent.source} (height ${evmConsent.height})`);
  lines.push("");
  lines.push(`Verdict: ${statusVerdict(reads)}`);
  if (evm.registered && !evm.possessionProven) {
    lines.push(
      "WARNING: rotating closes any open EVM window and deletes any EIP-7702 consent.",
    );
  }
  return lines.join("\n");
}