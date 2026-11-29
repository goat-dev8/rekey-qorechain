import { useEffect, useRef, useState } from 'react';
import { useScroll } from 'framer-motion';

interface Props {
  bytes: Uint8Array;
  label: string;
  /** Scroll-scrubbed row reveal (0..1): only the top ceil(v * ROWS) rows are
   *  drawn. The dark stage passes its scroll progress mapped to 0.25..1 so
   *  the field is never blank. Omitted = fully revealed. */
  reveal?: ReturnType<typeof useScroll>['scrollYProgress'];
  /** Dark variant: paper cells on the full-bleed dark stage (no card). */
  dark?: boolean;
}

/**
 * ByteField — the true object: 2,592 real ML-DSA-87 public-key bytes drawn
 * as a grid of cells. Hover inspects exact byte hex. Settles to a cached
 * offscreen bitmap at idle. On the dark stage the same bytes are paper
 * cells on #12110E, full-bleed.
 */
export function ByteField({ bytes, label, reveal, dark }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [probe, setProbe] = useState<{ i: number; hex: string; x: number; y: number } | null>(null);
  const hoverRef = useRef(-1);

  useEffect(() => {
    const cv = cvRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const touch = matchMedia('(pointer: coarse)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
    const COLS = 72;
    const ROWS = Math.ceil(bytes.length / COLS); // 36 rows for 2,592 bytes
    let W = 0, H = 0, raf = 0, visible = true, last = 0, t0 = performance.now();
    let settled: HTMLCanvasElement | null = null;
    // One reused offscreen canvas for the settled bitmap (the old code
    // created a fresh canvas inside every draw call).
    let cacheCv: HTMLCanvasElement | null = null;
    const CELL = 9, GAP = 2, STEP = CELL + GAP;
    // Scroll-scrubbed row reveal: a change invalidates the settled bitmap
    // and repaints (the draw loop is restarted by kick if it went idle).
    let revealV = 1;
    let unsubReveal: (() => void) | undefined;
    if (reveal) {
      revealV = reveal.get();
      unsubReveal = reveal.on('change', (v) => { revealV = v; settled = null; kick(); });
    }

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      W = r.width; H = ROWS * STEP + 4;
      // Bitmap size only — the display size comes from CSS (width: 100%),
      // so the canvas can never feed its own width back into the grid track.
      // The old code set cv.style.width from W, which blew the hero grid to
      // 2199px, squeezed the text column to 231px, and left the field blank:
      // resetting cv.width clears the bitmap while the idle loop was stopped.
      cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      settled = null;
      if (still) { draw(1, -1, true); return; }
      kick(); // repaint: the width reset cleared the bitmap
    };

    function cellXY(i: number) {
      const cx = (i % COLS) * STEP + STEP / 2;
      const cy = Math.floor(i / COLS) * STEP + STEP / 2;
      return { cx, cy };
    }

    function draw(progress: number, hover: number, force = false) {
      // Only cache the bitmap when the field is fully revealed; a partial
      // reveal must repaint on every scroll step, never serve a stale cache.
      const useCache = progress >= 1 && hover < 0 && revealV >= 1;
      if (settled && useCache && !force) {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(settled, 0, 0, W, H);
        return;
      }
      const cx0 = W / 2, cy0 = H / 2;
      let target = ctx;
      if (useCache) {
        if (!cacheCv) cacheCv = document.createElement('canvas');
        if (cacheCv.width !== Math.round(W * dpr) || cacheCv.height !== Math.round(H * dpr)) {
          cacheCv.width = Math.round(W * dpr); cacheCv.height = Math.round(H * dpr);
        }
        target = cacheCv.getContext('2d')!;
        target.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      // Clear the actual target: the main canvas, or the reused offscreen
      // (redrawing semi-transparent cells on top would darken them).
      target.clearRect(0, 0, W, H);
      const visibleRows = Math.ceil(revealV * ROWS);
      for (let i = 0; i < bytes.length; i++) {
        if (Math.floor(i / COLS) >= visibleRows) continue;
        const { cx, cy } = cellXY(i);
        const v = bytes[i];
        const ang = Math.atan2(cy - cy0, cx - cx0);
        const dist = Math.hypot(cx - cx0, cy - cy0);
        const fly = (1 - progress) * (60 + dist * 0.35);
        const x = cx + Math.cos(ang) * fly;
        const y = cy + Math.sin(ang) * fly;
        const isHover = i === hover;
        const alpha = 0.25 + (v / 255) * 0.65;
        target.fillStyle = isHover
          ? '#B7791F'
          : dark
            ? `rgba(245,241,230,${alpha.toFixed(3)})`
            : `rgba(22,21,19,${alpha.toFixed(3)})`;
        const s = isHover ? CELL + 3 : CELL;
        target.globalAlpha = progress < 1 ? progress : 1;
        target.fillRect(x - s / 2, y - s / 2, s, s);
      }
      target.globalAlpha = 1;
      if (useCache && cacheCv) { settled = cacheCv; ctx.drawImage(cacheCv, 0, 0, W, H); }
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (touch && now - last < 33) return;
      last = now;
      const p = Math.min(1, (now - t0) / 900);
      draw(still ? 1 : p, hoverRef.current);
      if (still || (p >= 1 && hoverRef.current < 0)) {
        // Idle: stop the loop; hover/scroll restarts it.
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const kick = () => { if (!raf) { t0 = performance.now() - 900; raf = requestAnimationFrame(loop); } };
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const col = Math.floor(x / STEP), row = Math.floor(y / STEP);
      const i = row * COLS + col;
      if (col < 0 || col >= COLS || row < 0 || row >= ROWS || i >= bytes.length) {
        if (hoverRef.current !== -1) { hoverRef.current = -1; setProbe(null); kick(); }
        return;
      }
      if (hoverRef.current !== i) {
        hoverRef.current = i;
        setProbe({ i, hex: bytes[i].toString(16).padStart(2, '0'), x, y });
        settled = null;
        kick();
      }
    };
    const onLeave = () => { hoverRef.current = -1; setProbe(null); settled = null; kick(); };

    const ro = new ResizeObserver(resize); ro.observe(wrap); resize();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }); io.observe(cv);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerleave', onLeave);
    if (!still) raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      unsubReveal?.();
      cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerleave', onLeave);
    };
  }, [bytes, reveal]);

  return (
    <div ref={wrapRef} className={`rk-bytefield${dark ? ' rk-bytefield--dark' : ''}`} data-testid="bytefield" aria-label={label}>
      <canvas ref={cvRef} />
      {probe && (
        <div className="rk-bytefield__probe" style={{ left: probe.x + 12, top: probe.y - 10 }}>
          byte #{probe.i} · 0x{probe.hex}
        </div>
      )}
      <p className="rk-bytefield__cap">{label}</p>
    </div>
  );
}
