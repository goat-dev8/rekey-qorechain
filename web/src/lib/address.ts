import { getAddress } from 'ethers/address';
import { z } from 'zod';

// Address validation: 0x hex or bech32 qor1...
//
// A 0x address may be all-lowercase, all-uppercase, or EIP-55 checksummed
// mixed-case — wallets and explorers copy the checksummed form, so the
// form must accept the exact string a user pastes. Mixed-case input is
// checksum-validated (ethers.getAddress accepts all-lower/all-upper as-is
// and verifies the EIP-55 checksum of a mixed-case address, throwing on
// a bad checksum). Everything is normalised to lowercase before any
// chain read, because Diana tooling expects lowercase literals.

const HEX_RE = /^0x[0-9a-fA-F]{40}$/;
const BECH32_RE = /^qor1[0-9a-z]{38,59}$/;

/** True for a 0x address in any case, with an EIP-55 check on mixed-case. */
export function isValidHexAddress(value: string): boolean {
  if (!HEX_RE.test(value)) return false;
  try {
    getAddress(value);
    return true;
  } catch {
    return false;
  }
}

export const addressSchema = z
  .string()
  .trim()
  .refine((s) => isValidHexAddress(s) || BECH32_RE.test(s), {
    message: 'Enter a 0x address or a qor1… address.',
  });

export type AddressKind = 'hex' | 'bech32';

export function addressKind(input: string): AddressKind | null {
  const s = input.trim();
  if (isValidHexAddress(s)) return 'hex';
  if (BECH32_RE.test(s)) return 'bech32';
  return null;
}

// Minimal bech32 decode (BIP-173, no checksum verification — the chain
// re-validates; this is only for display conversion bech32 -> 0x).
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

export function bech32ToHex(bech: string): string | null {
  const pos = bech.lastIndexOf('1');
  if (pos < 1) return null;
  const data = bech.slice(pos + 1);
  const vals: number[] = [];
  for (const c of data) {
    const v = CHARSET.indexOf(c);
    if (v < 0) return null;
    vals.push(v);
  }
  // Drop the 6-char checksum, convert 5-bit groups to 8-bit bytes.
  const body = vals.slice(0, -6);
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  for (const v of body) {
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  if (out.length !== 20) return null;
  return (
    '0x' +
    out.map((b) => b.toString(16).padStart(2, '0')).join('')
  );
}

/** Normalise any accepted input to a lowercase 0x address, or null. */
export function toHexAddress(input: string): string | null {
  const s = input.trim();
  if (isValidHexAddress(s)) return s.toLowerCase();
  if (BECH32_RE.test(s)) return bech32ToHex(s);
  return null;
}

const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= BECH32_GEN[i];
  }
  return chk;
}
function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (const c of hrp) out.push(c.charCodeAt(0) >> 5);
  out.push(0);
  for (const c of hrp) out.push(c.charCodeAt(0) & 31);
  return out;
}
function convertBits(data: number[], from: number, to: number, pad: boolean): number[] | null {
  let acc = 0, bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) { bits -= to; out.push((acc >> bits) & maxv); }
  }
  if (pad) { if (bits > 0) out.push((acc << (to - bits)) & maxv); }
  else if (bits >= from || ((acc << (to - bits)) & maxv) !== 0) return null;
  return out;
}

/** Encode a 0x address as a qor1… bech32 address (for REST reads). */
export function hexToBech32(hex: string): string | null {
  const h = hex.replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(h)) return null;
  const bytes = Array.from({ length: 20 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
  const data = convertBits(bytes, 8, 5, true);
  if (!data) return null;
  const hrp = 'qor';
  const values = [...hrpExpand(hrp), ...data];
  const polymod = bech32Polymod([...values, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (polymod >> (5 * (5 - i))) & 31);
  return hrp + '1' + [...data, ...checksum].map((v) => CHARSET[v]).join('');
}
