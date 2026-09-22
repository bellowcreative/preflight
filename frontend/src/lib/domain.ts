/** Accepts a bare domain or a full URL and returns just the hostname. */
export function normalizeHostname(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.hostname;
  } catch {
    // Not a full URL — fall through to bare-domain handling below.
  }
  if (!trimmed.includes(' ') && trimmed.includes('.') && !trimmed.startsWith('.')) {
    return trimmed.split('/')[0];
  }
  return null;
}

/** Accepts a bare domain or a full URL and returns a full https:// URL. */
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    // Not a full URL — try assuming https:// below.
  }
  if (!trimmed.includes(' ')) {
    try {
      return new URL(`https://${trimmed}`).toString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Accepts a bare domain or a full URL and returns just scheme + host. */
export function normalizeOrigin(input: string): string | null {
  const full = normalizeUrl(input);
  if (!full) return null;
  try {
    return new URL(full).origin;
  } catch {
    return null;
  }
}
