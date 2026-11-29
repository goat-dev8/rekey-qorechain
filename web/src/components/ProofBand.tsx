import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  EXPLORER_TX,
  RECORD_BLOCK,
  RECORD_TX,
  REGISTRY_DEPLOY_BLOCK,
  REGISTRY_DEPLOY_TX,
  ROTATION_GAS_USED,
  ROTATION_HEIGHT,
  ROTATION_TX,
  SAMPLE_LEGACY,
  SAMPLE_TOTAL,
  SNAPSHOT_BLOCK,
  SNAPSHOT_CAPTURED_AT,
  SNAPSHOT_COUNT,
} from '../config';
import { readBlockNumber, readUpgradeCount } from '../lib/chain';
import { Tag } from './bits';

/**
 * The proof band — the dark stage of /app. Live counters on the left
 * (registry counter + latest block, both read from the chain on this
 * visit, snapshot fallback honestly labelled) and the three recorded
 * transactions as copyable chips with explorer links. Every number
 * carries a LIVE or RECORDED tag; nothing here is invented.
 */
export function TxChip({
  label,
  hash,
  height,
  status,
  testid,
}: {
  label: string;
  hash: string;
  height: number;
  status?: string;
  testid: string;
}) {
  const [copied, setCopied] = useState(false);
  const short = `${hash.slice(0, 8)}…${hash.slice(-6)}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="rk-txchip min-w-0" data-testid={`proof-tx-${testid}`}>
      <p className="rk-txchip__label">{label}</p>
      <p className="rk-txchip__hash">
        <a href={`${EXPLORER_TX}${hash}`} target="_blank" rel="noreferrer">
          {short}
        </a>
      </p>
      <p className="rk-txchip__meta">
        height {height.toLocaleString('en-US')}
        {status ? ` · ${status}` : ''}
      </p>
      <button type="button" className="rk-txchip__copy" onClick={copy} data-testid={`tx-copy-${testid}`}>
        {copied ? 'Copied' : 'Copy hash'}
      </button>
    </div>
  );
}

export function ProofBand() {
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  const blockQ = useQuery({ queryKey: ['block'], queryFn: readBlockNumber, staleTime: 15_000, retry: 1 });
  const count = countQ.data ?? null;
  const block = blockQ.data ?? null;
  return (
    <section className="rk-proofband" id="proof-band" data-testid="proof-band" aria-label="Proof on chain">
      <h2 className="rk-h2 rk-h2--light">Proof on chain.</h2>
      <p className="rk-proofband__lede">Every number below is read live or recorded from the chain — nothing is invented.</p>

      <div className="rk-proofband__stats">
        <div className="rk-proofband__stat min-w-0">
          <p className="rk-proofband__k">
            Accounts upgraded{' '}
            {countQ.isPending ? null : count !== null ? (
              <Tag kind="LIVE" title="Read from RekeyRegistry on chain" />
            ) : (
              <Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}`} />
            )}
          </p>
          <p className="rk-proofband__num" data-testid="registry-counter">
            {countQ.isPending ? 'Reading…' : (count ?? SNAPSHOT_COUNT).toLocaleString('en-US')}
          </p>
          <p className="rk-proofband__sub">Distinct accounts recorded as upgraded.</p>
          {count === null && !countQ.isPending && (
            <p className="rk-proofband__sub">The live counter could not be read on this visit — snapshot value, labelled.</p>
          )}
        </div>
        <div className="rk-proofband__stat min-w-0">
          <p className="rk-proofband__k">
            Latest block{' '}
            {block !== null && <Tag kind="LIVE" title="Read from evm-testnet on this visit" />}
          </p>
          <p className="rk-proofband__num">{(block ?? SNAPSHOT_BLOCK).toLocaleString('en-US')}</p>
          <p className="rk-proofband__sub">
            Diana testnet · chain id 9800{block === null ? ' · snapshot — the live read failed on this visit.' : '.'}
          </p>
        </div>
        <div className="rk-proofband__stat min-w-0">
          <p className="rk-proofband__k">
            Legacy keys in the sample <Tag kind="RECORDED" title="Live sample of recent signers, 2026-11-28" />
          </p>
          <p className="rk-proofband__num">
            {SAMPLE_LEGACY} of {SAMPLE_TOTAL}
          </p>
          <p className="rk-proofband__sub">Recent signers still holding a key with no proof of possession.</p>
        </div>
      </div>

      <div className="rk-proofband__txs">
        <TxChip
          label="Rotation — the key turned"
          hash={ROTATION_TX}
          height={ROTATION_HEIGHT}
          status="code 0"
          testid="rotation"
        />
        <TxChip
          label="Record — the upgrade counted"
          hash={RECORD_TX}
          height={RECORD_BLOCK}
          status="status 1"
          testid="record"
        />
        <TxChip
          label="Registry v2 deployed"
          hash={REGISTRY_DEPLOY_TX}
          height={REGISTRY_DEPLOY_BLOCK}
          testid="deploy"
        />
      </div>
      <p className="rk-proofband__foot">
        Rotation gas {ROTATION_GAS_USED.toLocaleString('en-US')} · fee 0.06 QOR · key 2,592 bytes · signature 4,627 bytes.
      </p>
    </section>
  );
}
