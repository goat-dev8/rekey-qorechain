// Shared chain configuration for Rekey (testnet only: qorechain-diana, EVM 9800).
// Executor 1 fills POPGATE_ADDRESS / REGISTRY_ADDRESS once the contracts are
// deployed to Diana. Empty string = not deployed yet; the UI must then show an
// honest not-deployed state, never a faked pass.

export const EVM_RPC_URL = 'https://evm-testnet.qore.host';
export const EVM_CHAIN_ID = 9800;
export const EXPLORER_TX = 'https://explore.qore.network/tx/';
export const PQC_PRECOMPILE = '0x0000000000000000000000000000000000000a02';

/** PopGate demo contract (deployed by Executor 1). Empty until deployed. */
export const POPGATE_ADDRESS = '';
/** RekeyRegistry contract (deployed by Executor 1). Empty until deployed. */
export const REGISTRY_ADDRESS = '';

/** REST reads go through /rest/* (Vercel rewrite / Vite dev proxy) because
 *  api-testnet has no CORS. Override with VITE_PROXY_URL for a custom proxy. */
export function restBase(): string {
  const env = (import.meta.env.VITE_PROXY_URL as string | undefined)?.replace(/\/$/, '');
  return env && env.length > 0 ? env : '/rest';
}

/** The one account whose rotation is on record (RECORDED, tx 322794CE…).
 *  Used as the prefilled sample address in /app. */
export const SAMPLE_BECH32 = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';
export const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
export const ROTATION_TX =
  '322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D';
