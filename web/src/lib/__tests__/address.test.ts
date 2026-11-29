import { describe, expect, it } from 'vitest';
import { addressSchema, bech32ToHex, hexToBech32, toHexAddress } from '../address';

const HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';

describe('address validation', () => {
  it('accepts a lowercase 0x address', () => {
    expect(addressSchema.safeParse(HEX).success).toBe(true);
  });
  it('rejects mixed-case hex (Diana expects lowercase literals)', () => {
    expect(addressSchema.safeParse('0x4FD1348f5156EB49bd5D4511765317677e3795CC').success).toBe(false);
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
