import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EXPLORER_TX, POPGATE_ADDRESS, REGISTRY_ADDRESS, ROTATION_TX, SAMPLE_BECH32 } from '../config';
import { addressSchema, hexToBech32, toHexAddress } from '../lib/address';
import { readAccountExtras, readBlockNumber, readKeyStatus, readPopGate } from '../lib/chain';
import snapshot from '../data/snapshot.json';
import { Tag } from './bits';

// Snapshot typing (committed fallback — never 0/NaN while the API is cold).
const SNAP = snapshot as unknown as {
  capturedAt: string;
  sampleAccount: { hex: string; bech32: string; possessionProven: boolean; algorithmId: number; pubkeyLength: number };
};

/**
 * The status check. Reads pqcKeyStatus live from evm-testnet, REST extras
 * through /rest/*, and the PopGate demo. No key input anywhere in this
 * component — only an address.
 */
export function StatusCheck({ initialAddress = '', compact = false }: { initialAddress?: string; compact?: boolean }) {
  const [input, setInput] = useState(initialAddress);
  const [submitted, setSubmitted] = useState(initialAddress);
  const parsed = addressSchema.safeParse(submitted.trim());
  const valid = parsed.success;
  const hex = valid ? toHexAddress(submitted.trim()) : null;
  const bech32 = hex ? hexToBech32(hex) : null;

  const statusQ = useQuery({
    queryKey: ['keyStatus', hex],
    queryFn: () => readKeyStatus(hex!),
    enabled: valid && !!hex,
    staleTime: 30_000,
    retry: 1,
  });
  const extrasQ = useQuery({
    queryKey: ['extras', bech32],
    queryFn: () => readAccountExtras(bech32!),
    enabled: valid && !!bech32,
    staleTime: 30_000,
    retry: 1,
  });
  const gateQ = useQuery({
    queryKey: ['popgate', hex],
    queryFn: () => readPopGate(hex!),
    enabled: valid && !!hex,
    staleTime: 30_000,
    retry: 1,
  });
  const blockQ = useQuery({ queryKey: ['block'], queryFn: readBlockNumber, staleTime: 15_000, retry: 1 });

  const live = statusQ.data?.status ?? null;
  const isSample = hex === SNAP.sampleAccount.hex;
  // Snapshot fallback for the sample account only, honestly labelled.
  const shown = live ?? (isSample && statusQ.isError
    ? { registered: SNAP.sampleAccount.possessionProven, algorithmId: SNAP.sampleAccount.algorithmId, pubkey: new Uint8Array(SNAP.sampleAccount.pubkeyLength), possessionProven: SNAP.sampleAccount.possessionProven }
    : null);
  const source: 'live' | 'snapshot' | null = live ? 'live' : shown ? 'snapshot' : null;
  const proven = shown ? shown.registered && shown.algorithmId === 1 && shown.possessionProven && shown.pubkey.length === 2592 : null;
  const gateLive = gateQ.data ?? null;

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(input);
  }

  return (
    <div className="rk-statuscheck" data-testid="status-check">
      <form onSubmit={submit} className="rk-check__form">
        <label htmlFor="rk-addr">Paste an address</label>
        <div className="rk-check__row">
          <input
            id="rk-addr"
            data-testid="address-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="0x… or qor1…"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
          />
          <button type="submit" className="rk-btn rk-btn--primary" data-testid="check-button"><span>Check the key</span></button>
        </div>
        <p className="rk-check__hint">
          No key or secret is ever asked for here — only a public address.{' '}
          <button type="button" className="rk-linklike" onClick={() => { setInput(SAMPLE_BECH32); setSubmitted(SAMPLE_BECH32); }}>
            Try the sample account
          </button>{' '}
          (the rotated one, tx 322794CE…).
        </p>
        {submitted && !valid && (
          <p className="rk-check__error" role="alert">{parsed.error?.issues[0]?.message ?? 'Invalid address.'}</p>
        )}
      </form>

      {valid && (
        <div className="rk-status" data-testid="status-result">
          <div className="rk-status__head">
            <h3>Key status</h3>
            {source === 'live' && <Tag kind="LIVE" title="Read from evm-testnet on this visit" />}
            {source === 'snapshot' && <Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAP.capturedAt}`} />}
            {statusQ.isPending && <span className="rk-status__loading">Reading from chain…</span>}
          </div>

          {statusQ.isError && !shown && (
            <p className="rk-status__error" role="alert">
              The chain read failed ({statusQ.error instanceof Error ? statusQ.error.message : 'network error'}).
              Showing the committed snapshot for the sample account only — paste the sample address to see it.
            </p>
          )}

          {shown && (
            <>
              <dl className="rk-status__grid">
                <div><dt>registered</dt><dd data-testid="status-registered">{String(shown.registered)}</dd></div>
                <div><dt>algorithmId</dt><dd data-testid="status-algorithm">{shown.algorithmId} {shown.algorithmId === 1 ? '(ML-DSA-87)' : ''}</dd></div>
                <div><dt>public key length</dt><dd data-testid="status-pubkey-len">{shown.pubkey.length} bytes</dd></div>
                <div className={proven ? 'is-good' : 'is-bad'}>
                  <dt>possessionProven</dt>
                  <dd data-testid="status-proven">{String(shown.possessionProven)}</dd>
                </div>
              </dl>
              <p className="rk-status__verdict" data-testid="status-verdict">
                {proven === true && 'Proven key. PoP-gated apps accept this account.'}
                {proven === false && shown.registered && 'Legacy key — registered without a proof of possession. PoP-gated apps refuse this account.'}
                {proven === false && !shown.registered && 'No PQC key registered for this address.'}
              </p>
              <p className="rk-note">
                Read from <code>pqcKeyStatus</code> on evm-testnet
                {blockQ.data ? <> · block {blockQ.data.toLocaleString('en-US')}</> : ''}
                {bech32 ? <> · <span className="rk-mono">{bech32}</span></> : ''}.
              </p>

              <div className="rk-status__extras">
                <h4>Standing permissions the rotation would touch</h4>
                {extrasQ.isPending && <p>Reading grants, EVM window and 7702 consent…</p>}
                {extrasQ.isError && <p>REST extras unavailable right now (proxy cold). The four values above are the chain read; the rest is in the snapshot.</p>}
                {extrasQ.data && (
                  <ul>
                    <li>Authz grants: <strong>{extrasQ.data.grants}</strong></li>
                    <li>EVM window: <strong>{extrasQ.data.evmWindowLive ? 'open — rotation will close it' : 'none open'}</strong></li>
                    <li>EIP-7702 consent: <strong>{extrasQ.data.delegationConsentLive ? 'present — rotation will delete it' : 'none'}{extrasQ.data.delegationNonce ? ` (nonce ${extrasQ.data.delegationNonce})` : ''}</strong></li>
                    {extrasQ.data.algorithmName && <li>Algorithm: <strong>{extrasQ.data.algorithmName}</strong> · key type <strong>{extrasQ.data.keyType}</strong></li>}
                  </ul>
                )}
              </div>

              <div className="rk-status__gate" data-testid="popgate-demo">
                <h4>Gate demo</h4>
                {POPGATE_ADDRESS === '' && (
                  <>
                    <p>
                      The PopGate contract is not deployed yet, so this demo is an{' '}
                      <Tag kind="ILLUSTRATION" title="Derived from the live pqcKeyStatus read above, not from a deployed gate contract" />{' '}
                      of what the gate will do: it reads the same four values and refuses unless
                      they are all proven.
                    </p>
                    <p data-testid="popgate-verdict">
                      {proven === true ? 'Gate would accept this account.' : proven === false ? 'Gate would refuse: “The key was registered without a proof of possession”.' : 'Gate has nothing to check yet.'}
                    </p>
                  </>
                )}
                {POPGATE_ADDRESS !== '' && gateLive !== null && (
                  <p data-testid="popgate-verdict">{gateLive ? 'Gate accepts this account.' : 'Gate refuses: “The key was registered without a proof of possession”.'}</p>
                )}
                {POPGATE_ADDRESS !== '' && gateLive === null && <p>Reading the gate…</p>}
              </div>

              {!compact && proven === true && (
                <p className="rk-note">
                  This account already proves possession. Rotation record:{' '}
                  <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">tx 322794CE…52492D</a>, height 10940416, gas 437,189.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function UpgradePanel() {
  return (
    <div className="rk-upgrade" data-testid="upgrade-panel">
      <h4>How to upgrade</h4>
      <p>
        Rotation is dual-signed by the old key and the new key, and the transaction
        is hybrid-signed by the old key. Only the holder of the old ML-DSA-87 secret
        can upgrade — no agent, delegate or website can do it for you, and this page
        never asks for a secret.
      </p>
      <ol>
        <li>
          <strong>In QoreX:</strong> open QoreX&rsquo;s own key screen and rotate the
          key there. A website cannot deep-link into it, and QoreX refuses key
          management from a website.
        </li>
        <li>
          <strong>Or with the companion CLI</strong> (local, your device only):
          <pre className="rk-code">{`rekey status <address>\nrekey upgrade <address> --old-key ./old-key.json`}</pre>
          The CLI writes the new secret to a 0600 file before sending anything,
          and prints the rotation tx hash.
        </li>
      </ol>
      <p className="rk-warn" role="note">
        Rotation closes any open EVM window and deletes any EIP-7702 consent.
        Re-open the window and re-grant consent after rotating. If the old key is
        lost, the account cannot be upgraded by anyone.
      </p>
      <p className="rk-note">
        Registry: {REGISTRY_ADDRESS === '' ? 'the RekeyRegistry contract is not deployed yet — the counter below stays honest and shows no number until it is.' : 'recorded on chain by RekeyRegistry.'}
      </p>
    </div>
  );
}
