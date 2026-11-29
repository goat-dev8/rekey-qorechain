import { useCallback, useEffect, useRef, useState } from 'react';
import { EXPLORER_ADDRESS } from '../config';
import {
  DIANA_CHAIN_ID,
  QORECHAIN_TESTNET_CHAIN_ID,
  QOREX_TESTNET_INSTRUCTIONS,
  clearStoredConnection,
  discoverProviders,
  isDianaChain,
  isQorexSource,
  pickProvider,
  pollForQorexNative,
  pollForWindowQorexEvm,
  readConnectedAccounts,
  readNativeQorexAddress,
  readProviderChainId,
  readStoredConnection,
  readWindowProviders,
  requestAccounts,
  saveConnection,
  switchToDiana,
  translateWalletError,
  type Eip1193Provider,
  type ProviderAnnouncement,
  type ProviderSource,
  type QorexNativeProvider,
} from '../lib/wallet';

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

interface WalletConnectProps {
  /** Called with the connected address so /app can check that address. */
  onConnected?: (address: string) => void;
  onDisconnected?: () => void;
  /**
   * Record mode: the connect UI lives ONLY in the "Record it" step, for
   * the owner, after a proven status. The EVM lane is hidden — recording
   * signs with the native lane only — and the note says so. The visitor
   * check (paste an address) never mounts this component at all.
   */
  recordMode?: boolean;
  /** Called with the native provider when the native lane connects. */
  onNativeProvider?: (native: QorexNativeProvider | null) => void;
  /** Called with the qor1 address when the native lane connects. */
  onBech32Connected?: (bech32: string | null) => void;
}

type Phase = 'idle' | 'connecting' | 'connected' | 'reconnecting';

/**
 * Connect wallet (read-only). QoreX is discovered via EIP-6963
 * (rdns network.qore.qorex); it never sets window.ethereum. After connecting
 * the site shows the address, the wallet name and the chain. It never
 * manages keys: register / migrate / rotate are refused from any website.
 *
 * In record mode (`recordMode`, used only by RecordPanel) the EVM lane is
 * hidden: the owner connects the native lane to sign the record text.
 * The visitor check (paste an address) never mounts this component.
 *
 * Two lanes: the EVM lane (EIP-6963 / window.qorex.evm) and the native lane
 * (window.qorex.native via the official helper, qorechain-diana). The
 * extension can inject a moment after the page loads, so discovery polls
 * for ~1.5s before giving up. A remembered connection reconnects silently
 * on load — no prompt — and the address is re-read when the tab regains
 * focus, so a rotation done in QoreX shows up without a reload.
 */
export function WalletConnect({ onConnected, onDisconnected, recordMode = false, onNativeProvider, onBech32Connected }: WalletConnectProps) {
  const [announcements, setAnnouncements] = useState<ProviderAnnouncement[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [address, setAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [source, setSource] = useState<ProviderSource | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [bech32Address, setBech32Address] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const providerRef = useRef<Eip1193Provider | null>(null);
  const nativeRef = useRef<QorexNativeProvider | null>(null);
  const onConnectedRef = useRef(onConnected);
  onConnectedRef.current = onConnected;
  const onNativeProviderRef = useRef(onNativeProvider);
  onNativeProviderRef.current = onNativeProvider;
  const onBech32ConnectedRef = useRef(onBech32Connected);
  onBech32ConnectedRef.current = onBech32Connected;
  const reconnectedRef = useRef(false);

  // Keep collecting EIP-6963 announcements (late ones included).
  useEffect(() => {
    let alive = true;
    discoverProviders(400).then((found) => {
      if (alive) setAnnouncements(found);
    });
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ProviderAnnouncement>).detail;
      if (!detail?.info?.uuid) return;
      setAnnouncements((prev) =>
        prev.some((a) => a.info.uuid === detail.info.uuid) ? prev : [...prev, detail],
      );
    };
    window.addEventListener('eip6963:announceProvider', handler as EventListener);
    return () => {
      alive = false;
      window.removeEventListener('eip6963:announceProvider', handler as EventListener);
    };
  }, []);

  const refreshChain = useCallback(async (provider: Eip1193Provider) => {
    try {
      setChainId(await readProviderChainId(provider));
    } catch {
      setChainId(null);
    }
  }, []);

  const markConnected = useCallback(
    (next: {
      address: string;
      name: string;
      source: ProviderSource;
      bech32?: string | null;
      provider?: Eip1193Provider | null;
      native?: QorexNativeProvider | null;
    }) => {
      providerRef.current = next.provider ?? null;
      nativeRef.current = next.native ?? null;
      setAddress(next.address);
      setWalletName(next.name);
      setSource(next.source);
      setBech32Address(next.bech32 ?? null);
      setPhase('connected');
      setError(null);
      onConnectedRef.current?.(next.address);
      if (next.native) onNativeProviderRef.current?.(next.native);
      if (next.bech32) onBech32ConnectedRef.current?.(next.bech32);
    },
    [],
  );

  const connectEvm = useCallback(async () => {
    setError(null);
    setPhase('connecting');
    try {
      // Late injection: give the extension ~1.5s to appear before giving up.
      const [lateQorexEvm, found] = await Promise.all([
        pollForWindowQorexEvm(1500),
        discoverProviders(400),
      ]);
      const merged = [...announcements];
      for (const a of found) if (!merged.some((m) => m.info.uuid === a.info.uuid)) merged.push(a);
      setAnnouncements(merged);
      const picked = pickProvider(
        merged,
        {
          ...readWindowProviders(window),
          ...(lateQorexEvm ? { qorexEvm: lateQorexEvm } : {}),
        },
      );
      if (!picked) {
        setPhase('idle');
        setError(
          'No wallet was found. Install QoreX (it announces itself via EIP-6963) or another EVM wallet, then try again.',
        );
        return;
      }
      const accounts = await requestAccounts(picked.provider);
      if (accounts.length === 0) {
        setPhase('idle');
        setError('The wallet returned no accounts.');
        return;
      }
      saveConnection(window.localStorage, { kind: 'qorex-evm', address: accounts[0] });
      markConnected({ address: accounts[0], name: picked.name, source: picked.source, provider: picked.provider });
      await refreshChain(picked.provider);
    } catch (err) {
      setPhase('idle');
      setError(translateWalletError(err));
    }
  }, [announcements, refreshChain, markConnected]);

  const connectNative = useCallback(async () => {
    setError(null);
    setPhase('connecting');
    try {
      const native = await pollForQorexNative(1500);
      if (!native) {
        setPhase('idle');
        setError(
          'QoreX was not found in this page. Install the QoreX extension, then try again — the native lane lives at window.qorex.native.',
        );
        return;
      }
      const { bech32Address: bech32, hexAddress } = await readNativeQorexAddress(native);
      saveConnection(window.localStorage, { kind: 'qorex-native', address: hexAddress });
      markConnected({ address: hexAddress, name: 'QoreX', source: 'qorex-native', bech32, native });
      setChainId(DIANA_CHAIN_ID);
    } catch (err) {
      setPhase('idle');
      setError(translateWalletError(err));
    }
  }, [markConnected]);

  // Auto-reconnect: a remembered connection comes back silently, with no
  // prompt. EVM uses eth_accounts (never prompts); the native lane re-reads
  // the key (no prompt while the site is still connected in QoreX). A
  // rejection here is silent — the user simply stays disconnected.
  useEffect(() => {
    if (reconnectedRef.current) return;
    reconnectedRef.current = true;
    const stored = readStoredConnection(window.localStorage);
    if (!stored) return;
    // Record mode signs with the native lane only: a remembered EVM
    // connection is not a signing connection, so it stays forgotten here
    // instead of showing "connected" with signing disabled.
    if (recordMode && stored.kind !== 'qorex-native') {
      setPhase('idle');
      return;
    }
    setPhase('reconnecting');
    (async () => {
      try {
        if (stored.kind === 'qorex-evm') {
          const [lateQorexEvm, found] = await Promise.all([
            pollForWindowQorexEvm(1500),
            discoverProviders(400),
          ]);
          const merged = [...announcements];
          for (const a of found) if (!merged.some((m) => m.info.uuid === a.info.uuid)) merged.push(a);
          setAnnouncements(merged);
          const picked = pickProvider(merged, {
            ...readWindowProviders(window),
            ...(lateQorexEvm ? { qorexEvm: lateQorexEvm } : {}),
          });
          if (!picked) {
            setPhase('idle');
            return;
          }
          const accounts = await readConnectedAccounts(picked.provider);
          if (accounts.length === 0) {
            clearStoredConnection(window.localStorage);
            setPhase('idle');
            return;
          }
          markConnected({ address: accounts[0], name: picked.name, source: picked.source, provider: picked.provider });
          await refreshChain(picked.provider);
        } else {
          const native = await pollForQorexNative(1500);
          if (!native) {
            setPhase('idle');
            return;
          }
          const { bech32Address: bech32, hexAddress } = await readNativeQorexAddress(native);
          markConnected({ address: hexAddress, name: 'QoreX', source: 'qorex-native', bech32, native });
          setChainId(DIANA_CHAIN_ID);
        }
      } catch {
        // Silent: a stored connection that no longer works is forgotten.
        clearStoredConnection(window.localStorage);
        setPhase('idle');
      }
    })();
    // Announcements are collected by the effect above; the reconnect reads
    // the window fallbacks, so it does not wait for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-read the connected address when the tab regains focus — a rotation
  // done in QoreX while this tab was in the background shows up without a
  // reload. Never prompts: eth_accounts / getKey only read.
  useEffect(() => {
    if (phase !== 'connected') return;
    let alive = true;
    const refresh = async () => {
      try {
        if (nativeRef.current) {
          const { bech32Address: bech32, hexAddress } = await readNativeQorexAddress(nativeRef.current);
          if (!alive) return;
          setAddress(hexAddress);
          setBech32Address(bech32);
          onConnectedRef.current?.(hexAddress);
        } else if (providerRef.current) {
          const accounts = await readConnectedAccounts(providerRef.current);
          if (!alive) return;
          if (accounts.length > 0 && accounts[0] !== address) {
            setAddress(accounts[0]);
            onConnectedRef.current?.(accounts[0]);
          }
          await refreshChain(providerRef.current);
        }
      } catch {
        // A failed background re-read leaves the last known address in place.
      }
    };
    const onFocus = () => void refresh();
    const onVisibility = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [phase, address, refreshChain]);

  // Track account / chain changes from the connected wallet.
  useEffect(() => {
    const provider = providerRef.current;
    if (!provider?.on || phase !== 'connected') return;
    const onAccounts = (...args: unknown[]) => {
      const next = (args[0] as string[] | undefined)?.[0];
      if (next) {
        setAddress(next);
        onConnectedRef.current?.(next);
      }
    };
    const onChain = (...args: unknown[]) => {
      const raw = args[0] as string | number | null;
      setChainId(typeof raw === 'string' ? parseInt(raw, raw.startsWith('0x') ? 16 : 10) : raw);
    };
    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts);
      provider.removeListener?.('chainChanged', onChain);
    };
  }, [phase]);

  const switchChain = useCallback(async () => {
    const provider = providerRef.current;
    if (!provider || !source || isQorexSource(source)) return;
    setSwitching(true);
    setError(null);
    try {
      await switchToDiana(provider);
      await refreshChain(provider);
    } catch (err) {
      setError(translateWalletError(err));
    } finally {
      setSwitching(false);
    }
  }, [source, refreshChain]);

  const disconnect = useCallback(() => {
    providerRef.current = null;
    nativeRef.current = null;
    setAddress(null);
    setWalletName(null);
    setSource(null);
    setChainId(null);
    setBech32Address(null);
    setError(null);
    setPhase('idle');
    clearStoredConnection(window.localStorage);
    onNativeProviderRef.current?.(null);
    onBech32ConnectedRef.current?.(null);
    onDisconnected?.();
  }, [onDisconnected]);

  const onDiana = isDianaChain(chainId);
  const showQorexHelp = phase === 'connected' && source !== null && isQorexSource(source) && chainId !== null && !onDiana;
  const busy = phase === 'connecting' || phase === 'reconnecting';

  return (
    <section className="rk-wallet" data-testid="wallet-connect" aria-label="Connect wallet">
      {phase !== 'connected' && (
        <>
          <div className="rk-wallet__buttons">
            {!recordMode && (
              <button
                type="button"
                className="rk-btn rk-btn--primary"
                data-testid="connect-wallet-button"
                onClick={connectEvm}
                disabled={busy}
              >
                <span>{phase === 'connecting' ? 'Waiting for the wallet…' : phase === 'reconnecting' ? 'Reconnecting…' : 'Connect QoreX'}</span>
              </button>
            )}
            <button
              type="button"
              className="rk-btn"
              data-testid="connect-qorex-native-button"
              onClick={connectNative}
              disabled={busy}
            >
              <span>{recordMode ? 'Connect QoreX to record' : 'Connect QoreX (native lane)'}</span>
            </button>
          </div>
          <p className="rk-wallet__note">
            {recordMode ? (
              <>
                QoreX connects here only to sign the record text with your
                post-quantum key. The site only reads your key status from
                the chain — it never asks for a secret and it cannot
                register, migrate or rotate a key.
              </>
            ) : (
              <>
                Connect QoreX (or another EVM wallet) to check your own address. This site only
                reads your key status from the chain — it never asks for a secret and it cannot
                register, migrate or rotate a key. Key management happens in QoreX itself or
                via the CLI. The native lane connects the qor1 address instead; the EVM lane
                connects the 0x address. A remembered connection comes back on its own next
                visit, without asking again.
              </>
            )}
          </p>
        </>
      )}

      {error && (
        <p className="rk-wallet__error" role="alert" data-testid="wallet-error">{error}</p>
      )}

      {showQorexHelp && (
        <p className="rk-wallet__help" role="note" data-testid="qorex-testnet-help">
          {QOREX_TESTNET_INSTRUCTIONS}
        </p>
      )}

      {phase === 'connected' && address && (
        <div className="rk-wallet__connected" data-testid="wallet-connected">
          <dl className="rk-wallet__grid">
            <div>
              <dt>Wallet</dt>
              <dd data-testid="wallet-name">{walletName ?? 'Wallet'}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd data-testid="wallet-address">
                <a href={`${EXPLORER_ADDRESS}${address}`} target="_blank" rel="noreferrer">
                  {shortAddress(address)}
                </a>
              </dd>
            </div>
            {bech32Address && (
              <div>
                <dt>Native address</dt>
                <dd data-testid="wallet-bech32-address">{bech32Address}</dd>
              </div>
            )}
            <div>
              <dt>Chain</dt>
              <dd data-testid="wallet-chain">
                {source === 'qorex-native'
                  ? `${QORECHAIN_TESTNET_CHAIN_ID} (Diana)`
                  : chainId === null
                    ? 'unknown'
                    : onDiana
                      ? `Diana testnet (${DIANA_CHAIN_ID})`
                      : `chain ${chainId} — not Diana (${DIANA_CHAIN_ID})`}
              </dd>
            </div>
          </dl>
          {chainId !== null && !onDiana && source !== null && !isQorexSource(source) && (
            <button
              type="button"
              className="rk-btn rk-btn--sm"
              data-testid="switch-to-diana-button"
              onClick={switchChain}
              disabled={switching}
            >
              <span>{switching ? 'Switching…' : 'Switch to Diana (9800)'}</span>
            </button>
          )}
          <button type="button" className="rk-linklike" data-testid="disconnect-wallet-button" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      )}
    </section>
  );
}
