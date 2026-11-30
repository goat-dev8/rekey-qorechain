import { ethers } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { mldsa87 } from '@qorechain/pqc';
import { KEY_BYTES } from '../../data/provenKey';
import {
  RECORD_SIG_BYTES_LEN,
  RELAYER_DIRECT_URL,
  RELAYER_MAX_ATTEMPTS,
  SECP_SIGNATURE_MESSAGE,
  SIGN_ARBITRARY_REFUSED_MESSAGE,
  STALE_SIGNER_MESSAGE,
  UNSIGNED_PATH_NOT_LIVE_MESSAGE,
  RelayerRefusal,
  buildRecordText,
  decodeBase64ToBytes,
  fetchRelayerHealth,
  fetchRelayerHealthDetail,
  fetchRelayerWithRetry,
  isSignArbitraryNotSupported,
  isWrongKeySignatureError,
  parseRecordText,
  prefixedRecordBytes,
  pubkeyHashOf,
  relayerBase,
  signatureToHex,
  submitRecord,
  submitUnsignedRecord,
  submitVerifiedRecord,
  translateSignArbitraryError,
  verifyRecordSignature,
} from '../record';

const HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const HASH = '0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7';

describe('record text', () => {
  it('builds the exact rekey:record text', () => {
    expect(buildRecordText(HEX, HASH)).toBe(`rekey:record|${HEX}|${HASH}`);
  });
  it('normalises uppercase hex to lowercase', () => {
    expect(buildRecordText(HEX.toUpperCase(), HASH.toUpperCase())).toBe(
      `rekey:record|${HEX}|${HASH}`,
    );
  });
  it('rejects a bad address or a bad hash instead of signing garbage', () => {
    expect(() => buildRecordText('qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu', HASH)).toThrow(/not a 0x address/);
    expect(() => buildRecordText(HEX, '0x1234')).toThrow(/not a 0x 32-byte hash/);
  });
  it('round-trips through parseRecordText', () => {
    const text = buildRecordText(HEX, HASH);
    expect(parseRecordText(text)).toEqual({ account: HEX, newKeyHash: HASH });
    expect(parseRecordText('rekey:record|0x1234|0x5678')).toBeNull();
    expect(parseRecordText('something else')).toBeNull();
  });
  it('the new key hash is keccak256 of the 2,592-byte public key', () => {
    expect(KEY_BYTES.length).toBe(2592);
    expect(pubkeyHashOf(KEY_BYTES)).toBe(ethers.keccak256(KEY_BYTES));
    expect(buildRecordText(HEX, pubkeyHashOf(KEY_BYTES))).toContain(
      pubkeyHashOf(KEY_BYTES),
    );
  });
  it('the prefixed bytes are the QoreX signArbitrary prefix + text', () => {
    const text = buildRecordText(HEX, HASH);
    const bytes = prefixedRecordBytes(text);
    expect(new TextDecoder().decode(bytes)).toBe(
      `qorechain-msg-v1|qorechain-diana|${text}`,
    );
  });
});

describe('signArbitrary refusal (outdated QoreX build)', () => {
  it('detects the documented refusal by message', () => {
    expect(
      isSignArbitraryNotSupported(
        new Error('QoreX: signArbitrary not yet supported'),
      ),
    ).toBe(true);
    expect(isSignArbitraryNotSupported(new Error('boom'))).toBe(false);
  });
  it('translates the refusal into the update-QoreX message (probe A passed live)', () => {
    const msg = translateSignArbitraryError(
      new Error('QoreX: signArbitrary not yet supported'),
    );
    expect(msg).toBe(SIGN_ARBITRARY_REFUSED_MESSAGE);
    expect(msg).toMatch(/Update QoreX/);
    expect(msg).toMatch(/probe A/);
    expect(msg).toMatch(/B181F4AC8/);
  });
  it('a user closing the wallet is a plain message, not a probe failure', () => {
    expect(translateSignArbitraryError({ code: 4001 })).toMatch(
      /closed QoreX without signing/,
    );
  });
});

describe('coin-60 (secp256k1) signature instead of ML-DSA-87', () => {
  it('a 64-byte signature is refused with no-registered-key guidance', () => {
    expect(() => signatureToHex(new Uint8Array(64))).toThrow(SECP_SIGNATURE_MESSAGE);
    expect(() => signatureToHex(new Uint8Array(64))).toThrow(/no post-quantum signature/);
    expect(() => signatureToHex(new Uint8Array(64))).toThrow(/4,627 bytes/);
  });
  it('the 64-byte error passes through translation verbatim', () => {
    const err = new Error(SECP_SIGNATURE_MESSAGE);
    expect(isWrongKeySignatureError(err)).toBe(true);
    expect(translateSignArbitraryError(err)).toBe(SECP_SIGNATURE_MESSAGE);
    expect(isWrongKeySignatureError(new Error('boom'))).toBe(false);
  });
});

describe('base64 decoding (hand-rolled, realm-safe)', () => {
  it('round-trips bytes including padding', () => {
    expect(decodeBase64ToBytes('aGVsbG8=')).toEqual(
      new Uint8Array([104, 101, 108, 108, 111]),
    );
    expect(decodeBase64ToBytes('')).toEqual(new Uint8Array([]));
    const bytes = new Uint8Array(4627).fill(0xab);
    expect(decodeBase64ToBytes(ethers.encodeBase64(bytes))).toEqual(bytes);
  });
  it('rejects malformed base64 instead of guessing', () => {
    expect(() => decodeBase64ToBytes('!!!not-base64!!!')).toThrow(/not valid base64/);
    expect(() => decodeBase64ToBytes('abc')).toThrow(/not valid base64/);
  });
});

describe('hybrid signArbitrary object (current QoreX builds)', () => {
  // The exact shape QoreX returns live (native and coin-60 signers):
  // pq.signature is the 4,627-byte ML-DSA-87 signature (base64); the
  // top-level signature field is the 64-byte classical one.
  const pqB64 = ethers.encodeBase64(new Uint8Array(RECORD_SIG_BYTES_LEN).fill(0xab));
  const classicalB64 = ethers.encodeBase64(new Uint8Array(64).fill(0xcd));
  const hybrid = {
    signatureType: 'ml-dsa-87-hybrid',
    classical: { keyType: 'secp256k1', publicKey: 'A+5OY0zE7YPYjAF7utO6ZbvPgqL8Dri+yb9ssI2qxdgB', signature: classicalB64 },
    pq: { algorithmId: 1, signature: pqB64 },
    pub_key: { type: 'tendermint/PubKeySecp256k1', value: 'abc' },
    signature: classicalB64,
  };
  it('takes pq.signature, never the top-level 64-byte signature', () => {
    const hex = signatureToHex(hybrid);
    expect(ethers.getBytes(hex).length).toBe(RECORD_SIG_BYTES_LEN);
    expect(hex).toBe(`0x${'ab'.repeat(RECORD_SIG_BYTES_LEN)}`);
  });
  it('a hybrid object with no post-quantum part is the 64-byte trap', () => {
    const classicalOnly = { ...hybrid, pq: undefined };
    expect(() => signatureToHex(classicalOnly)).toThrow(SECP_SIGNATURE_MESSAGE);
  });
  it('a short pq.signature is refused with its real length', () => {
    const short = { ...hybrid, pq: { algorithmId: 1, signature: ethers.encodeBase64(new Uint8Array(100)) } };
    expect(() => signatureToHex(short)).toThrow(/100-byte post-quantum signature/);
  });
  it('an undecodable pq.signature is refused, not guessed at', () => {
    const bad = { ...hybrid, pq: { algorithmId: 1, signature: '!!!not-base64!!!' } };
    expect(() => signatureToHex(bad)).toThrow(/cannot decode/);
  });
});

describe('signature normalisation', () => {
  it('accepts a 4,627-byte Uint8Array and a number[]', () => {
    const sig = new Uint8Array(RECORD_SIG_BYTES_LEN);
    sig[0] = 0xab;
    expect(signatureToHex(sig)).toBe(ethers.hexlify(sig));
    expect(signatureToHex(Array.from(sig))).toBe(ethers.hexlify(sig));
  });
  it('rejects a wrong-length signature instead of submitting it', () => {
    expect(() => signatureToHex(new Uint8Array(100))).toThrow(/4627/);
    expect(() => signatureToHex('hello')).toThrow(/cannot read/);
  });
});

describe('relayer submission', () => {
  const submission = {
    account: HEX,
    data: buildRecordText(HEX, HASH),
    signature: `0x${'ab'.repeat(RECORD_SIG_BYTES_LEN)}`,
  };
  const txHash = `0x${'cd'.repeat(32)}`;

  it('defaults to the same-origin /record-relay path (no relayer URL set)', () => {
    expect(relayerBase()).toBe('/record-relay');
  });
  it('returns the tx hash on success', async () => {
    let captured: { body?: unknown } | undefined;
    const fetchFn = vi.fn(async (_url: string, init?: { body?: unknown }) => {
      captured = init;
      return {
        ok: true,
        json: async () => ({ txHash }),
      };
    });
    await expect(submitRecord(submission, fetchFn as never)).resolves.toEqual({ txHash });
    expect(fetchFn).toHaveBeenCalledWith(
      '/record-relay/record',
      expect.objectContaining({ method: 'POST' }),
    );
    const body = JSON.parse(captured?.body as string);
    expect(body).toEqual(submission);
  });
  it('a relayer error is a human message, not a crash', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'new key did not sign the record' }),
    }));
    await expect(submitRecord(submission, fetchFn as never)).rejects.toThrow(
      /new key did not sign the record/,
    );
  });
  it('a non-JSON answer means no relayer is configured (SPA fallback)', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('not json');
      },
    }));
    await expect(submitRecord(submission, fetchFn as never)).rejects.toThrow(
      /not configured yet/,
    );
  });
  it('an unreachable relayer keeps the signature usable', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });
    await expect(
      submitRecord(submission, fetchFn as never, {
        attempts: 3,
        delaysMs: [0, 0],
        timeoutMs: 5_000,
      }),
    ).rejects.toThrow(/could not be reached/);
  });
  it('an answer without a tx hash is not a success', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({}),
    }));
    await expect(submitRecord(submission, fetchFn as never)).rejects.toThrow(
      /without a transaction hash/,
    );
  });
});

describe('unsigned record submission (stale-signer escape hatch)', () => {
  const fastRetry = { attempts: 1, delaysMs: [0], timeoutMs: 5_000 };
  const txHash = `0x${'cd'.repeat(32)}`;

  it('POSTs only the account to /record-unsigned and returns the tx hash', async () => {
    let captured: { body?: unknown } | undefined;
    const fetchFn = vi.fn(async (_url: string, init?: { body?: unknown }) => {
      captured = init;
      return {
        ok: true,
        status: 200,
        json: async () => ({ txHash }),
      };
    });
    await expect(
      submitUnsignedRecord({ account: HEX }, fetchFn as never, fastRetry),
    ).resolves.toEqual({ txHash });
    expect(fetchFn).toHaveBeenCalledWith(
      '/record-relay/record-unsigned',
      expect.objectContaining({ method: 'POST' }),
    );
    const body = JSON.parse(captured?.body as string);
    expect(body).toEqual({ account: HEX });
  });
  it('a relayer refusal is surfaced verbatim (e.g. key not proven now)', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'the chain refuses this unsigned record' }),
    }));
    await expect(
      submitUnsignedRecord({ account: HEX }, fetchFn as never, fastRetry),
    ).rejects.toThrow(/the chain refuses this unsigned record/);
  });
  it('a 404 means a live relayer from before the endpoint shipped — said plainly', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: 'unknown path' }),
    }));
    await expect(
      submitUnsignedRecord({ account: HEX }, fetchFn as never, fastRetry),
    ).rejects.toThrow(UNSIGNED_PATH_NOT_LIVE_MESSAGE);
  });
  it('an unreachable relayer says nothing was recorded', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });
    await expect(
      submitUnsignedRecord({ account: HEX }, fetchFn as never, fastRetry),
    ).rejects.toThrow(/could not be reached.*Nothing was recorded/);
  });
  it('an answer without a tx hash is not a success', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    await expect(
      submitUnsignedRecord({ account: HEX }, fetchFn as never, fastRetry),
    ).rejects.toThrow(/without a transaction hash/);
  });
});

describe('relayer retry (N-3: fast Render-proxy 502s while the service wakes)', () => {
  const submission = {
    account: HEX,
    data: buildRecordText(HEX, HASH),
    signature: `0x${'ab'.repeat(RECORD_SIG_BYTES_LEN)}`,
  };
  const txHash = `0x${'cd'.repeat(32)}`;
  // No real waiting in tests: zero backoff, short per-attempt timeout.
  const fastRetry = { attempts: 3, delaysMs: [0, 0], timeoutMs: 5_000 };
  const okRes = () => ({
    ok: true,
    status: 200,
    json: async () => ({ txHash }),
  });
  const proxy502 = () => ({
    ok: false,
    status: 502,
    // The Render proxy's own Bad Gateway page: HTML, not JSON.
    text: async () => '<html><title>502</title>Bad Gateway</html>',
  });

  it('retries a Render-proxy 502 (HTML body) and succeeds on the next try', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(proxy502())
      .mockResolvedValueOnce(okRes());
    await expect(
      submitRecord(submission, fetchFn as never, fastRetry),
    ).resolves.toEqual({ txHash });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    // keepalive: a navigation mid-submit must not abort the record call.
    expect(fetchFn).toHaveBeenCalledWith(
      '/record-relay/record',
      expect.objectContaining({ keepalive: true }),
    );
  });

  it('retries after the fetch itself throws, then succeeds', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(okRes());
    await expect(
      submitRecord(submission, fetchFn as never, fastRetry),
    ).resolves.toEqual({ txHash });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does NOT retry a 502 that carries the relayer JSON error — that is its verdict', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 502,
      text: async () => JSON.stringify({ error: 'redeploy pending' }),
    }));
    await expect(
      submitRecord(submission, fetchFn as never, fastRetry),
    ).rejects.toThrow(/redeploy pending/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('does NOT retry a 400 — the relayer refused the record itself', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'new key did not sign the record' }),
    }));
    await expect(
      submitRecord(submission, fetchFn as never, fastRetry),
    ).rejects.toThrow(/new key did not sign the record/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('gives up after all attempts and keeps the signature usable', async () => {
    const fetchFn = vi.fn(async () => proxy502());
    await expect(
      submitRecord(submission, fetchFn as never, fastRetry),
    ).rejects.toThrow(/could not be reached/);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('fetchRelayerWithRetry defaults to 4 attempts', () => {
    expect(RELAYER_MAX_ATTEMPTS).toBe(4);
  });

  it('a relayer JSON error surfaces as a RelayerRefusal, not the generic message', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 502,
      text: async () => JSON.stringify({ error: 'redeploy pending' }),
    }));
    await expect(
      fetchRelayerWithRetry('/record-relay/record', undefined, fetchFn as never, fastRetry),
    ).rejects.toBeInstanceOf(RelayerRefusal);
  });
});

describe('relayer health probe (N-3)', () => {
  const fastRetry = { attempts: 3, delaysMs: [0, 0], timeoutMs: 5_000 };
  it('true only on 200 + ok:true', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, service: 'rekey-record-relayer' }),
    }));
    await expect(fetchRelayerHealth(fetchFn as never, fastRetry)).resolves.toBe(true);
    // N-6 round 3: the probe hits the relayer DIRECTLY, never the
    // Vercel rewrite — the rewrite can answer while the service
    // behind it is 502ing.
    expect(fetchFn).toHaveBeenCalledWith(
      `${RELAYER_DIRECT_URL}/health`,
      expect.anything(),
    );
  });
  it('false when the relayer answers ok:false', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: false }),
    }));
    await expect(fetchRelayerHealth(fetchFn as never, fastRetry)).resolves.toBe(false);
  });
  it('null when the relayer never answers, after all retries', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });
    await expect(fetchRelayerHealth(fetchFn as never, fastRetry)).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
  it('rides out a proxy 502 and reports live once the service answers', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        text: async () => '<html>Bad Gateway</html>',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      });
    await expect(fetchRelayerHealth(fetchFn as never, fastRetry)).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('relayer health detail (N-6 round 3)', () => {
  const fastRetry = { attempts: 2, delaysMs: [0], timeoutMs: 5_000 };
  const live = {
    ok: true,
    status: 200,
    json: async () => ({ ok: true }),
  };
  it("'live' when the direct probe answers — the proxy is never asked", async () => {
    const fetchFn = vi.fn(async () => live);
    await expect(
      fetchRelayerHealthDetail(fetchFn as never, fastRetry),
    ).resolves.toBe('live');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      `${RELAYER_DIRECT_URL}/health`,
      expect.anything(),
    );
  });
  it("'proxy-only' when direct never answers but the rewrite does", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.startsWith(RELAYER_DIRECT_URL)) throw new Error('network down');
      return live;
    });
    await expect(
      fetchRelayerHealthDetail(fetchFn as never, fastRetry),
    ).resolves.toBe('proxy-only');
    expect(
      fetchFn.mock.calls.some(([url]) => url === '/record-relay/health'),
    ).toBe(true);
  });
  it("'down' when neither the direct probe nor the rewrite answers", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });
    await expect(
      fetchRelayerHealthDetail(fetchFn as never, fastRetry),
    ).resolves.toBe('down');
  });
});

describe('client-side signature check before the relayer POST (stale signer, R2)', () => {
  // Two fresh keypairs generated in memory for this run only (never
  // committed, never a real key): "old" is the pre-rotation key QoreX
  // keeps signing with after a rotation, "current" is the proven key
  // `statusOf` reads on chain now. The R2 finding, reproduced: the
  // old key's signature verifies against the old key and fails
  // against the current one.
  const oldKeys = mldsa87.keygen();
  const currentKeys = mldsa87.keygen();
  const text = buildRecordText(HEX, HASH);
  const oldSigHex = ethers.hexlify(
    mldsa87.sign(oldKeys.secretKey, prefixedRecordBytes(text)),
  );
  const currentSigHex = ethers.hexlify(
    mldsa87.sign(currentKeys.secretKey, prefixedRecordBytes(text)),
  );
  const fastRetry = { attempts: 1, delaysMs: [0], timeoutMs: 5_000 };

  it('a signature by the current proven key verifies', () => {
    expect(verifyRecordSignature(currentKeys.publicKey, text, currentSigHex)).toBe(true);
  });

  it('a signature by the pre-rotation key fails against the current key — and verifies against the old key', () => {
    expect(verifyRecordSignature(currentKeys.publicKey, text, oldSigHex)).toBe(false);
    expect(verifyRecordSignature(oldKeys.publicKey, text, oldSigHex)).toBe(true);
  });

  it('a wrong text, a short signature or a short key never verifies', () => {
    expect(
      verifyRecordSignature(currentKeys.publicKey, buildRecordText(HEX, `0x${'00'.repeat(32)}`), currentSigHex),
    ).toBe(false);
    expect(
      verifyRecordSignature(currentKeys.publicKey, text, ethers.hexlify(new Uint8Array(64))),
    ).toBe(false);
    expect(
      verifyRecordSignature(new Uint8Array(2592), text, currentSigHex),
    ).toBe(false);
    expect(verifyRecordSignature(currentKeys.publicKey, text, 'not-hex')).toBe(false);
  });

  it('a stale-signer signature is refused with the plain message and the relayer is never called', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ txHash: `0x${'ab'.repeat(32)}` }), { status: 200 }));
    await expect(
      submitVerifiedRecord(
        { account: HEX, data: text, signature: oldSigHex, pubkey: currentKeys.publicKey },
        fetchFn as never,
        fastRetry,
      ),
    ).rejects.toThrow(STALE_SIGNER_MESSAGE);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('a matching signature submits exactly as before — one POST, no proven key in the body', async () => {
    const txHash = `0x${'ab'.repeat(32)}`;
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ txHash }), { status: 200 }));
    await expect(
      submitVerifiedRecord(
        { account: HEX, data: text, signature: currentSigHex, pubkey: currentKeys.publicKey },
        fetchFn as never,
        fastRetry,
      ),
    ).resolves.toEqual({ txHash });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${relayerBase()}/record`);
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual({ account: HEX, data: text, signature: currentSigHex });
  });
});
