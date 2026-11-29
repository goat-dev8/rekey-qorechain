// QoreX wiring for this starter — added by Rekey, 30 Nov 2026.
//
// The generated template (create-qorechain-dapp, fullstack-web) reads balances
// and tokenomics through @qorechain/sdk. This module adds the two things the
// Quantum Pass asks for, which the template on its own does not do:
//
//   1. connect QoreX (the native lane, `window.qorex.native`);
//   2. send one hybrid-signed transaction through QoreX.
//
// The transaction is a 0.01 QOR self-send (MsgSend from the account to
// itself): no funds leave the account, and the committed transaction carries
// the hybrid secp256k1 + ML-DSA-87 signature layer. QoreX reports that layer
// back as `shield` — it must read "shielded". Anything else ("downgraded")
// is an alert, not a success: the page shows it as one.
//
// The message is built with the SDK's `msg.bank.send` builder and handed to
// `qorexSignAndBroadcast`; QoreX shows the message to the user, sets the fee,
// adds both signature layers and broadcasts. The page never sees a secret.
import { msg } from "@qorechain/sdk";
import {
  getQorexNative,
  hasCapability,
  qorexSignAndBroadcast,
  type QorexSignAndBroadcastResult,
} from "@qorechain/qorex-types";

export const CHAIN_ID = "qorechain-diana";

/** 0.01 QOR, in uqor (1 QOR = 1,000,000 uqor). */
const SELF_SEND_UQOR = "10000";

/** Explorer link for a Diana transaction hash. */
export function explorerTxUrl(txHash: string): string {
  return `https://explore.qore.network/tx/${txHash}`;
}

/** Connect QoreX on qorechain-diana and return the connected qor1 address. */
export async function connectQorex(): Promise<string> {
  const native = getQorexNative();
  if (!native) {
    throw new Error("QoreX is not installed in this browser.");
  }
  if (!hasCapability(native, "signAndBroadcast")) {
    throw new Error(
      "This QoreX build does not support signAndBroadcast yet — update the extension.",
    );
  }
  await native.enable(CHAIN_ID);
  const key = await native.getKey(CHAIN_ID);
  return key.bech32Address;
}

/**
 * Send the hybrid-signed self-send through QoreX. Throws when QoreX is
 * missing, the user rejects, or the chain reports a non-zero code.
 */
export async function sendHybridSelfSend(
  address: string,
): Promise<QorexSignAndBroadcastResult> {
  const send = msg.bank.send({
    fromAddress: address,
    toAddress: address,
    amount: [{ denom: "uqor", amount: SELF_SEND_UQOR }],
  });
  const res = await qorexSignAndBroadcast({
    chainId: CHAIN_ID,
    messages: [send],
    memo: "rekey-starter hybrid self-send",
    gasLimit: 400000,
  });
  if (res.code !== 0) {
    throw new Error(`Transaction failed on chain (code ${res.code}).`);
  }
  return res;
}
