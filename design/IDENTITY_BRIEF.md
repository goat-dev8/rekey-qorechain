# Identity Brief — Rekey

- Core mechanism (1 verb + plain noun): Turn one key into a proven key.
- One true object (real domain artefact): the 2,592-byte ML-DSA-87 public key from
  rotation tx `322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`
  (testnet, 2026-11-29, height 10940416, code 0, gas 437,189).
- Page order is the Rekey fingerprint — a cinematic rotation timeline, not
  a hero + strip + sections: the page opens on the G1 sentence with the
  rotation diagram (old key shatters → one rotation → new key proven, all
  drawn from the real keys); then one long vertical timeline in three
  scenes — the old key shatters (dark panel, its bytes disperse with
  scroll), the new key is born (full-bleed dark stage: the brass key draws
  and turns once, the 2,592 real bytes reveal row by row), the account is
  proven (centred verdict, the live registry counter counts up); then the
  proof wall, the checklist + paper receipt, and the closing. No section
  repeats another's composition or motion. Both keys are RECORDED, never
  invented.
- Audiences & jobs:
  1. First-time visitor -> understand in 5 seconds: some accounts are refused
     because their key was never proven; one rotation fixes it, same address.
  2. Evaluator / judge -> verify every claim with one click: tx hash links to
     the explorer, the status card reads `pqcKeyStatus` live from chain, the
     checklist gives exact CLI commands to re-run.
  3. Returning user -> jump straight to `/app` or a deep link `/check/:address`
     and see the four-tuple for their account.
- Existing brand lock (extracted from the project itself, never guessed):
  - Ground / surface: paper `#F5F1E6` / card `#FBF8F0`
  - Contrast dark stage: `#12110E`
  - Primary accent (< 10% viewport): brass / key-amber `#B7791F` — the metal
    of a key. No lime, no purple/blue gradients, no glassmorphism.
  - Fonts: one display grotesk (system grotesk stack, self-hosted fallback) +
    monospace for hashes, addresses and CLI only.
- One signature interaction: hover the dark stage's ByteField to inspect
  individual byte hex of the real proven key; scroll scatters the old
  key's cells and reveals the new key's bytes row by row. A legacy key
  shatters on scroll; the proven key holds.

## Hard rules (product, not style)

- The web app is status / proof / registry ONLY. No key input field anywhere,
  no secret handling, no rotation from the browser. Rotation happens in QoreX's
  own key screen or the local companion CLI — the app links to those and
  explains them.
- Rotation closes open EVM windows and deletes EIP-7702 consent. Say so on
  the upgrade screen. Legacy accounts whose old key is lost cannot be
  upgraded. Say so.
- Testnet only (qorechain-diana, EVM chain id 9800). No mainnet claims.
- Every number is tagged LIVE (read from chain on this visit), RECORDED
  (committed tx/file with hash/date) or ILLUSTRATION. `snapshot.json` is the
  committed fallback so the page never shows 0 / NaN / broken spinners when
  the API is cold.
- No competitor names anywhere in the repo (code, comments, strings, README,
  commit messages, branch names). Generic labels only. Named competitive
  analysis lives outside the repo, in reports to the user.
- Chain facts that shape the code:
  - `pqcKeyStatus(address)` precompile `0x0000000000000000000000000000000000000a02`,
    selector `0x850dfe51`, returns
    `(bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)`.
    Inactive addresses return success with empty data — check return length
    before decoding.
  - The precompile's `bytes pubkey` decodes (ethers v6) to a `0x`-prefixed hex
    string of 5,186 chars = 2,592 raw bytes. Normalise to byte length.
  - Registry counts an upgrade only when
    `registered && algorithmId == 1 && possessionProven && pubkey.length == 2592`.
  - REST (`api-testnet`) has no CORS: browser reads go through `/rest/*`
    (Vercel rewrite / Vite dev proxy). EVM `evm-testnet` is CORS-ok and is
    read directly.
