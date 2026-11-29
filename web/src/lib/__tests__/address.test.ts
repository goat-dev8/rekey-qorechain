import { describe, expect, it } from 'vitest';
import { addressKind, addressSchema, bech32ToHex, hexToBech32, toHexAddress } from '../address';

const HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const HEX_CHECKSUMMED = '0x4Fd1348f5156Eb49bD5d4511765317677E3795cc';
const DEPLOYER_CHECKSUMMED = '0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48';
const BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';

describe('address validation', () => {
  it('accepts a lowercase 0x address', () => {
    expect(addressSchema.safeParse(HEX).success).toBe(true);
  });
  it('accepts an EIP-55 checksummed address (the form wallets copy)', () => {
    expect(addressSchema.safeParse(HEX_CHECKSUMMED).success).toBe(true);
    expect(addressSchema.safeParse(DEPLOYER_CHECKSUMMED).success).toBe(true);
  });
  it('accepts an all-uppercase 0x address', () => {
    expect(addressSchema.safeParse(`0x${HEX.slice(2).toUpperCase()}`).success).toBe(true);
  });
  it('rejects mixed-case hex with a bad EIP-55 checksum', () => {
    // Checksummed form with one letter's case flipped: wrong checksum.
    expect(addressSchema.safeParse('0xb9C49f02fBcFaD4390A255F5647410e2E38d0D48').success).toBe(false);
    expect(addressSchema.safeParse('0x4fD1348f5156Eb49bD5d4511765317677E3795cc').success).toBe(false);
  });
  it('rejects a short / malformed address', () => {
    expect(addressSchema.safeParse('0x1234').success).toBe(false);
    expect(addressSchema.safeParse('not an address').success).toBe(false);
  });
  it('accepts a qor1 bech32 address', () => {
    expect(addressSchema.safeParse(BECH).success).toBe(true);
  });
  it('trims surrounding whitespace', () => {
    expect(addressSchema.safeParse(`  ${HEX} `).success).toBe(true);
  });
  it('normalises checksummed input to lowercase hex', () => {
    expect(toHexAddress(HEX_CHECKSUMMED)).toBe(HEX);
    expect(toHexAddress(DEPLOYER_CHECKSUMMED)).toBe(DEPLOYER_CHECKSUMMED.toLowerCase());
    expect(addressKind(HEX_CHECKSUMMED)).toBe('hex');
  });
});

describe('bech32 conversion', () => {
  it('decodes the recorded sample bech32 to its 0x form', () => {
    expect(bech32ToHex(BECH)).toBe(HEX);
  });
  it('encodes 0x back to the recorded bech32 (round-trip)', () => {
    expect(hexToBech32(HEX)).toBe(BECH);
  });
  it('toHexAddress normalises both forms', () => {
    expect(toHexAddress(BECH)).toBe(HEX);
    expect(toHexAddress(HEX)).toBe(HEX);
    expect(toHexAddress('garbage')).toBeNull();
  });
  it('returns null for bad bech32', () => {
    expect(bech32ToHex('qor1zzzz')).toBeNull();
    expect(hexToBech32('0x1234')).toBeNull();
  });
});
