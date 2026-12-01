import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { EXPLORER_TX, GATE_REJECT_REASON, KEY_BYTES_LEN, ROTATION_GAS_USED, ROTATION_HEIGHT, ROTATION_TX, SAMPLE_BECH32 } from '../config';
import { addressSchema, hexToBech32, toHexAddress } from '../lib/address';
import { readAccountExtras, readBlockNumber, readKeyStatus, readPopGate } from '../lib/chain';
import snapshot from '../data/snapshot.json';
import { FactRows, State, Tag } from './bits';
import { RecordPanel } from './RecordPanel';
import type { FlowInput } from './flow';

/** The verdict key: whole and brass when the key is proven, grey and
 *  split at the shaft when it is legacy. Purely presentational — the
 *  verdict sentence next to it carries the meaning. */
function KeyMark({ proven }: { proven: boolean | null }) {
  if (proven === null) return null;
  return (
    <svg className={`rk-keymark ${proven ? 'rk-keymark--proven' : 'rk-keymark--legacy'}`} viewBox="0 0 120 44" aria-hidden focusable="false">
      <circle cx="22" cy="22" r="13" fill="none" stroke="currentColor" strokeWidth="4" />
      <line x1="35" y1="22" x2="108" y2="22" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      {proven ? (
        <>
          <line x1="88" y1="22" x2="88" y2="34" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          <line x1="102" y1="22" x2="102" y2="34" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="66" y1="14" x2="74" y2="30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <line x1="88" y1="22" x2="88" y2="34" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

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
export function StatusCheck({ initialAddress = '', compact = false, onFlowState }: { initialAddress?: string; compact?: boolean; onFlowState?: (s: FlowInput) => void }) {
  const [input, setInput] = useState(initialAddress);
  const [submitted, setSubmitted] = useState(initialAddress);
  const [emptyError, setEmptyError] = useState(false);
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

  // Report the check's real state up to the page so the flow stepper
  // above reads from the same truth as this card — never a second copy.
  const hasShown = shown !== null;
  useEffect(() => {
    onFlowState?.({ checked: valid, reading: valid && statusQ.isPending, proven, hasStatus: hasShown, registered: shown ? shown.registered : null });
  }, [valid, statusQ.isPending, proven, hasShown, shown, onFlowState]);

  function submit(e: FormEvent) {
    e.preventDefault();
    // An empty submit used to do nothing at all, silently — while a
    // malformed address showed a validation message. Empty gets the
    // same treatment: a message, and focus back on the field.
    if (!input.trim()) {
      setEmptyError(true);
      inputRef.current?.focus();
      return;
    }
    setEmptyError(false);
    setSubmitted(input);
    // Focus management: on a failed submit, move focus to the field that
    // needs fixing so keyboard users land on the error.
    if (!addressSchema.safeParse(input.trim()).success) inputRef.current?.focus();
  }

  return (
    <div className="rk-statuscheck" id="check" data-testid="status-check">
      <form onSubmit={submit} className="rk-check__form">
        <label htmlFor="rk-addr">Paste an address</label>
        <div className="rk-check__row">
          <input
            id="rk-addr"
            ref={inputRef}
            data-testid="address-input"
            value={input}
            onChange={(e) => { setInput(e.target.value); setEmptyError(false); }}
            placeholder="0x… or qor1…"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
          />
          <button type="submit" className="rk-btn rk-btn--primary" data-testid="check-button"><span>Check the key</span></button>
        </div>
        <p className="rk-check__hint">
          Only a public address — no key or secret.{' '}
          <button type="button" className="rk-linklike" onClick={() => { setInput(SAMPLE_BECH32); setSubmitted(SAMPLE_BECH32); }}>
            Try the sample account
          </button>
        </p>
        {emptyError && (
          <p className="rk-check__error" role="alert">Paste an address first — a 0x… or qor1… address.</p>
        )}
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
              Chain read failed ({statusQ.error instanceof Error ? statusQ.error.message : 'network error'}).
              The snapshot below covers the sample account only.
            </p>
          )}

          {shown && (
            <>
              <FactRows
                rows={[
                  {
                    label: 'Registered',
                    value: String(shown.registered),
                    valueTestid: 'status-registered',
                    chip: shown.registered ? <State tone="good">On chain</State> : <State tone="bad">Not on chain</State>,
                  },
                  {
                    label: 'Algorithm',
                    value: <>{shown.algorithmId} {shown.algorithmId === 1 ? '(ML-DSA-87)' : ''}</>,
                    valueTestid: 'status-algorithm',
                    chip: shown.algorithmId === 1 ? <State tone="good">Post-quantum</State> : <State tone="muted">Legacy</State>,
                  },
                  {
                    label: 'Public key length',
                    value: `${shown.pubkey.length} bytes`,
                    valueTestid: 'status-pubkey-len',
                    chip: shown.pubkey.length === KEY_BYTES_LEN ? <State tone="good">Correct length</State> : <State tone="bad">Wrong length</State>,
                  },
                  {
                    label: 'Possession proven',
                    value: String(shown.possessionProven),
                    valueTestid: 'status-proven',
                    chip: proven ? <State tone="good">Proven</State> : <State tone="bad">Not proven</State>,
                  },
                ]}
              />
              <div className="rk-status__verdict-band">
                <KeyMark proven={proven} />
                <p className="rk-status__verdict" data-testid="status-verdict">
                  {proven === true && 'Proven key. PoP-gated apps accept this account.'}
                  {proven === false && shown.registered && 'Legacy key — registered without a proof of possession. PoP-gated apps refuse this account.'}
                  {proven === false && !shown.registered && 'No PQC key registered for this address.'}
                </p>
              </div>
              <p className="rk-note rk-status__source">
                <span>pqcKeyStatus · evm-testnet</span>
                {blockQ.data ? <span> · block {blockQ.data.toLocaleString('en-US')}</span> : ''}
                {bech32 ? <span className="rk-status__addr rk-mono">{bech32}</span> : ''}
              </p>

              <div className="rk-status__extras">
                <h4>Standing permissions the rotation would touch</h4>
                {extrasQ.isPending && <p>Reading grants, EVM window and 7702 consent…</p>}
                {extrasQ.isError && <p>REST extras unavailable right now. The four values above are the chain read.</p>}
                {extrasQ.data && (
                  <FactRows
                    rows={[
                      {
                        label: 'Authz grants',
                        value: String(extrasQ.data.grants),
                        chip: extrasQ.data.grants === 0 ? <State tone="muted">None</State> : <State tone="bad">{extrasQ.data.grants} open</State>,
                      },
                      {
                        label: 'EVM window',
                        value: extrasQ.data.evmWindowLive ? 'Open' : 'None',
                        chip: extrasQ.data.evmWindowLive ? <State tone="bad">Closes</State> : <State tone="muted">No change</State>,
                      },
                      {
                        label: 'EIP-7702 consent',
                        value: extrasQ.data.delegationConsentLive
                          ? `Present${extrasQ.data.delegationNonce ? ` (nonce ${extrasQ.data.delegationNonce})` : ''}`
                          : 'None',
                        chip: extrasQ.data.delegationConsentLive ? <State tone="bad">Deleted</State> : <State tone="muted">No change</State>,
                      },
                      ...(extrasQ.data.algorithmName
                        ? [{
                            label: 'Algorithm',
                            value: <>{extrasQ.data.algorithmName} · {extrasQ.data.keyType}</>,
                          }]
                        : []),
                    ]}
                  />
                )}
              </div>

              <div className="rk-status__gate" data-testid="popgate-demo">
                <h4>Gate demo</h4>
                {gateLive !== null && (
                  <FactRows
                    rows={[{
                      label: 'PopGate',
                      value: gateLive ? 'Gate accepts this account.' : `Gate refuses: “${GATE_REJECT_REASON}”.`,
                      valueTestid: 'popgate-verdict',
                      chip: gateLive ? <State tone="good">Accept</State> : <State tone="bad">Refuse</State>,
                    }]}
                  />
                )}
                {gateLive === null && !gateQ.isError && <p>Reading the gate…</p>}
                {gateQ.isError && <p>The gate read failed — the four values above are the chain read.</p>}
              </div>

              {/* The rotation record belongs to the sample account only. */}
              {!compact && isSample && proven === true && (
                <FactRows
                  rows={[{
                    label: 'Rotation tx',
                    value: (
                      <>
                        <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">tx {ROTATION_TX.slice(0, 8)}…{ROTATION_TX.slice(-6)}</a>
                        {' '}· height {ROTATION_HEIGHT.toLocaleString('en-US')} · gas {ROTATION_GAS_USED.toLocaleString('en-US')}
                      </>
                    ),
                    chip: <Tag kind="RECORDED" title="Cosmos tx, verified against the chain" />,
                  }]}
                />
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
      <h4>Two ways to rotate</h4>
      <p>Only the old key&rsquo;s holder can rotate — this page never asks for a secret.</p>
      <ol>
        <li>
          <strong>In QoreX:</strong> open the extension&rsquo;s home screen and tap{' '}
          <strong>&ldquo;Rotate post-quantum key&rdquo;</strong> — it replaces the account&rsquo;s
          ML-DSA-87 key with the next key derived from your recovery phrase
          (tap twice; the fee is shown). A website cannot open that screen
          for you.{' '}
          <a href="https://docs.qorechain.io/qorex/browser-extension/" target="_blank" rel="noreferrer">QoreX browser extension docs →</a>
        </li>
        <li>
          <strong>Or with the companion CLI</strong> (local, your device only — NOT PUBLISHED on npm yet, so install it from the repo):
          <pre className="rk-code">{`cd cli && npm install && npm run build\nnode dist/cli.js status <address>\nnode dist/cli.js upgrade <address> --old-key ./old-key.json --new-key-out ./new-key.json`}</pre>
          The CLI writes the new secret to a 0600 file first, prints the rotation tx hash, and never sends a secret anywhere.
        </li>
      </ol>
      <p className="rk-warn" role="note">
        Rotation closes any open EVM window and deletes any EIP-7702 consent.
        Re-open the window and re-grant consent after rotating. If the old key is
        lost, the account cannot be upgraded by anyone. QoreX also locks after a
        few idle minutes — unlock it before each step; unlocking can take ~30 seconds.
      </p>
    </div>
  );
}
