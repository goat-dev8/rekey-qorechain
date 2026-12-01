// verify-readme.mjs — re-checks every on-chain and live claim in README.md.
// Fails (exit 1) if any address, counter, tx receipt or live link has drifted.
// Usage: node scripts/verify-readme.mjs
// Reads only. No secrets. No wallet. No writes to chain.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RPC = 'https://evm-testnet.qore.host';
const REST = 'https://api-testnet.qore.host';
const EXPLORER = 'https://explore.qore.network';

// --- Expected values. Change these ONLY together with a redeploy / new
// --- recorded tx, and update README.md in the same commit.
const EXPECT = {
  registry: '0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd',
  registryDeployTx: '0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812',
  registryDeployBlock: 10955915,
  registryDeployGas: 906669,
  registryCodeBytes: 3947,
  popgate: '0x19632c1e3da259e19f049ed6a5090f40d7f4e797',
  popgateDeployTx: '0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d',
  popgateDeployBlock: 10941351,
  popgateDeployGas: 364390,
  popgateCodeBytes: 1439,
  upgradeCount: 10,
  proven: '0x4fd1348f5156eb49bd5d4511765317677e3795cc',
  provenBech32: 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu',
  secondProven: '0xa11e083c235cd959f5ee0081936819da7d04de71',
  secondProvenBech32: 'qor15y0qs0prtnv4na0wqzqex6qemf7sfhn3jrz8u4',
  thirdProven: '0xc5543aa2fee8cb99cf4632873b133518108e9426',
  thirdProvenBech32: 'qor1c42r4gh7ar9enn6xx2rnkye4rqgga9px8zcjtf',
  fourthProven: '0x16cdb3a723a92b57d51622027380d5bcd35710db',
  fourthProvenBech32: 'qor1zmxm8fer4y4404gkygp88qx4hnf4wyxmgf3p8e',
  fifthProven: '0x1b99ee6c73760de4c8889249995f343d36cc1296',
  fifthProvenBech32: 'qor1rwv7umrnwcx7fjygjfyejhe585mvcy5k2jls8v',
  sixthProven: '0x158efa5af4220faacda52e3ed72ed98b2133f34a',
  sixthProvenBech32: 'qor1zk805kh5yg864nd99cldwtke3vsn8u62g4zaez',
  seventhProven: '0xa4dd99f167867bdfe38de6b5a472390bbd5ebcc7',
  seventhProvenBech32: 'qor15nwenut8seaalcudu666gu3epw74a0x8praz3z',
  eighthProven: '0xd337c259fa1d0ac8eef967c21ed9f154123fc092',
  eighthProvenBech32: 'qor16vmuyk06r59v3mhevlppak032sfrlsyjl948sg',
  ninthProven: '0xee04dc7986480217cbe5a1ada3003c4c9f763a49',
  ninthProvenBech32: 'qor1aczdc7vxfqpp0jl95xk6xqpufj0hvwjfzfcu0f',
  tenthProven: '0x316efa702c6c68c78790d1c6653511bd7bcc17de',
  tenthProvenBech32: 'qor1x9h05upvd35v0pus68rx2dg3h4auc9772nry9j',
  legacy: '0xb9c49f02fbcfad4390a255f5647410e2e38d0d48',
  legacyBech32: 'qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz',
  pubkeyHashProven: '0x16c2046fa9808b122168434b11e3497ff28365ba68062d36577ff8e9791de8bd',
  pubkeyHashSecond: '0x12bd338132a443dc56c4060a74b54d7b9c569f919105827ab08699f3135b7c89',
  pubkeyHashThird: '0xa9583114a35b5144b6ca0b1fd4d9cbc692cd42a876e98210dac7d674a08b1b61',
  pubkeyHashFourth: '0xbd5ee52dcae693f28255aa41f6170ae52c08d51b03091c2c26e45ca3852f3456',
  pubkeyHashFifth: '0x3c0050c8305c66bbcba478e18a94fa0cae86201eb69ccf5442d76c620722457c',
  pubkeyHashSixth: '0xbf688371ddec9b4fb90e4004c7e846b89ee8c53a9fae83f2bd11ad64abdab540',
  pubkeyHashSeventh: '0xdae8d8e81fda1f958ebba4777ddca0a8298689170c82f9b6ed2e039347a73051',
  pubkeyHashEighth: '0x634307fd4b4925fa7f0dd4846c6003b2923a352759b2f6844d0e23919457d5bc',
  pubkeyHashNinth: '0xdbce66ab655d64119c1b30a44cf8aed18855fc263cde05d4713bfc84fb663ea0',
  pubkeyHashTenth: '0xfa710d3407da52297cb316abd1def403379b866d00468cce265150b7066df7e0',
  recordTxV2: '0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c',
  recordBlockV2: 10955920,
  recordGasV2: 126221,
  recordTxRelayer: '0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d',
  recordBlockRelayer: 10986086,
  recordGasRelayer: 500000,
  recordTxThird: '0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27',
  recordBlockThird: 10987410,
  recordGasThird: 500000,
  recordTxFourth: '0x5e7df2cb1acb9e79196a8f8fc5fe7117d21530cb69a8e344b072e019c28c7c94',
  recordBlockFourth: 11001835,
  recordGasFourth: 500000,
  recordTxFifth: '0x41269d295b6be14c74d1825e8ca4af9978c8c61e4b5713ce213c874980884274',
  recordBlockFifth: 11015100,
  recordGasFifth: 500000,
  recordTxSixth: '0xe198b3cf14b801142d48cb577515582119803bb243ac331bbc0933e7417bcf65',
  recordBlockSixth: 11015145,
  recordGasSixth: 500000,
  recordTxSeventh: '0xad11dab7e1e41185575c5c1ca9429bbd69af00e43fee2aba47e8f01934958e62',
  recordBlockSeventh: 11015245,
  recordGasSeventh: 403207,
  recordTxEighth: '0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee',
  recordBlockEighth: 11016596,
  recordGasEighth: 500000,
  recordTxNinth: '0x2cd87f2a432a5fd7f7132f013aa2a8f3dddce01291aebb527ad60e4fea869db4',
  recordBlockNinth: 11019745,
  recordGasNinth: 250000,
  recordTxTenth: '0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed',
  recordBlockTenth: 11106688,
  recordGasTenth: 250000,
  rotationTx: '322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D',
  rotationHeight: 10940416,
  rotationGas: 437189,
  qcaiAuditId: 'QCAIA-1795976848027-09E00BBF',
  qcaiScore: 85,
};

const failures = [];
const passes = [];
function check(name, ok, detail = '') {
  if (ok) passes.push(name + (detail ? ` — ${detail}` : ''));
  else failures.push(name + (detail ? ` — ${detail}` : ''));
}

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

async function main() {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');

  // 1. README contains every claimed identifier (no silent drift).
  for (const [k, v] of Object.entries(EXPECT)) {
    if (typeof v === 'string' && v.length > 10) {
      // Case-insensitive: README uses EIP-55 checksummed addresses.
      check(`README contains ${k}`, readme.toLowerCase().includes(v.toLowerCase()), v);
    }
    if (typeof v === 'number') {
      check(`README contains ${k}=${v}`,
        readme.includes(String(v)) || readme.includes(v.toLocaleString('en-US')), String(v));
    }
  }

  // 2. Chain is reachable.
  const blockHex = await rpc('eth_blockNumber', []);
  const block = parseInt(blockHex, 16);
  check('RPC reachable', block > EXPECT.registryDeployBlock, `head=${block}`);

  // 3. Deployed bytecode lengths (byte-identical to the forge build sizes
  //    recorded at deploy time).
  const regCode = await rpc('eth_getCode', [EXPECT.registry, 'latest']);
  check('registry code length', (regCode.length - 2) / 2 === EXPECT.registryCodeBytes,
    `${(regCode.length - 2) / 2} bytes`);
  const popCode = await rpc('eth_getCode', [EXPECT.popgate, 'latest']);
  check('popgate code length', (popCode.length - 2) / 2 === EXPECT.popgateCodeBytes,
    `${(popCode.length - 2) / 2} bytes`);

  // 4. Live counter + account state, via raw eth_call with selectors taken
  //    from the compiled contract artifacts' methodIdentifiers
  //    (contracts/out), not hand-typed.
  const artifact = JSON.parse(readFileSync(
    join(ROOT, 'contracts/out/RekeyRegistry.sol/RekeyRegistry.json'), 'utf8'));
  const popArtifact = JSON.parse(readFileSync(
    join(ROOT, 'contracts/out/PopGate.sol/PopGate.json'), 'utf8'));
  const sel = (art, sig) => {
    const h = art.methodIdentifiers?.[sig];
    if (!h) throw new Error(`selector missing for ${sig} — run forge build first`);
    return '0x' + h;
  };
  const encAddr = (a) => a.toLowerCase().replace('0x', '').padStart(64, '0');
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);

  const ucSel = sel(artifact, 'upgradeCount()');
  const upSel = sel(artifact, 'upgraded(address)');
  const phSel = sel(artifact, 'pubkeyHash(address)');
  const stSel = sel(artifact, 'statusOf(address)');
  const ipSel = sel(popArtifact, 'isProven(address)');
  const count = Number(BigInt(await call(EXPECT.registry, ucSel)));
  check('upgradeCount == 10', count === EXPECT.upgradeCount, `live=${count}`);
  const upProven = await call(EXPECT.registry, upSel + encAddr(EXPECT.proven));
  check('upgraded(proven) == true', BigInt(upProven) === 1n);
  const upSecond = await call(EXPECT.registry, upSel + encAddr(EXPECT.secondProven));
  check('upgraded(second proven) == true', BigInt(upSecond) === 1n);
  const upThird = await call(EXPECT.registry, upSel + encAddr(EXPECT.thirdProven));
  check('upgraded(third proven) == true', BigInt(upThird) === 1n);
  const upFourth = await call(EXPECT.registry, upSel + encAddr(EXPECT.fourthProven));
  check('upgraded(fourth proven) == true', BigInt(upFourth) === 1n);
  const upFifth = await call(EXPECT.registry, upSel + encAddr(EXPECT.fifthProven));
  check('upgraded(fifth proven) == true', BigInt(upFifth) === 1n);
  const upSixth = await call(EXPECT.registry, upSel + encAddr(EXPECT.sixthProven));
  check('upgraded(sixth proven) == true', BigInt(upSixth) === 1n);
  const upSeventh = await call(EXPECT.registry, upSel + encAddr(EXPECT.seventhProven));
  check('upgraded(seventh proven) == true', BigInt(upSeventh) === 1n);
  const upEighth = await call(EXPECT.registry, upSel + encAddr(EXPECT.eighthProven));
  check('upgraded(eighth proven) == true', BigInt(upEighth) === 1n);
  const upNinth = await call(EXPECT.registry, upSel + encAddr(EXPECT.ninthProven));
  check('upgraded(ninth proven) == true', BigInt(upNinth) === 1n);
  const upTenth = await call(EXPECT.registry, upSel + encAddr(EXPECT.tenthProven));
  check('upgraded(tenth proven) == true', BigInt(upTenth) === 1n);
  const upLegacy = await call(EXPECT.registry, upSel + encAddr(EXPECT.legacy));
  check('upgraded(legacy) == false', BigInt(upLegacy) === 0n);
  const ph = await call(EXPECT.registry, phSel + encAddr(EXPECT.proven));
  check('pubkeyHash(proven) matches', ('0x' + ph.slice(-64)).toLowerCase() === EXPECT.pubkeyHashProven,
    '0x' + ph.slice(-64));
  const ph2 = await call(EXPECT.registry, phSel + encAddr(EXPECT.secondProven));
  check('pubkeyHash(second proven) matches', ('0x' + ph2.slice(-64)).toLowerCase() === EXPECT.pubkeyHashSecond,
    '0x' + ph2.slice(-64));
  const ph3 = await call(EXPECT.registry, phSel + encAddr(EXPECT.thirdProven));
  check('pubkeyHash(third proven) matches', ('0x' + ph3.slice(-64)).toLowerCase() === EXPECT.pubkeyHashThird,
    '0x' + ph3.slice(-64));
  const ph4 = await call(EXPECT.registry, phSel + encAddr(EXPECT.fourthProven));
  check('pubkeyHash(fourth proven) matches', ('0x' + ph4.slice(-64)).toLowerCase() === EXPECT.pubkeyHashFourth,
    '0x' + ph4.slice(-64));
  const ph5 = await call(EXPECT.registry, phSel + encAddr(EXPECT.fifthProven));
  check('pubkeyHash(fifth proven) matches', ('0x' + ph5.slice(-64)).toLowerCase() === EXPECT.pubkeyHashFifth,
    '0x' + ph5.slice(-64));
  const ph6 = await call(EXPECT.registry, phSel + encAddr(EXPECT.sixthProven));
  check('pubkeyHash(sixth proven) matches', ('0x' + ph6.slice(-64)).toLowerCase() === EXPECT.pubkeyHashSixth,
    '0x' + ph6.slice(-64));
  const ph7 = await call(EXPECT.registry, phSel + encAddr(EXPECT.seventhProven));
  check('pubkeyHash(seventh proven) matches', ('0x' + ph7.slice(-64)).toLowerCase() === EXPECT.pubkeyHashSeventh,
    '0x' + ph7.slice(-64));
  const ph8 = await call(EXPECT.registry, phSel + encAddr(EXPECT.eighthProven));
  check('pubkeyHash(eighth proven) matches', ('0x' + ph8.slice(-64)).toLowerCase() === EXPECT.pubkeyHashEighth,
    '0x' + ph8.slice(-64));
  const ph9 = await call(EXPECT.registry, phSel + encAddr(EXPECT.ninthProven));
  check('pubkeyHash(ninth proven) matches', ('0x' + ph9.slice(-64)).toLowerCase() === EXPECT.pubkeyHashNinth,
    '0x' + ph9.slice(-64));
  const ph10 = await call(EXPECT.registry, phSel + encAddr(EXPECT.tenthProven));
  check('pubkeyHash(tenth proven) matches', ('0x' + ph10.slice(-64)).toLowerCase() === EXPECT.pubkeyHashTenth,
    '0x' + ph10.slice(-64));

  // statusOf 4-tuple: (bool registered, uint8 algorithmId, bytes pubkey,
  // bool possessionProven). Decode offsets, not fixed positions.
  const decodeStatus = (hex) => {
    const b = Buffer.from(hex.replace(/^0x/, ''), 'hex');
    const registered = b[31] === 1;
    const algorithmId = b.readUInt8(63);
    const pubkeyOff = Number(b.readBigUInt64BE(64 + 24));
    const pubkeyLen = Number(b.readBigUInt64BE(pubkeyOff + 24));
    const provenFlag = b[127] === 1;
    return { registered, algorithmId, pubkeyLen, possessionProven: provenFlag };
  };
  const stP = decodeStatus(await call(EXPECT.registry, stSel + encAddr(EXPECT.proven)));
  check('statusOf(proven) tuple', stP.registered && stP.algorithmId === 1 && stP.pubkeyLen === 2592 && stP.possessionProven,
    JSON.stringify(stP));
  const stL = decodeStatus(await call(EXPECT.registry, stSel + encAddr(EXPECT.legacy)));
  check('statusOf(legacy) tuple', stL.registered && stL.algorithmId === 1 && stL.pubkeyLen === 2592 && !stL.possessionProven,
    JSON.stringify(stL));
  const ipP = await call(EXPECT.popgate, ipSel + encAddr(EXPECT.proven));
  check('PopGate.isProven(proven) == true', BigInt(ipP) === 1n);
  const ipL = await call(EXPECT.popgate, ipSel + encAddr(EXPECT.legacy));
  check('PopGate.isProven(legacy) == false', BigInt(ipL) === 0n);

  // 5. Receipts: status + block (+ gas where pinned).
  const receipts = [
    ['deploy registry', EXPECT.registryDeployTx, '0x1', EXPECT.registryDeployBlock, EXPECT.registryDeployGas],
    ['deploy popgate', EXPECT.popgateDeployTx, '0x1', EXPECT.popgateDeployBlock, EXPECT.popgateDeployGas],
    ['record proven (v2)', EXPECT.recordTxV2, '0x1', EXPECT.recordBlockV2, EXPECT.recordGasV2],
    ['record via relayer (second proven)', EXPECT.recordTxRelayer, '0x1', EXPECT.recordBlockRelayer, EXPECT.recordGasRelayer],
    ['record via relayer (third proven)', EXPECT.recordTxThird, '0x1', EXPECT.recordBlockThird, EXPECT.recordGasThird],
    ['record via relayer (fourth proven)', EXPECT.recordTxFourth, '0x1', EXPECT.recordBlockFourth, EXPECT.recordGasFourth],
    ['record self-submitted (fifth proven)', EXPECT.recordTxFifth, '0x1', EXPECT.recordBlockFifth, EXPECT.recordGasFifth],
    ['record self-submitted (sixth proven)', EXPECT.recordTxSixth, '0x1', EXPECT.recordBlockSixth, EXPECT.recordGasSixth],
    ['record self-submitted (seventh proven)', EXPECT.recordTxSeventh, '0x1', EXPECT.recordBlockSeventh, EXPECT.recordGasSeventh],
    ['record via relayer (eighth proven)', EXPECT.recordTxEighth, '0x1', EXPECT.recordBlockEighth, EXPECT.recordGasEighth],
    ['record unsigned via relayer (ninth proven)', EXPECT.recordTxNinth, '0x1', EXPECT.recordBlockNinth, EXPECT.recordGasNinth],
    ['record unsigned via relayer (tenth proven)', EXPECT.recordTxTenth, '0x1', EXPECT.recordBlockTenth, EXPECT.recordGasTenth],
  ];
  for (const [name, tx, status, blk, gas] of receipts) {
    const rc = await rpc('eth_getTransactionReceipt', [tx]);
    if (!rc) { check(`receipt ${name}`, false, 'no receipt'); continue; }
    check(`receipt ${name} status`, rc.status === status, rc.status);
    check(`receipt ${name} block`, parseInt(rc.blockNumber, 16) === blk, rc.blockNumber);
    if (gas) check(`receipt ${name} gas`, parseInt(rc.gasUsed, 16) === gas, rc.gasUsed);
  }

  // 6. Rotation tx (Cosmos REST).
  const rot = await (await fetch(`${REST}/cosmos/tx/v1beta1/txs/${EXPECT.rotationTx}`)).json();
  const tr = rot.tx_response;
  check('rotation tx code 0', tr && Number(tr.code) === 0, tr ? `height=${tr.height}` : 'no tx_response');
  check('rotation tx height', tr && Number(tr.height) === EXPECT.rotationHeight, tr?.height);
  check('rotation tx gas', tr && Number(tr.gas_used) === EXPECT.rotationGas, tr?.gas_used);

  // 7. Live services + site (HTTP status only — bodies are checked by hand
  //    and by the e2e suite, not here).
  for (const [name, url, want] of [
    ['relayer /health', 'https://rekey-record-relayer.onrender.com/health', 200],
    ['rest proxy /health', 'https://rekey-rest-proxy.onrender.com/health', 200],
    ['live site', 'https://rekey-app.vercel.app/', 200],
    ['QCAI report page', `https://dashboard.qorechain.io/audits/${EXPECT.qcaiAuditId}`, 200],
    ['explorer registry', `${EXPLORER}/address/${EXPECT.registry}`, 200],
    ['explorer record tx', `${EXPLORER}/tx/${EXPECT.recordTxV2}`, 200],
  ]) {
    try {
      const r = await fetch(url, { method: 'GET', redirect: 'follow' });
      check(`${name} HTTP ${want}`, r.status === want, `got ${r.status}`);
    } catch (e) {
      check(`${name} reachable`, false, String(e.message || e));
    }
  }

  // 8. QCAI score cross-check against the committed audit JSON
  //    (the dashboard page is a JS SPA — a plain fetch only returns its
  //    loading shell, so the score is pinned from the report the team
  //    saved at audit time; re-open the dashboard link to re-confirm).
  try {
    const audit = JSON.parse(readFileSync(join(ROOT, 'docs/audit/stage-1-2026-11-29.json'), 'utf8'));
    check('QCAI audit id matches', audit.auditId === EXPECT.qcaiAuditId, audit.auditId);
    check('QCAI score matches', audit.overallScore === EXPECT.qcaiScore, `score=${audit.overallScore}`);
    check('QCAI counts 0C/0H/1M/1L/1I',
      audit.criticalCount === 0 && audit.highCount === 0 && audit.mediumCount === 1 &&
      audit.lowCount === 1 && audit.infoCount === 1,
      `${audit.criticalCount}C/${audit.highCount}H/${audit.mediumCount}M/${audit.lowCount}L/${audit.infoCount}I`);
  } catch (e) {
    check('QCAI audit JSON readable', false, String(e.message || e));
  }

  console.log(`\nPASS (${passes.length}):`);
  for (const p of passes) console.log(`  ✓ ${p}`);
  if (failures.length) {
    console.log(`\nFAIL (${failures.length}):`);
    for (const f of failures) console.log(`  ✗ ${f}`);
    console.log('\nREADME is OUT OF DATE — fix the drift (or the README) before shipping.');
    process.exit(1);
  }
  console.log('\nAll README claims verified against chain + live services.');
}

main().catch((e) => { console.error('verify-readme crashed:', e); process.exit(1); });
