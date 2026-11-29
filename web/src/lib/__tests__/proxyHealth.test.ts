import { describe, expect, it, vi } from 'vitest';
import {
  PROXY_HEALTH_MAX_ATTEMPTS,
  PROXY_HEALTH_TIMEOUT_MS,
  fetchProxyHealth,
} from '../proxyHealth';

const noSleep = vi.fn(async () => {});

function okTrue() {
  return {
    ok: true,
    status: 200,
    json: async () => ({ ok: true, service: 'rekey-rest-proxy' }),
  };
}

describe('proxy /health probe (R-5)', () => {
  it('the timeout is 90s — long enough for a slow or restarting Render service', () => {
    expect(PROXY_HEALTH_TIMEOUT_MS).toBe(90_000);
    expect(PROXY_HEALTH_MAX_ATTEMPTS).toBe(2);
  });

  it('true on a 200 with ok:true, one fetch', async () => {
    const fetchFn = vi.fn(async () => okTrue());
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      expect.stringContaining('/health'),
      expect.objectContaining({ signal: expect.anything(), keepalive: true }),
    );
  });

  it('retries once when the first attempt aborts (timeout) and succeeds', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError');
    const fetchFn = vi.fn().mockRejectedValueOnce(abort).mockResolvedValueOnce(okTrue());
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('null when both attempts abort — never a claimed status', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError');
    const fetchFn = vi.fn().mockRejectedValue(abort);
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('retries a 502 (waking proxy) once and succeeds', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) })
      .mockResolvedValueOnce(okTrue());
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('false on a 200 with ok:false — one fetch, no retry', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: false }),
    }));
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('false on a non-502 failure status — the proxy answered, so report it', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ ok: false }),
    }));
    await expect(fetchProxyHealth(fetchFn as never, noSleep)).resolves.toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
