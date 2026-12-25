export const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const API_KEY_STORAGE = 'margam_api_key';

/**
 * Optional operator-supplied API key for state-changing requests.
 * Stored only in this browser tab's sessionStorage — never in source code,
 * VITE_ variables, or localStorage. Leave empty when the backend runs
 * without MARGAM_API_KEY.
 */
export function getSessionApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(API_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setSessionApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (key.trim()) {
      window.sessionStorage.setItem(API_KEY_STORAGE, key.trim());
    } else {
      window.sessionStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // sessionStorage unavailable (private mode) — ignore
  }
}

export function authHeaders(): Record<string, string> {
  const key = getSessionApiKey();
  return key ? { 'X-API-Key': key } : {};
}

export function parseApiError(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
    if (typeof obj.detail === 'string' && obj.detail.trim()) return obj.detail;
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
    if (Array.isArray(obj.detail) && obj.detail.length > 0) {
      const first = obj.detail[0] as Record<string, unknown>;
      if (first && typeof first.msg === 'string') return first.msg;
    }
  }
  return fallback;
}

export async function fetchJson<T = any>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<T> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...authHeaders(), ...(init.headers || {}) },
      signal: init.signal ?? controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      throw new Error(
        res.status === 401
          ? 'Backend requires an API key. Enter it in Settings → Backend Connection.'
          : parseApiError(data, `Request failed (HTTP ${res.status})`)
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out while reaching the YOLO backend.');
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}
