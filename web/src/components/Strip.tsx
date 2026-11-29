import { useQuery } from '@tanstack/react-query';
import { KEY_BYTES_LEN, SAMPLE_LEGACY, SAMPLE_TOTAL, SIG_BYTES_LEN, SNAPSHOT_CAPTURED_AT, SNAPSHOT_COUNT } from '../config';
import { readUpgradeCount } from '../lib/chain';
import { Count, Tag } from './bits';

/**
 * The numbers strip — one narrow horizontal row of real numbers, not
 * cards. Every number comes from config.ts (single source of truth) or
 * from the live registry counter (same ['upgradeCount'] query key as the
 * timeline and the proof wall, so one chain read serves all three). Each
 * number counts up once 60% in view and carries its LIVE/RECORDED tag.
 */
export function Strip() {
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  const count = countQ.data ?? null;
  return (
    <section className="rk-strip" aria-label="The numbers" data-testid="strip">
      <div className="rk-wrap rk-strip__row">
        <div className="rk-strip__item" data-testid="strip-legacy">
          <p className="rk-strip__num"><Count to={SAMPLE_LEGACY} /> of <Count to={SAMPLE_TOTAL} /></p>
          <p>legacy keys unproven in the sample</p>
          <p className="rk-strip__tag"><Tag kind="RECORDED" title="Live sample of recent signers, 2026-11-28" /></p>
        </div>
        <div className="rk-strip__item" data-testid="strip-bytes">
          <p className="rk-strip__num"><Count to={KEY_BYTES_LEN} /></p>
          <p>bytes · the ML-DSA-87 public key</p>
          <p className="rk-strip__tag"><Tag kind="RECORDED" title="The proven key is exactly 2,592 bytes" /></p>
        </div>
        <div className="rk-strip__item" data-testid="strip-sig">
          <p className="rk-strip__num"><Count to={SIG_BYTES_LEN} /></p>
          <p>bytes · each rotation signature</p>
          <p className="rk-strip__tag"><Tag kind="RECORDED" title="Both signatures in the rotation tx are 4,627 bytes" /></p>
        </div>
        <div className="rk-strip__item" data-testid="strip-counter">
          {countQ.isPending ? (
            <>
              <p className="rk-strip__num">Reading…</p>
              <p>accounts upgraded</p>
            </>
          ) : count !== null ? (
            <>
              <p className="rk-strip__num"><Count to={count} /></p>
              <p>account{count === 1 ? '' : 's'} upgraded</p>
              <p className="rk-strip__tag"><Tag kind="LIVE" title="Read from RekeyRegistry on chain" /></p>
            </>
          ) : (
            <>
              <p className="rk-strip__num"><Count to={SNAPSHOT_COUNT} /></p>
              <p>account{SNAPSHOT_COUNT === 1 ? '' : 's'} upgraded</p>
              <p className="rk-strip__tag"><Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}`} /></p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
