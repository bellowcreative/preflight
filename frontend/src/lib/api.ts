import type { StreamEvent } from '../types';

export const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

export interface StreamHandle {
  cancel: () => void;
}

/**
 * Opens an SSE connection to a backend check endpoint. Closing the
 * EventSource (via cancel()) drops the underlying HTTP connection, which
 * the backend detects via its request's "close" event and treats as a
 * cancellation — same effect as the macOS app's SIGTERM-based cancel.
 */
export function startStream(
  path: string,
  params: Record<string, string | number>,
  onEvent: (event: StreamEvent) => void,
  onError: (message: string) => void
): StreamHandle {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const es = new EventSource(`${API_BASE}${path}?${query.toString()}`);

  let finished = false;

  es.onmessage = (msg) => {
    try {
      const event = JSON.parse(msg.data) as StreamEvent;
      onEvent(event);
      if (event.type === 'done' || event.type === 'error') {
        finished = true;
        es.close();
      }
    } catch {
      // Ignore malformed lines — defensive against stray stream noise.
    }
  };

  es.onerror = () => {
    if (finished) return; // Expected: the server closes after "done".
    finished = true;
    onError('Lost connection to the server.');
    es.close();
  };

  return {
    cancel: () => {
      finished = true;
      es.close();
    },
  };
}
