import { ethers } from 'ethers';
import { describe, expect, it } from 'vitest';
import { KEY_BYTES } from '../../data/provenKey';
import { PQC_KEY_STATUS_SELECTOR, decodeKeyStatus, encodeKeyStatusCall } from '../chain';

const IFACE = new ethers.Interface([
  'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
]);

describe('pqcKeyStatus codec', () => {
  it('uses the Keccak selector 0x850dfe51 (not NIST SHA3)', () => {
    expect(PQC_KEY_STATUS_SELECTOR).toBe('0x850dfe51');
  });
  it('encodes a call for the sample address', () => {
    const data = encodeKeyStatusCall('0x4fd1348f5156eb49bd5d4511765317677e3795cc');
    expect(data.startsWith('0x850dfe51')).toBe(true);
    expect(data.length).toBe(2 + 8 + 64);
  });
  it('decodes the real proven-key 4-tuple (2,592 bytes)', () => {
    const encoded = IFACE.encodeFunctionResult('pqcKeyStatus', [
      true,
      1,
      ethers.hexlify(KEY_BYTES),
      true,
    ]);
    const out = decodeKeyStatus(encoded);
    expect(out).not.toBeNull();
    expect(out!.registered).toBe(true);
    expect(out!.algorithmId).toBe(1);
    expect(out!.possessionProven).toBe(true);
    expect(out!.pubkey.length).toBe(2592);
    expect(ethers.hexlify(out!.pubkey)).toBe(ethers.hexlify(KEY_BYTES));
  });
  it('decodes a legacy 4-tuple (possessionProven false)', () => {
    const encoded = IFACE.encodeFunctionResult('pqcKeyStatus', [
      true,
      1,
      ethers.hexlify(KEY_BYTES),
      false,
    ]);
    const out = decodeKeyStatus(encoded);
    expect(out!.possessionProven).toBe(false);
  });
  it('empty return data means unregistered — guard returns null, never throws', () => {
    expect(decodeKeyStatus('0x')).toBeNull();
    expect(decodeKeyStatus('')).toBeNull();
    expect(decodeKeyStatus('0x00')).toBeNull();
  });
  it('the bundled proven key is really 2,592 bytes', () => {
    expect(KEY_BYTES.length).toBe(2592);
  });
});
