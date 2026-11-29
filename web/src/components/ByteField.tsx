import { useEffect, useRef, useState } from 'react';
import { useScroll } from 'framer-motion';

interface Props {
  bytes: Uint8Array;
  label: string;
  scatter?: ReturnType<typeof useScroll>['scrollYProgress'];
}

/**
 * ByteField — the true object: 2,592 real ML-DSA-87 public-key bytes drawn
 * as a grid of cells. Hover inspects exact byte hex; hero scroll scatters
 * cells along radial vectors. Settles to a cached offscreen bitmap at idle.
 */
export function ByteField({ bytes, label, scatter }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [probe, setProbe] = useState<{ i: number; hex: string; x: number; y: number } | null>(null);
  const hoverRef = useRef(-1);
  const scatterRef = useRef(0);

  useEffect(() => {
    if (!scatter) return;
    return scatter.on('change', (v) => { scatterRef.current = v; });
  }, [scatter]);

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
    const CELL = 9, GAP = 2, STEP = CELL + GAP;

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      W = r.width; H = ROWS * STEP + 4;
      cv.width = Math.max(1, W * dpr); cv.height = Math.max(1, H * dpr);
      cv.style.width = `${W}px`; cv.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      settled = null;
      if (still) draw(1, 0, -1, true);
    };

    function cellXY(i: number) {
      const cx = (i % COLS) * STEP + STEP / 2;
      const cy = Math.floor(i / COLS) * STEP + STEP / 2;
      return { cx, cy };
    }

    function draw(progress: number, scatterAmt: number, hover: number, force = false) {
      if (settled && scatterAmt === 0 && hover < 0 && progress >= 1 && !force) {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(settled, 0, 0, W, H);
        return;
      }
      ctx.clearRect(0, 0, W, H);
      const cx0 = W / 2, cy0 = H / 2;
      const off = document.createElement('canvas');
      const useCache = progress >= 1 && scatterAmt === 0 && hover < 0;
      const target = useCache ? off.getContext('2d')! : ctx;
      if (useCache) { off.width = W * dpr; off.height = H * dpr; target.setTransform(dpr, 0, 0, dpr, 0, 0); }
      for (let i = 0; i < bytes.length; i++) {
        const { cx, cy } = cellXY(i);
        const v = bytes[i];
        const ang = Math.atan2(cy - cy0, cx - cx0);
        const dist = Math.hypot(cx - cx0, cy - cy0);
        const fly = (1 - progress) * (60 + dist * 0.35);
        const sc = scatterAmt * (30 + dist * 0.55);
        const x = cx + Math.cos(ang) * (fly + sc);
        const y = cy + Math.sin(ang) * (fly + sc);
        const isHover = i === hover;
        const alpha = 0.25 + (v / 255) * 0.65;
        target.fillStyle = isHover
          ? '#B7791F'
          : `rgba(22,21,19,${alpha.toFixed(3)})`;
        const s = isHover ? CELL + 3 : CELL;
        target.globalAlpha = progress < 1 ? progress : 1;
        target.fillRect(x - s / 2, y - s / 2, s, s);
      }
      target.globalAlpha = 1;
      if (useCache) { settled = off; ctx.drawImage(off, 0, 0, W, H); }
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (touch && now - last < 33) return;
      last = now;
      const p = Math.min(1, (now - t0) / 900);
      draw(still ? 1 : p, still ? 0 : scatterRef.current, hoverRef.current);
      if (still || (p >= 1 && scatterRef.current === 0 && hoverRef.current < 0)) {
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
      cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerleave', onLeave);
    };
  }, [bytes]);

  return (
    <div ref={wrapRef} className="rk-bytefield" data-testid="bytefield" aria-label={label}>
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
