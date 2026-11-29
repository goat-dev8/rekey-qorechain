import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { EXPLORER_TX, GATE_REJECT_REASON, KEY_BYTES_LEN, ROTATION_GAS_USED, ROTATION_HEIGHT, ROTATION_TX, SAMPLE_BECH32 } from '../config';
import { addressSchema, hexToBech32, toHexAddress } from '../lib/address';
import { readAccountExtras, readBlockNumber, readKeyStatus, readPopGate } from '../lib/chain';
import snapshot from '../data/snapshot.json';
import { Tag } from './bits';
import { RecordPanel } from './RecordPanel';

// Snapshot typing (committed fallback — never 0/NaN while the API is cold).
const SNAP = snapshot as unknown as {
  capturedAt: string;
  sampleAccount: { hex: string; bech32: string; registered: boolean; possessionProven: boolean; algorithmId: number; pubkeyLength: number };
};

/**
 * The status check. Reads pqcKeyStatus live from evm-testnet, REST extras
 * through /rest/*, and the PopGate demo. No key input anywhere in this
 * component — only an address. No wallet is needed: a visitor pastes an
 * address and reads. The QoreX connect lives only in RecordPanel, shown
 * below for a LIVE proven status, for the owner to record the upgrade.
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
  // `registered` comes from the snapshot's own field — the old code reused
  // possessionProven for it, which is a different value.
  const shown = live ?? (isSample && statusQ.isError
    ? { registered: SNAP.sampleAccount.registered, algorithmId: SNAP.sampleAccount.algorithmId, pubkey: new Uint8Array(SNAP.sampleAccount.pubkeyLength), possessionProven: SNAP.sampleAccount.possessionProven }
    : null);
  const source: 'live' | 'snapshot' | null = live ? 'live' : shown ? 'snapshot' : null;
  const proven = shown ? shown.registered && shown.algorithmId === 1 && shown.possessionProven && shown.pubkey.length === KEY_BYTES_LEN : null;
  const gateLive = gateQ.data ?? null;
  const inputRef = useRef<HTMLInputElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(input);
    // Focus management: on a failed submit, move focus to the field that
    // needs fixing so keyboard users land on the error.
    if (!addressSchema.safeParse(input.trim()).success) inputRef.current?.focus();
  }

  return (
    <div className="rk-statuscheck" data-testid="status-check">
      <form onSubmit={submit} className="rk-check__form">
        <label htmlFor="rk-addr">Paste an address</label>
        <div className="rk-check__row">
          <input
            id="rk-addr"
            ref={inputRef}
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
                {gateLive !== null && (
                  <p data-testid="popgate-verdict">{gateLive ? 'Gate accepts this account.' : `Gate refuses: “${GATE_REJECT_REASON}”.`}</p>
                )}
                {gateLive === null && !gateQ.isError && <p>Reading the gate…</p>}
                {gateQ.isError && <p>The gate read failed — the four values above are the chain read; try again.</p>}
              </div>

              {/* The rotation record belongs to the sample account only —
                  the old note showed it for any proven account. */}
              {!compact && isSample && proven === true && (
                <p className="rk-note">
                  This account already proves possession. Rotation record:{' '}
                  <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">tx {ROTATION_TX.slice(0, 8)}…{ROTATION_TX.slice(-6)}</a>, height {ROTATION_HEIGHT.toLocaleString('en-US')}, gas {ROTATION_GAS_USED.toLocaleString('en-US')}.
                </p>
              )}

              {/* "Record it" — owner only, LIVE proven status only. The
                  snapshot fallback key is zeros, not a real key, so no
                  record panel is ever shown for it. */}
              {!compact && proven === true && source === 'live' && hex && bech32 && (
                <RecordPanel hexAddress={hex} bech32Address={bech32} pubkey={shown.pubkey} />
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
          management from a website. Whether QoreX has such a rotate screen
          is <strong>unconfirmed</strong> — no probe has checked it; do not
          assume it exists.
        </li>
        <li>
          <strong>Or with the companion CLI</strong> (local, your device only):
          <pre className="rk-code">{`npx @qorechain/rekey-cli --address qor1…\nrekey upgrade <address> --old-key ./old-key.json --new-key-out ./new-key.json`}</pre>
          The CLI writes the new secret to a 0600 file before sending anything,
          and prints the rotation tx hash. It never sends a secret anywhere.
        </li>
      </ol>
      <p className="rk-warn" role="note">
        Rotation closes any open EVM window and deletes any EIP-7702 consent.
        Re-open the window and re-grant consent after rotating. If the old key is
        lost, the account cannot be upgraded by anyone.
      </p>
      <p className="rk-note">
        Registry: recorded on chain by RekeyRegistry — the counter above reads it live.
      </p>
    </div>
  );
}
