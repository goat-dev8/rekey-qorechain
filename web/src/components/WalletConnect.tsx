import { useCallback, useEffect, useRef, useState } from 'react';
import { EXPLORER_ADDRESS } from '../config';
import {
  DIANA_CHAIN_ID,
  QOREX_TESTNET_INSTRUCTIONS,
  discoverProviders,
  isDianaChain,
  isQorexSource,
  pickProvider,
  readProviderChainId,
  readWindowProviders,
  requestAccounts,
  switchToDiana,
  translateWalletError,
  type Eip1193Provider,
  type ProviderAnnouncement,
  type ProviderSource,
} from '../lib/wallet';

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

interface WalletConnectProps {
  /** Called with the connected address so /app can check that address. */
  onConnected?: (address: string) => void;
  onDisconnected?: () => void;
}

type Phase = 'idle' | 'connecting' | 'connected';

/**
 * Connect wallet (read-only). QoreX is discovered via EIP-6963
 * (rdns network.qore.qorex); it never sets window.ethereum. After connecting
 * the site shows the address, the wallet name and the chain, and reads
 * pqcKeyStatus live for the connected address via StatusCheck — it never
 * manages keys: register / migrate / rotate are refused from any website.
 */
export function WalletConnect({ onConnected, onDisconnected }: WalletConnectProps) {
  const [announcements, setAnnouncements] = useState<ProviderAnnouncement[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [address, setAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [source, setSource] = useState<ProviderSource | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const providerRef = useRef<Eip1193Provider | null>(null);
  const onConnectedRef = useRef(onConnected);
  onConnectedRef.current = onConnected;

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

  const connect = useCallback(async () => {
    setError(null);
    setPhase('connecting');
    try {
      const picked = pickProvider(announcements, readWindowProviders(window));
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
      providerRef.current = picked.provider;
      setAddress(accounts[0]);
      setWalletName(picked.name);
      setSource(picked.source);
      setPhase('connected');
      onConnectedRef.current?.(accounts[0]);
      await refreshChain(picked.provider);
    } catch (err) {
      setPhase('idle');
      setError(translateWalletError(err));
    }
  }, [announcements, refreshChain]);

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
    setAddress(null);
    setWalletName(null);
    setSource(null);
    setChainId(null);
    setError(null);
    setPhase('idle');
    onDisconnected?.();
  }, [onDisconnected]);

  const onDiana = isDianaChain(chainId);
  const showQorexHelp = phase === 'connected' && source !== null && isQorexSource(source) && chainId !== null && !onDiana;

  return (
    <section className="rk-wallet" data-testid="wallet-connect" aria-label="Connect wallet">
      {phase !== 'connected' && (
        <>
          <button
            type="button"
            className="rk-btn rk-btn--primary"
            data-testid="connect-wallet-button"
            onClick={connect}
            disabled={phase === 'connecting'}
          >
            <span>{phase === 'connecting' ? 'Waiting for the wallet…' : 'Connect wallet'}</span>
          </button>
          <p className="rk-wallet__note">
            Connect QoreX (or another EVM wallet) to check your own address. This site only
            reads your key status from the chain — it never asks for a secret and it cannot
            register, migrate or rotate a key. Key management happens in QoreX itself or
            via the CLI.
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
            <div>
              <dt>Chain</dt>
              <dd data-testid="wallet-chain">
                {chainId === null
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
