import { useMemo, useState } from 'react';
import { EXPLORER_TX } from '../config';
import {
  PROBE_GATED_MESSAGE,
  buildRecordText,
  isSignArbitraryNotSupported,
  pubkeyHashOf,
  signatureToHex,
  submitRecord,
  translateSignArbitraryError,
} from '../lib/record';
import { requestSignArbitrary, type QorexNativeProvider } from '../lib/wallet';
import { WalletConnect } from './WalletConnect';

type Phase = 'idle' | 'signing' | 'submitting' | 'done';

/**
 * "Record it" — owner only, shown only after a LIVE proven status.
 *
 * The visitor flow (paste an address) never mounts this component, and
 * the QoreX connect button lives only here, never as a general entry
 * step. The owner connects QoreX (native lane), QoreX signs the record
 * text with the account's ML-DSA-87 key, and the relayer submits it to
 * RekeyRegistry.recordWithSignature, which verifies on chain that the
 * key is proven now AND that it signed. The relayer can censor but
 * never forge; the owner pays nothing.
 *
 * PROBE-GATED: QoreX's installed types say signArbitrary is refused in
 * current builds. A refusal shows the PROBE-GATED message and the rest
 * of the page keeps working. Nothing here claims the record flow works
 * until day-1 probe A passes live. A wrong wallet's signature simply
 * fails on chain (pqcVerify), so the UI match check below is a courtesy
 * — the contract is the authority.
 */
export function RecordPanel({
  hexAddress,
  bech32Address,
  pubkey,
}: {
  hexAddress: string;
  bech32Address: string;
  pubkey: Uint8Array;
}) {
  const pubkeyHash = useMemo(() => pubkeyHashOf(pubkey), [pubkey]);
  const recordText = useMemo(
    () => buildRecordText(hexAddress, pubkeyHash),
    [hexAddress, pubkeyHash],
  );
  const [native, setNative] = useState<QorexNativeProvider | null>(null);
  const [connectedBech32, setConnectedBech32] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [signature, setSignature] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [probeGated, setProbeGated] = useState(false);
  const [copied, setCopied] = useState(false);

  const connectedMatches =
    connectedBech32 !== null &&
    connectedBech32.toLowerCase() === bech32Address.toLowerCase();
  const busy = phase === 'signing' || phase === 'submitting';

  async function handleRecord() {
    setError(null);
    setProbeGated(false);
    if (!native) {
      setError('Connect QoreX first — the record is signed by your wallet, not by this page.');
      return;
    }
    if (!connectedMatches) {
      setError(
        'The connected QoreX account is a different address from the one checked above. ' +
          'Connect the wallet that owns this address, or check that address instead.',
      );
      return;
    }
    setPhase('signing');
    let sigHex: string;
    try {
      const sig = await requestSignArbitrary(native, bech32Address, recordText);
      sigHex = signatureToHex(sig);
    } catch (err) {
      setPhase('idle');
      if (isSignArbitraryNotSupported(err)) setProbeGated(true);
      setError(translateSignArbitraryError(err));
      return;
    }
    setSignature(sigHex);
    setPhase('submitting');
    try {
      const { txHash: hash } = await submitRecord({
        account: hexAddress,
        data: recordText,
        signature: sigHex,
      });
      setTxHash(hash);
      setPhase('done');
    } catch (err) {
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'The relayer could not submit the record.');
    }
  }

  async function copySignature() {
    if (!signature) return;
    try {
      await navigator.clipboard.writeText(signature);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="rk-record" data-testid="record-panel" aria-label="Record the upgrade">
      <h4>Record it — owner only</h4>
      <p>
        This account proves possession. If it is yours, record the upgrade:
        QoreX signs the text below with your post-quantum key, and the
        registry counts it only after the chain verifies that signature.
        You pay nothing; the relayer submits it and cannot forge it.
      </p>
      <p className="rk-note" data-testid="probe-gated">
        <strong>PROBE-GATED</strong> — QoreX in current builds refuses
        signArbitrary, so this step is off until a live QoreX signature is
        verified on chain (day-1 probe A). If signing is refused, you will
        see that here in plain words and nothing else breaks.
      </p>
      <dl className="rk-status__grid">
        <div>
          <dt>Record text</dt>
          <dd data-testid="record-text"><code className="rk-mono">{recordText}</code></dd>
        </div>
        <div>
          <dt>New key hash</dt>
          <dd data-testid="record-key-hash"><code className="rk-mono">{pubkeyHash}</code></dd>
        </div>
      </dl>

      <WalletConnect
        recordMode
        onDisconnected={() => {
          setConnectedBech32(null);
          setNative(null);
        }}
        onNativeProvider={(provider) => {
          setNative(provider);
          if (!provider) setConnectedBech32(null);
        }}
        onBech32Connected={(bech32) => setConnectedBech32(bech32)}
      />

      {error && (
        <p className="rk-wallet__error" role="alert" data-testid="record-error">
          {probeGated ? PROBE_GATED_MESSAGE : error}
        </p>
      )}

      {phase === 'done' && txHash && (
        <p data-testid="record-success">
          Recorded on chain:{' '}
          <a href={`${EXPLORER_TX}${txHash}`} target="_blank" rel="noreferrer">
            tx {txHash.slice(0, 10)}…{txHash.slice(-6)}
          </a>
          . The registry counter goes up by one for this account.
        </p>
      )}

      {signature && phase !== 'done' && (
        <p>
          Signed. Signature (4,627 bytes):{' '}
          <code className="rk-mono" data-testid="record-signature">
            {signature.slice(0, 18)}…{signature.slice(-6)}
          </code>{' '}
          <button type="button" className="rk-linklike" onClick={copySignature}>
            {copied ? 'Copied' : 'Copy full signature'}
          </button>
        </p>
      )}

      {phase !== 'done' && (
        <button
          type="button"
          className="rk-btn rk-btn--primary"
          data-testid="record-button"
          onClick={handleRecord}
          disabled={busy || !native}
        >
          <span>
            {phase === 'signing'
              ? 'Waiting for QoreX to sign…'
              : phase === 'submitting'
                ? 'Submitting the record…'
                : 'Sign the record with QoreX'}
          </span>
        </button>
      )}
      {!native && phase !== 'done' && (
        <p className="rk-note">Connect QoreX above to enable signing.</p>
      )}
    </section>
  );
}
