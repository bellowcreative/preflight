import { useCallback, useRef, useState } from 'react';
import { startStream, type StreamHandle } from './api';
import type { StreamEvent } from '../types';

/**
 * Drives one check's SSE connection and the UI-facing state around it —
 * the web equivalent of each tool's Swift Coordinator class. Each tool
 * supplies its own onEvent reducer to build up its specific result shape;
 * this hook only owns the connection lifecycle, log lines, and error state.
 *
 * Cancelling closes the EventSource immediately from the client side (the
 * backend detects the dropped connection and stops/cleans up on its end),
 * so there's no "cancelled" confirmation to wait for the way the macOS
 * app's SIGTERM handshake had — clicking Cancel just ends the run.
 */
export function useCheckStream(onEvent: (event: StreamEvent) => void) {
  const [isRunning, setIsRunning] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<string | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedNormally, setCompletedNormally] = useState(false);
  const handleRef = useRef<StreamHandle | null>(null);

  const log = useCallback((line: string) => {
    setLogLines((prev) => (prev.length > 500 ? [...prev.slice(-499), line] : [...prev, line]));
  }, []);

  const start = useCallback(
    (path: string, params: Record<string, string | number>) => {
      setIsRunning(true);
      setErrorMessage(null);
      setCompletedNormally(false);
      setLogLines([]);
      setCurrentPhase(null);

      handleRef.current = startStream(
        path,
        params,
        (event) => {
          if (event.type === 'phase' && event.phase) setCurrentPhase(event.phase);
          onEvent(event);
          if (event.type === 'done') {
            setCompletedNormally(true);
            setIsRunning(false);
          } else if (event.type === 'error') {
            setErrorMessage(event.message ?? 'Unknown error');
            setIsRunning(false);
          }
        },
        (message) => {
          setErrorMessage(message);
          setIsRunning(false);
        }
      );
    },
    [onEvent]
  );

  const cancel = useCallback(() => {
    handleRef.current?.cancel();
    setIsRunning(false);
    log('Run cancelled.');
  }, [log]);

  const reset = useCallback(() => {
    setErrorMessage(null);
    setCompletedNormally(false);
    setLogLines([]);
    setCurrentPhase(null);
  }, []);

  return { isRunning, currentPhase, logLines, errorMessage, completedNormally, start, cancel, reset, log };
}
