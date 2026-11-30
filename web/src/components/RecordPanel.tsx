import { useEffect, useMemo, useState } from 'react';
import { EXPLORER_TX } from '../config';
import {
  SIGN_ARBITRARY_REFUSED_MESSAGE,
  STALE_SIGNER_MESSAGE,
  buildRecordText,
  fetchRelayerHealthDetail,
  isSignArbitraryNotSupported,
  pubkeyHashOf,
  signatureToHex,
  submitUnsignedRecord,
  submitVerifiedRecord,
  translateSignArbitraryError,
  type RelayerLiveness,
} from '../lib/record';
import { requestSignArbitrary, type QorexNativeProvider } from '../lib/wallet';
import { FactRows, State } from './bits';
import { WalletConnect } from './WalletConnect';

type Phase = 'idle' | 'signing' | 'submitting' | 'done';

/**
 * "Record it" — shown only after a LIVE proven status.
 * The usual path: the owner connects QoreX (native lane), QoreX signs
 * the record text with the account's ML-DSA-87 key, and the relayer
 * submits it to RekeyRegistry.recordWithSignature, which verifies on
 * chain that the key is proven now AND that it signed. The relayer can
 * censor but never forge; the owner pays nothing. Signing was verified
 * live (day-1 probe A, 29 Nov 2026): a 4,627-byte ML-DSA-87 signature,
 * chain-verified with pqcVerify (tx B181F4AC8…).
 * The fallback path records without a signature (offered only after a
 * stale-signer refusal): the chain only checks that the current key is
 * proven, so it proves the key is proven, not that the requester holds
 * it — anyone can record any proven account. Proven live 30 Nov 2026:
 * unsigned record tx 0x2cd87f2a…, counter 8 → 9.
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
  // Stale-signer escape hatch (R2, 29 Nov 2026): the client-side gate
  // refused a signature QoreX made with the pre-rotation key. The
  // signed path cannot work from this wallet until QoreX catches up,
  // so the panel offers the unsigned record() instead — shown only
  // in this error context, never on the happy path.
  const [staleSigner, setStaleSigner] = useState(false);
  const [unsignedPhase, setUnsignedPhase] = useState<'idle' | 'submitting'>('idle');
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
    setStaleSigner(false);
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
      // Client-side gate (stale-signer finding, R2 29 Nov 2026): the
      // signature is verified against the current proven key BEFORE
      // any POST. A signature QoreX made with the pre-rotation key
      // fails here with a plain message and never reaches the relayer;
      // a matching signature submits exactly as before.
      const { txHash: hash } = await submitVerifiedRecord({
        account: hexAddress,
        data: recordText,
        signature: sigHex,
        pubkey,
      });
      setTxHash(hash);
      setPhase('done');
    } catch (err) {
      setPhase('idle');
      // The gate refused a stale-signer signature: surface the escape
      // hatch below the error instead of leaving the user stuck.
      if (err instanceof Error && err.message === STALE_SIGNER_MESSAGE) {
        setStaleSigner(true);
      }
      setError(err instanceof Error ? err.message : 'The relayer could not submit the record.');
    }
  }

  async function handleUnsignedRecord() {
    // The unsigned path needs no wallet and no signature: the
    // contract's record() only checks that the current key is proven,
    // and the relayer submits it from its own key. No connected-account
    // check here — the stale-signer error that reveals this button
    // already implies a connected, matching wallet, and anyone may
    // record any proven account.
    setError(null);
    setUnsignedPhase('submitting');
    try {
      const { txHash: hash } = await submitUnsignedRecord({ account: hexAddress });
      setUnsignedPhase('idle');
      setTxHash(hash);
      setPhase('done');
    } catch (err) {
      setUnsignedPhase('idle');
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
      <h4>Record it</h4>
      <p>
        If this account is yours, record the upgrade. Normally QoreX signs the text below
        with your post-quantum key, and the registry counts it once the chain verifies
        that signature. If signing cannot work — for example after a rotation — this panel
        offers recording without a signature instead: then the chain only checks that the
        key is proven. That proves the key is proven, not that you hold it. You pay nothing.
      </p>
      <FactRows
        rows={[
          {
            label: 'Signing',
            value: (
              <>
                Verified live 29 Nov 2026 — QoreX signed with a 4,627-byte ML-DSA-87 signature,
                chain-verified with pqcVerify (tx B181F4AC8…)
              </>
            ),
            valueTestid: 'record-signing-note',
            chip: <State tone="good">Verified live</State>,
          },
          {
            label: 'Record relayer',
            value: relayer === 'checking'
              ? 'Checking…'
              : relayer === 'live'
                ? 'Answers /health directly'
                : relayer === 'proxy-only'
                  ? 'Reachable via the site proxy; the direct check is failing — submitting retries automatically'
                  : 'Did not answer (may be waking up) — signing still works, submitting retries automatically',
            testid: 'relayer-status',
            chip: relayer === 'checking'
              ? <State tone="muted">Checking</State>
              : relayer === 'live'
                ? <State tone="good">Live</State>
                : relayer === 'proxy-only'
                  ? <State tone="muted">Proxy only</State>
                  : <State tone="bad">Down</State>,
          },
          {
            label: 'Record text',
            value: <code className="rk-mono">{recordText}</code>,
            valueTestid: 'record-text',
          },
        ]}
      />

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

      {/* Stale-signer escape hatch: shown only after the gate refused
          a pre-rotation signature. The unsigned path records the same
          upgrade — the chain only checks that the current key is
          proven — but it proves the key is proven, not that the
          requester holds it: anyone can record any proven account. */}
      {staleSigner && phase !== 'done' && (
        <div data-testid="record-unsigned-fallback">
          <p className="rk-note">
            The signed path cannot work from this wallet right now — the signature will keep
            coming from the key before your rotation. The unsigned path records the same
            upgrade, and needs no signature: the chain only checks that your current key is
            proven. It proves the key is proven, not that you hold it.
          </p>
          <button
            type="button"
            className="rk-btn"
            data-testid="record-unsigned-button"
            onClick={handleUnsignedRecord}
            disabled={unsignedPhase === 'submitting'}
          >
            <span>
              {unsignedPhase === 'submitting'
                ? 'Submitting the unsigned record…'
                : 'Record without a signature instead'}
            </span>
          </button>
        </div>
      )}

      {phase === 'done' && txHash && (
        <p data-testid="record-success">
          Recorded on chain —{' '}
          <a href={`${EXPLORER_TX}${txHash}`} target="_blank" rel="noreferrer">
            tx {txHash.slice(0, 10)}…{txHash.slice(-6)}
          </a>{' '}
          · the registry counter goes up by one for this account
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
          className={native ? 'rk-btn rk-btn--primary' : 'rk-btn'}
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

      {/* Pre-problem guidance, shown only while nothing has been
          recorded yet: the order matters — record BEFORE rotating, or
          the signed path hits the stale signer (see above). */}
      {phase === 'idle' && !error && (
        <p className="rk-note" data-testid="record-rotate-tip">
          Tip — record before you rotate: after a rotation in QoreX, signing keeps using the
          old key for a while, and a signed record will be refused until QoreX catches up.
          If that happens, this panel offers the unsigned path instead.
        </p>
      )}
    </section>
  );
}
