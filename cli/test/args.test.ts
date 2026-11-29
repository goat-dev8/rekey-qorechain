// Unit tests: `--address <addr>` argument parsing (no command means status).
// Pure parsing only — no network, no secrets, no process exit (cli.ts
// executes main() at import time, so the parser lives in args.ts).
import { describe, expect, it } from "vitest";
import { parseCliArgs } from "../src/args.js";

const ADDR = "qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu";

describe("parseCliArgs — the --address form", () => {
  it("no command + --address means status for that address", () => {
    const parsed = parseCliArgs(["--address", ADDR]);
    expect(parsed.command).toBeUndefined();
    expect(parsed.address).toBe(ADDR);
  });
  it("status --address works", () => {
    const parsed = parseCliArgs(["status", "--address", ADDR]);
    expect(parsed.command).toBe("status");
    expect(parsed.address).toBe(ADDR);
  });
  it("upgrade --address keeps the other flags", () => {
    const parsed = parseCliArgs([
      "upgrade",
      "--address",
      ADDR,
      "--old-key",
      "./old-key.json",
      "--new-key-out",
      "./new-key.json",
      "--execute",
    ]);
    expect(parsed.command).toBe("upgrade");
    expect(parsed.address).toBe(ADDR);
    expect(parsed.flags["old-key"]).toBe("./old-key.json");
    expect(parsed.flags["new-key-out"]).toBe("./new-key.json");
    expect(parsed.flags.execute).toBe(true);
  });
  it("positional addresses still work", () => {
    expect(parseCliArgs(["status", ADDR]).address).toBe(ADDR);
    expect(parseCliArgs(["upgrade", ADDR]).address).toBe(ADDR);
    expect(parseCliArgs(["upgrade", ADDR]).command).toBe("upgrade");
  });
  it("--address without a value is an error, not a silent default", () => {
    expect(() => parseCliArgs(["--address"])).toThrow(/--address requires a value/);
    expect(() => parseCliArgs(["status", "--address", "--execute"])).toThrow(
      /--address requires a value/,
    );
  });
  it("unknown flags are an error", () => {
    expect(() => parseCliArgs(["--mnemonic", "abandon abandon"])).toThrow(
      /unknown flag: --mnemonic/,
    );
  });
  it("--help / -h pass through as the help command", () => {
    expect(parseCliArgs(["--help"]).command).toBe("--help");
    expect(parseCliArgs(["-h"]).command).toBe("-h");
  });
});
