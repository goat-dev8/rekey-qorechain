import { useEffect, useMemo, useState } from 'react';
import { EXPLORER_TX } from '../config';
import {
  SIGN_ARBITRARY_REFUSED_MESSAGE,
  buildRecordText,
  fetchRelayerHealthDetail,
  isSignArbitraryNotSupported,
  pubkeyHashOf,
  signatureToHex,
  submitRecord,
  translateSignArbitraryError,
  type RelayerLiveness,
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
 * Signing is VERIFIED LIVE (day-1 probe A, 29 Nov 2026): a native
 * QoreX account produced a 4,627-byte ML-DSA-87 signature and the chain
 * verified it with pqcVerify (tx B181F4AC8…). A refusal ("signArbitrary
 * not yet supported") means an outdated QoreX build and shows the
 * update message; the rest of the page keeps working. QoreX returns a
 * hybrid signature and the page uses its 4,627-byte post-quantum part
 * (`pq.signature`) — never the top-level `signature` field, which is
 * the 64-byte classical signature. A coin-60 account signs the same
 * way once its ML-DSA-87 key is registered (verified live the same
 * day), so no account is refused for being coin-60. A wrong wallet's
 * signature simply fails on chain (pqcVerify), so the UI match check
 * below is a courtesy — the contract is the authority.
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
  const [signRefused, setSignRefused] = useState(false);
  const [copied, setCopied] = useState(false);
  // Relayer liveness (N-3, N-6 round 3): probed once on mount, with
  // the same retry the submit uses. Display only — signing never
  // depends on it, and a submit retries on its own even if this probe
  // says down. The probe hits the relayer DIRECTLY: the line may read
  // "live" only on a direct 200 — pass 3 caught it reading "live"
  // off the Vercel rewrite while direct probes were 502ing. A
  // proxy-only answer is shown honestly as such, never as "live".
  const [relayer, setRelayer] = useState<'checking' | RelayerLiveness>('checking');
  useEffect(() => {
    let cancelled = false;
    fetchRelayerHealthDetail()
      .then((liveness) => {
        if (!cancelled) setRelayer(liveness);
      })
      .catch(() => {
        if (!cancelled) setRelayer('down');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const connectedMatches =
    connectedBech32 !== null &&
    connectedBech32.toLowerCase() === bech32Address.toLowerCase();
  const busy = phase === 'signing' || phase === 'submitting';

  async function handleRecord() {
    setError(null);
    setSignRefused(false);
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
      if (isSignArbitraryNotSupported(err)) setSignRefused(true);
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
      <p className="rk-note" data-testid="record-signing-note">
        <strong>Verified live</strong> — QoreX signs this step. Day-1
        probe A (29 Nov 2026) produced a 4,627-byte ML-DSA-87 signature
        from a QoreX account and the chain verified it with
        pqcVerify (tx B181F4AC8…). QoreX returns a hybrid signature and
        this page uses its 4,627-byte post-quantum part; the record only
        counts if the chain verifies that signature against this
        account&rsquo;s proven key.
      </p>
      <p className="rk-note" data-testid="relayer-status">
        {relayer === 'checking'
          ? 'Checking the record relayer…'
          : relayer === 'live'
            ? 'Record relayer live — it answers /health directly.'
            : relayer === 'proxy-only'
              ? 'Record relayer reachable via the site proxy, but the direct check is failing — submitting may still work, and it retries automatically.'
              : 'The record relayer did not answer (it may be waking up). Signing still works — submitting retries automatically, and your signature stays valid if the relayer is down.'}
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
          {signRefused ? SIGN_ARBITRARY_REFUSED_MESSAGE : error}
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
