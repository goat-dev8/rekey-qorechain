import { Link } from 'react-router-dom';

/**
 * The top bar is NOT sticky and NOT a pill: it is a plain bar that scrolls
 * away with the page. The old sticky pill was translucent and cut headings
 * mid-scroll even with scroll-margin-top, so the fix is to remove the fixed
 * element entirely — no fixed nav, nothing can clip a heading while
 * scrolling. Brand + one clear action, nothing else.
 */
export function Nav() {
  return (
    <header className="rk-topbar">
      <Link to="/" className="rk-topbar__brand">Rekey<span className="rk-topbar__brand-dot">.</span></Link>
      <Link className="rk-btn rk-btn--primary rk-btn--sm" to="/app"><span>Check an address</span></Link>
    </header>
  );
}
