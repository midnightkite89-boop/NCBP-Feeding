// Last good copy of things fetched from the server, so pages still show them with no signal.

const PREFIX = 'smj-cache:';

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // storage full: carry on without the copy
  }
}

/**
 * Runs a query; on success keeps a copy, with no signal returns the copy if it's for the same
 * thing (`tag`, e.g. the week). `stale` is true when the copy was used (or nothing was found).
 */
export async function fetchCached<T>(
  key: string,
  tag: string,
  run: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ data: T | null; stale: boolean }> {
  let res: { data: unknown; error: unknown };
  try {
    res = await run();
  } catch (error) {
    res = { data: null, error };
  }
  if (!res.error && res.data) {
    writeCache(key, { tag, data: res.data });
    return { data: res.data as T, stale: false };
  }
  const copy = readCache<{ tag: string; data: T }>(key);
  return { data: copy?.tag === tag ? copy.data : null, stale: true };
}

/** The kept copy for `tag`, to show at once while a fresh copy loads (reads retry a few times on bad signal) */
export function peekCache<T>(key: string, tag: string): T | null {
  const copy = readCache<{ tag: string; data: T }>(key);
  return copy?.tag === tag ? copy.data : null;
}
