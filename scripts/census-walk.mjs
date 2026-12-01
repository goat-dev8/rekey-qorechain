// census-walk.mjs — re-run the "recent signers" legacy-key sample from chain.
//
// METHOD (same as the 28 Nov 2026 sample quoted in README.md): walk distinct
// transaction signers newest-first and check each one's post-quantum key
// status, until TARGET distinct REGISTERED signers have been checked; count
// how many of them hold a legacy key (registered, but the key was never
// proven — possessionProven == false).
//
// HOW IT READS CHAIN (EVM lane, public data only — no secrets, no wallet):
//   1. eth_blockNumber, then eth_getBlockByNumber(newest-first, full txs)
//      to collect distinct `from` senders.
//   2. For each new sender, eth_call RekeyRegistry.statusOf(address) — the
//      registry reads the chain's pqcKeyStatus precompile (0x...0a02)
//      itself, so the answer is the chain's, not the caller's. The
//      statusOf selector is read from the compiled artifact
//      (contracts/out/RekeyRegistry.sol/RekeyRegistry.json), never
//      hand-typed — same pattern as scripts/verify-readme.mjs.
//
// HONESTY — READ THIS BEFORE QUOTING THE OUTPUT:
//   * The 28 Nov 2026 sample ("17 of 190", README.md) was walked through
//     Cosmos REST from an external probe notebook. Its address list
//     (a4_sample.json) was NEVER committed to this repo, so that exact
//     28 Nov set CANNOT be re-derived from this repo. Do not present any
//     re-run as the same 190 accounts.
//   * This script re-runs the SAME METHOD on CURRENT chain state. Its
//     output (docs/census-output.json) is a fresh sample dated at run
//     time, with its own block range and its own address list — anyone
//     can re-check every address in it individually.
//   * The denominator is REGISTERED signers only (unregistered senders
//     are counted separately as `unregisteredSeen`). Recent testnet
//     traffic is thin and dominated by a few team test accounts, so a
//     fresh walk's legacy share reflects current recent activity, not
//     the network as a whole. It is a sample, not a census.
//
// Usage:
//   node scripts/census-walk.mjs [--target 190] [--max-blocks 50000]
//                                [--out docs/census-output.json]
//                                [--rpc https://evm-testnet.qore.host]
// Reads only. No writes to chain.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = '0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const TARGET = Number(opt('--target', '190'));
const MAX_BLOCKS = Number(opt('--max-blocks', '50000'));
const OUT = opt('--out', 'docs/census-output.json');
const RPC = opt('--rpc', 'https://evm-testnet.qore.host');
const BLOCK_BATCH = 20;
const CALL_BATCH = 20;

async function rpc(method, params) {
  const r = await fetch(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!r.ok) throw new Error(`RPC HTTP ${r.status} on ${method}`);
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}

// statusOf(address) -> (bool registered, uint8 algorithmId, bytes pubkey,
// bool possessionProven). Same decode as scripts/verify-readme.mjs.
function decodeStatus(hex) {
  const b = Buffer.from(hex.replace(/^0x/, ''), 'hex');
  if (b.length < 128) throw new Error(`short statusOf return (${b.length} bytes)`);
  const registered = b[31] === 1;
  const algorithmId = b.readUInt8(63);
  const pubkeyOff = Number(b.readBigUInt64BE(64 + 24));
  const pubkeyLen = Number(b.readBigUInt64BE(pubkeyOff + 24));
  const possessionProven = b[127] === 1;
  return { registered, algorithmId, pubkeyLength: pubkeyLen, possessionProven };
}

async function main() {
  const artifact = JSON.parse(readFileSync(
    join(ROOT, 'contracts/out/RekeyRegistry.sol/RekeyRegistry.json'), 'utf8'));
  const sel = artifact.methodIdentifiers?.['statusOf(address)'];
  if (!sel) throw new Error('statusOf selector missing from artifact — run forge build first');
  const encAddr = (a) => a.toLowerCase().replace('0x', '').padStart(64, '0');

  const head = parseInt(await rpc('eth_blockNumber', []), 16);
  console.log(`head=${head} target=${TARGET} registered signers, max-blocks=${MAX_BLOCKS}`);

  const seen = new Set(); // distinct senders, lowercase
  const checked = []; // {address, registered, algorithmId, pubkeyLength, possessionProven}
  const errors = [];
  let blocksWalked = 0;
  let unregisteredSeen = 0;
  let oldestBlock = head;

  const checkSenders = async (addrs) => {
    // Dedupe WITHIN this call first: the same sender can appear in
    // several blocks of one batch, and filtering against `seen` alone
    // would let both copies through (seen is only updated after the
    // filter). Then drop anything already checked in an earlier batch.
    const fresh = [...new Set(addrs)].filter((a) => !seen.has(a));
    for (const a of fresh) seen.add(a);
    const results = await Promise.all(fresh.map(async (a) => {
      try {
        const res = await rpc('eth_call', [
          { to: REGISTRY, data: '0x' + sel + encAddr(a) }, 'latest',
        ]);
        return { address: a, ...decodeStatus(res) };
      } catch (e) {
        return { address: a, error: String(e.message || e) };
      }
    }));
    for (const r of results) {
      if (r.error) { errors.push(r); continue; }
      checked.push(r);
      if (!r.registered) unregisteredSeen += 1;
    }
  };

  // Walk newest-first in batches; stop as soon as TARGET registered
  // signers have been checked.
  const registeredCount = () => checked.filter((c) => c.registered).length;
  for (let base = head; base > head - MAX_BLOCKS && registeredCount() < TARGET; base -= BLOCK_BATCH) {
    const nums = Array.from({ length: BLOCK_BATCH }, (_, i) => base - i)
      .filter((n) => n > 0 && n <= head);
    const blocks = await Promise.all(
      nums.map((n) => rpc('eth_getBlockByNumber', ['0x' + n.toString(16), true])),
    );
    blocksWalked += blocks.length;
    oldestBlock = Math.min(...nums);
    const senders = [];
    for (const b of blocks) for (const t of b.transactions || []) {
      if (t.from) senders.push(t.from.toLowerCase());
    }
    // Check in sender order (newest-first within the batch), chunked.
    for (let i = 0; i < senders.length && registeredCount() < TARGET; i += CALL_BATCH) {
      await checkSenders(senders.slice(i, i + CALL_BATCH));
    }
    if (blocksWalked % 500 === 0 || registeredCount() >= TARGET) {
      console.log(`  walked ${blocksWalked} blocks (down to ${oldestBlock}): `
        + `${seen.size} distinct senders, ${registeredCount()} registered checked`);
    }
  }

  const registered = checked.filter((c) => c.registered);
  const legacy = registered.filter((c) => !c.possessionProven);
  const output = {
    method: 'Walk distinct EVM transaction senders newest-first from the head block; '
      + 'check each via RekeyRegistry.statusOf (which reads the chain pqcKeyStatus '
      + 'precompile); stop at TARGET distinct REGISTERED signers; count legacy '
      + '(registered && possessionProven == false) among them.',
    honesty: 'FRESH SAMPLE, not the 28 Nov 2026 sample. The 28 Nov walk (17 of 190) '
      + 'was done through Cosmos REST from an external probe notebook whose address '
      + 'list (a4_sample.json) was never committed, so that exact set cannot be '
      + 're-derived. This output re-runs the same method on current chain state, '
      + 'with its own block range and address list below. A sample, not a census. '
      + 'Recent testnet traffic is thin and dominated by a few team test accounts.',
    network: 'qorechain-diana',
    evmChainId: 9800,
    rpc: RPC,
    registry: REGISTRY,
    runAt: new Date().toISOString(),
    headBlock: head,
    oldestBlockWalked: oldestBlock,
    blocksWalked,
    targetRegistered: TARGET,
    distinctSendersSeen: seen.size,
    registeredChecked: registered.length,
    legacy: legacy.length,
    legacyShare: registered.length
      ? Number((legacy.length / registered.length).toFixed(4)) : null,
    unregisteredSeen,
    errors: errors.length,
    legacyAddresses: legacy.map((c) => ({
      address: c.address, algorithmId: c.algorithmId, pubkeyLength: c.pubkeyLength,
    })),
    checked,
    errorAddresses: errors,
  };

  const outPath = join(ROOT, OUT);
  writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n');
  console.log(`\nRESULT: ${legacy.length} of ${registered.length} registered signers `
    + `legacy (possessionProven=false) — ${output.legacyShare === null ? 'n/a'
      : (output.legacyShare * 100).toFixed(1) + '%'} — over blocks ${oldestBlock}..${head} `
    + `(${blocksWalked} blocks, ${seen.size} distinct senders, ${unregisteredSeen} unregistered)`);
  console.log(`wrote ${OUT}`);
  if (registered.length < TARGET) {
    console.error(`TARGET NOT REACHED: only ${registered.length}/${TARGET} registered signers `
      + `in ${MAX_BLOCKS} blocks — output is a partial walk, labelled as such.`);
    process.exit(1);
  }
}

main().catch((e) => { console.error('census-walk crashed:', e); process.exit(1); });
