// Rekey companion CLI — shared constants.
// Testnet only (qorechain-diana). Nothing here targets mainnet.
export const CHAIN_ID = "qorechain-diana";
export const EVM_CHAIN_ID = 9800;
export const REST_BASE = "https://api-testnet.qore.host";
export const RPC_BASE = "https://rpc-testnet.qore.host";
export const EVM_RPC = "https://evm-testnet.qore.host";
export const EXPLORER_TX = "https://explore.qore.network/tx/";

/** ML-DSA-87 (Dilithium-5) sizes, in bytes. Enforced before anything is sent. */
export const ML_DSA_87_ALGORITHM_ID = 1;
export const PUBKEY_BYTES = 2592;
export const SECRET_KEY_BYTES = 4896;
export const SIGNATURE_BYTES = 4627;
export const SEED_BYTES = 32;

/** pqcKeyStatus precompile (lowercase literal — mixed case is rejected). */
export const PQC_KEY_STATUS_PRECOMPILE =
  "0x0000000000000000000000000000000000000a02";

/** Rotation gas/fee: rotation costs ~458k gas; the fee floor is 0.1 uqor/gas. */
export const ROTATE_GAS_LIMIT = "600000";
export const ROTATE_FEE_UQOR = "60000";
export const ROTATE_FEE_DENOM = "uqor";

/** The exact word the user must type to confirm a live rotation. */
export const CONFIRM_WORD = "ROTATE";
