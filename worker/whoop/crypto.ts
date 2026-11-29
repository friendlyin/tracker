// WHOOP tokens at rest: AES-GCM with a 256-bit key from the WHOOP_TOKEN_KEY secret (base64). The
// stored value is base64(iv ‖ ciphertext).

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const keys = new Map<string, Promise<CryptoKey>>();

function keyOf(secret: string) {
  let k = keys.get(secret);
  if (!k) {
    const raw = unb64(secret);
    if (raw.length !== 32) throw new Error("WHOOP_TOKEN_KEY must be 32 bytes, base64");
    k = crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    keys.set(secret, k);
  }
  return k;
}

export async function encrypt(secret: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await keyOf(secret),
      new TextEncoder().encode(plain),
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function decrypt(secret: string, stored: string): Promise<string> {
  const all = unb64(stored);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: all.slice(0, 12) },
    await keyOf(secret),
    all.slice(12),
  );
  return new TextDecoder().decode(plain);
}
