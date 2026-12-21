const SESSION_STORAGE_KEY = 'lifemaster_active_session_id';
let memoryFallbackId: string | null = null;

function generateSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `sess-${Date.now()}-${rand}`;
}

/**
 * Returns a stable session ID for the current browser tab so login,
 * module-open activity events, RTDB presence connections, and logout
 * all correlate cleanly to the same session.
 */
export function getClientSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const next = generateSessionId();
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, next);
    return next;
  } catch {
    if (!memoryFallbackId) memoryFallbackId = generateSessionId();
    return memoryFallbackId;
  }
}

export function resetClientSessionId(): string {
  const next = generateSessionId();
  memoryFallbackId = next;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  return next;
}
