const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 (with padding) without relying on btoa/Buffer being present. */
export function bytesToBase64(b: Uint8Array): string {
  let out = ''; let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += A[n >> 18] + A[(n >> 12) & 63] + A[(n >> 6) & 63] + A[n & 63];
  }
  const rem = b.length - i;
  if (rem === 1) { const n = b[i] << 16; out += A[n >> 18] + A[(n >> 12) & 63] + '=='; }
  else if (rem === 2) { const n = (b[i] << 16) | (b[i + 1] << 8); out += A[n >> 18] + A[(n >> 12) & 63] + A[(n >> 6) & 63] + '='; }
  return out;
}
