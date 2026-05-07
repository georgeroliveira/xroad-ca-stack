/**
 * Format an ISO timestamp for display. Returns "—" for null/undefined.
 */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * Trigger a browser download for a string or binary payload.
 *
 * TS 5.7+ types a default ``Uint8Array`` as ``Uint8Array<ArrayBufferLike>``,
 * and ``ArrayBufferLike`` includes ``SharedArrayBuffer`` — which the DOM
 * ``BlobPart`` type rejects. We re-wrap any incoming ``Uint8Array`` via the
 * ``new Uint8Array(arrayLike)`` constructor, whose lib.dom.d.ts overload
 * produces the narrower ``Uint8Array<ArrayBuffer>`` that ``Blob`` accepts.
 */
export function downloadBlob(
  content: string | Uint8Array,
  filename: string,
  mimeType = 'application/octet-stream',
): void {
  const part: BlobPart =
    typeof content === 'string' ? content : new Uint8Array(content);
  const blob = new Blob([part], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Format a byte count into human-readable size.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/**
 * Convert a PEM-encoded certificate to a raw DER Uint8Array.
 * Strips header/footer, base64-decodes the body.
 *
 * Returns ``Uint8Array<ArrayBuffer>`` (not the default
 * ``Uint8Array<ArrayBufferLike>``) so the result is directly usable as
 * a ``BlobPart`` without further narrowing.
 */
export function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Truncate a string in the middle (useful for long subject DNs / serials).
 */
export function truncateMiddle(s: string, max = 40): string {
  if (s.length <= max) return s;
  const half = Math.floor((max - 1) / 2);
  return `${s.slice(0, half)}…${s.slice(-half)}`;
}

/**
 * Copy text to clipboard. Returns true on success.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for non-secure contexts.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    document.body.removeChild(ta);
    return ok;
  }
}
