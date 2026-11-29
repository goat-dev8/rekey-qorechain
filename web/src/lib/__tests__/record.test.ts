import { ethers } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { KEY_BYTES } from '../../data/provenKey';
import {
  RECORD_SIG_BYTES_LEN,
  SECP_SIGNATURE_MESSAGE,
  SIGN_ARBITRARY_REFUSED_MESSAGE,
  buildRecordText,
  decodeBase64ToBytes,
  isSignArbitraryNotSupported,
  isWrongKeySignatureError,
  parseRecordText,
  prefixedRecordBytes,
  pubkeyHashOf,
  relayerBase,
  signatureToHex,
  submitRecord,
  translateSignArbitraryError,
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
    expect(() => signatureToHex(new Uint8Array(64))).toThrow(/4,627-byte/);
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
    await expect(submitRecord(submission, fetchFn as never)).rejects.toThrow(
      /could not be reached/,
    );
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
