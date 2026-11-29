import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "./crypto";

const key = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i)));

describe("token encryption", () => {
  it("round-trips and uses a fresh IV each time", async () => {
    const a = await encrypt(key, "secret-token");
    const b = await encrypt(key, "secret-token");
    expect(a).not.toBe(b);
    expect(await decrypt(key, a)).toBe("secret-token");
  });

  it("fails with another key", async () => {
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
    await expect(decrypt(other, await encrypt(key, "x"))).rejects.toThrow();
  });
});
