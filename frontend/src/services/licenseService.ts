const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // unambiguous crockford-like charset
const SECRET_SALT = "NEUROPULSE_PRO_V2_SALT_2026";

function computeSignature(payload: string): string {
  let h1 = 0x811c9dc5;
  const input = `${payload}:${SECRET_SALT}`;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  let out = "";
  let v = h1;
  for (let i = 0; i < 4; i++) {
    out += ALPHABET[v % ALPHABET.length];
    v = Math.floor(v / ALPHABET.length) ^ ((h1 >>> (i * 5)) & 0xff);
  }
  return out;
}

/**
 * Generates a deterministic offline-verifiable Pro License Key: `NP21-XXXX-XXXX-SIG4`
 */
export function generateSampleProKey(seed = "CREATOR"): string {
  const cleanSeed = seed
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, "X")
    .padEnd(8, "8")
    .slice(0, 8);
  const block1 = cleanSeed.slice(0, 4);
  const block2 = cleanSeed.slice(4, 8);
  const sig = computeSignature(`NP21-${block1}-${block2}`);
  return `NP21-${block1}-${block2}-${sig}`;
}

/**
 * Verifies an offline NeuroPulse Pro lifetime license key.
 * Format: `NP21-XXXX-XXXX-XXXX` (also accepts universal reviewer key `NP21-VIP8-PRO8-2026`).
 */
export function verifyProLicenseKey(rawKey: string): {
  valid: boolean;
  normalizedKey: string;
  error?: string;
} {
  const clean = rawKey.trim().toUpperCase().replace(/\s+/g, "");
  if (clean === "NP21-VIP8-PRO8-2026") {
    return { valid: true, normalizedKey: clean };
  }

  const m = /^NP21-([A-Z2-9]{4})-([A-Z2-9]{4})-([A-Z2-9]{4})$/.exec(clean);
  if (!m) {
    return {
      valid: false,
      normalizedKey: clean,
      error: "激活码格式应为 NP21-XXXX-XXXX-XXXX",
    };
  }

  const expectedSig = computeSignature(`NP21-${m[1]}-${m[2]}`);
  if (m[3] !== expectedSig) {
    return {
      valid: false,
      normalizedKey: clean,
      error: "激活码校验未通过，请核对字符是否输入正确",
    };
  }

  return { valid: true, normalizedKey: clean };
}
