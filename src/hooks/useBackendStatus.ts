import { useState, useEffect } from 'react';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

export type BackendStatus = 'connected' | 'disconnected' | 'unknown';

/**
 * Polls the YOLO backend /api/health endpoint and returns the real
 * connection status. Never invents a status — reports unknown until the
 * first check completes, then connected/disconnected based on HTTP response.
 */
export function useBackendStatus(pollInterval = 5000) {
  const [status, setStatus] = useState<BackendStatus>('unknown');

  useEffect(() => {
    let active = true;

    const check = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/health`, {
          signal: AbortSignal.timeout(3000),
        });
        if (active) setStatus(res.ok ? 'connected' : 'disconnected');
      } catch {
        if (active) setStatus('disconnected');
      }
    };

    void check();
    const id = setInterval(check, pollInterval);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pollInterval]);

  return status;
}
