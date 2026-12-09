// Teacher-only notes are encrypted in the browser (PBKDF2 + AES-GCM) before they are saved
// to the public portfolio.json, so students who open the file see only scrambled text.
const CHECK_TEXT = "teacher-studio-notes";
const ITERATIONS = 310000;

const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export function newSalt() {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveKey(password: string, salt: string) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromB64(salt), iterations: ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptText(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text)));
  return `${toB64(iv)}.${toB64(data)}`;
}

export async function decryptText(key: CryptoKey, packed: string) {
  const [iv, data] = packed.split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) }, key, fromB64(data));
  return dec.decode(plain);
}

export const makeCheck = (key: CryptoKey) => encryptText(key, CHECK_TEXT);

export async function verifyCheck(key: CryptoKey, check: string) {
  try {
    return (await decryptText(key, check)) === CHECK_TEXT;
  } catch {
    return false;
  }
}
