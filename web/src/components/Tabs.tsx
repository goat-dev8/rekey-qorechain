import { useEffect, useRef, type KeyboardEvent } from 'react';

/**
 * The /app tab bar — the dashboard's navigation. One flow per tab, never
 * one long scrolling page. Each tab has its own #anchor: switching tabs
 * writes the hash (so back/forward works), loading with a hash opens
 * that tab, and the flow stepper's links land on tabs too.
 */

export type AppTabId = 'overview' | 'check-key' | 'rotate' | 'proof' | 'questions';

export const APP_TABS: { id: AppTabId; label: string; hash: string }[] = [
  { id: 'overview', label: 'Overview', hash: '#overview' },
  { id: 'check-key', label: 'Check a key', hash: '#check-key' },
  { id: 'rotate', label: 'Rotate', hash: '#rotate' },
  { id: 'proof', label: 'Proof', hash: '#proof' },
  { id: 'questions', label: 'Questions', hash: '#questions' },
];

/**
 * Map a URL hash to a tab. Old anchors keep working: #check and
 * #proof-band land on their tabs. #top (the skip link) and unknown
 * hashes map to null so the current tab is left alone.
 */
export function tabIdFromHash(hash: string): AppTabId | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  switch (h) {
    case 'overview':
      return 'overview';
    case 'check-key':
    case 'check':
      return 'check-key';
    case 'rotate':
      return 'rotate';
    case 'proof':
    case 'proof-band':
      return 'proof';
    case 'questions':
      return 'questions';
    default:
      return null;
  }
}

/** Real buttons, roving tabindex, arrow-key navigation (ARIA tabs pattern). */
export function AppTabs({ active, onSelect }: { active: AppTabId; onSelect: (id: AppTabId) => void }) {
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the selected tab visible in the scrollable tab bar: on a
  // narrow screen the bar scrolls horizontally, and switching tabs
  // (tap, deep link, back/forward) must never leave the active tab
  // scrolled out of sight. Runs on mount too, so a cold deep-link
  // load lands with its tab in view. block:'nearest' never moves
  // the page.
  useEffect(() => {
    // scrollIntoView is absent in jsdom — the ?. keeps unit tests green;
    // every real browser implements it.
    document.getElementById(`tab-${active}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  function onKeyDown(e: KeyboardEvent) {
    const idx = APP_TABS.findIndex((t) => t.id === active);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % APP_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + APP_TABS.length) % APP_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = APP_TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const id = APP_TABS[next].id;
    onSelect(id);
    listRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${id}"]`)?.focus();
  }

  return (
    <div className="rk-tabs" role="tablist" aria-label="Dashboard sections" onKeyDown={onKeyDown} ref={listRef}>
      {APP_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          data-tab={t.id}
          data-testid={`app-tab-${t.id}`}
          aria-selected={active === t.id}
          aria-controls={t.id}
          tabIndex={active === t.id ? 0 : -1}
          className="rk-tabs__tab"
          onClick={() => onSelect(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
