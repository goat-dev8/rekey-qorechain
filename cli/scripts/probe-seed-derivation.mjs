// Scratch probe (NOT part of the CLI): finds which PQC derivation matches the
// registered key of the funded test account, by fingerprint comparison only.
// Reads the mnemonic from a local env file; prints ONLY fingerprints.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const envPath = process.argv[2];
const env = fs.readFileSync(envPath, 'utf8');
const seed = env.split('\n').find(l => l.startsWith('seed='))?.slice(5).trim();
const sdk = await import('@qorechain/sdk');
const fp = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
const evm = await sdk.deriveEvmAccount(seed);
const qor = sdk.evmToQor(evm.address);
console.log('account:', qor);
const st = await (await fetch(`https://api-testnet.qore.host/qorechain/pqc/v1/account/${qor}`)).json();
const regFp = fp(Buffer.from(st.account.public_key, 'base64'));
console.log('registered pubkey fp:', regFp);
const legacy = sdk.derivePqcLegacy(seed);
console.log('legacy derivation fp:', fp(legacy.publicKey), legacy.publicKey.length);
const canon = sdk.derivePqcCanonical(qor, seed);
console.log('canonical derivation fp:', fp(canon.publicKey));
console.log('match:', regFp === fp(legacy.publicKey) ? 'LEGACY' : regFp === fp(canon.publicKey) ? 'CANONICAL' : 'NEITHER');
