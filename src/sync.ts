// Deciding what to do when a saved change can't be sent.

/**
 * Network problems and sign-in problems are worth retrying; anything else is a real rejection.
 * 42501 (row-level security) only happens here when the request went out without the sign-in,
 * which is what patchy signal does: the sign-in refresh fails, then the save gets through.
 */
export function isRetryable(error: { code?: string; message?: string } | null, online = navigator.onLine): boolean {
  if (!error) return false;
  if (!online) return true;
  if (!error.code) return true;
  if (error.code === '42501' || error.code.startsWith('PGRST3')) return true;
  return /fetch|network|load failed|timed? ?out|jwt|abort/i.test(error.message ?? '');
}
