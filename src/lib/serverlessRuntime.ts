import path from 'node:path';

export interface FlushResult {
  ok: boolean;
  error?: string;
}

export interface FlushController {
  markDirty: () => void;
  isDirty: () => boolean;
  isFlushing: () => boolean;
  flush: () => Promise<FlushResult>;
}

/**
 * Detects whether the server is running inside a Vercel serverless environment.
 */
export function isVercelEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL && env.VERCEL !== '0' && env.VERCEL !== 'false');
}

/**
 * Chooses a writable local cache directory.
 * Vercel's deployment filesystem is read-only; only /tmp is writable between warm invocations.
 */
export function resolveDataDir(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
): string {
  if (isVercelEnvironment(env)) {
    return path.join('/tmp', 'wealthtools-data');
  }
  return path.resolve(cwd, '.data');
}

/**
 * Returns true for paths that need fresh Supabase state before executing on serverless runtimes.
 */
export function shouldHydrateBeforeRequest(urlPath: string): boolean {
  const clean = (urlPath || '').split('?')[0];
  return clean.startsWith('/api/') || clean.startsWith('/s/');
}

/**
 * Returns true for mutating API requests that must flush dirty state synchronously
 * before the HTTP response finishes on serverless runtimes.
 */
export function shouldFlushAfterRequest(method: string, urlPath: string): boolean {
  const upper = (method || '').toUpperCase();
  if (upper !== 'POST' && upper !== 'PUT' && upper !== 'PATCH' && upper !== 'DELETE') {
    return false;
  }
  const clean = (urlPath || '').split('?')[0];
  return clean.startsWith('/api/');
}

/**
 * Coordinates durable state flushing to Supabase without dropped updates or
 * overlapping writes. If a mutation marks state dirty while a sync is already
 * running, flush() automatically runs one more sync pass before resolving.
 */
export function createStateFlushController(
  syncFn: () => Promise<FlushResult>
): FlushController {
  let dirty = false;
  let activePromise: Promise<FlushResult> | null = null;
  let lastResult: FlushResult = { ok: true };

  const runLoop = async (): Promise<FlushResult> => {
    try {
      while (dirty) {
        dirty = false;
        const result = await syncFn();
        lastResult = result;
        if (!result.ok) {
          // Restore dirty so subsequent requests or retries can re-attempt persistence
          dirty = true;
          return result;
        }
      }
      return lastResult;
    } catch (err) {
      dirty = true;
      const msg = err instanceof Error ? err.message : 'State flush failed';
      lastResult = { ok: false, error: msg };
      return lastResult;
    } finally {
      activePromise = null;
    }
  };

  return {
    markDirty() {
      dirty = true;
    },
    isDirty() {
      return dirty;
    },
    isFlushing() {
      return activePromise !== null;
    },
    async flush(): Promise<FlushResult> {
      if (activePromise) {
        await activePromise;
        if (!dirty) {
          return lastResult;
        }
      }
      if (!dirty) {
        return { ok: true };
      }
      activePromise = runLoop();
      return activePromise;
    },
  };
}

export interface FlushableResponse {
  headersSent?: boolean;
  setHeader?: (name: string, value: string) => void;
  json: (...args: any[]) => any;
  send: (...args: any[]) => any;
  end: (...args: any[]) => any;
}

/**
 * Wraps Express response completion methods (json/send/end) so that any dirty
 * database state is flushed synchronously before the HTTP response is dispatched.
 * Prevents Vercel from freezing a lambda before wallet balance updates persist.
 */
export function attachResponseFlushGuard(
  res: FlushableResponse,
  flushFn: () => Promise<FlushResult>,
  onFlushError?: (error: string) => void
): void {
  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);
  const originalEnd = res.end.bind(res);

  let flushed = false;
  let flushPromise: Promise<FlushResult> | null = null;

  const ensureFlushed = (): Promise<FlushResult> => {
    if (flushed) {
      return Promise.resolve({ ok: true });
    }
    if (!flushPromise) {
      flushPromise = flushFn()
        .catch((err) => ({
          ok: false,
          error: err instanceof Error ? err.message : 'State flush failed',
        }))
        .then((result) => {
          flushed = true;
          if (!result.ok) {
            if (result.error && onFlushError) {
              onFlushError(result.error);
            }
            if (!res.headersSent && typeof res.setHeader === 'function') {
              res.setHeader('x-supabase-sync', 'failed');
            }
          }
          return result;
        });
    }
    return flushPromise;
  };

  res.json = function wrappedJson(...args: any[]) {
    if (flushed) {
      return originalJson(...args);
    }
    ensureFlushed().finally(() => {
      originalJson(...args);
    });
    return res;
  };

  res.send = function wrappedSend(...args: any[]) {
    if (flushed) {
      return originalSend(...args);
    }
    ensureFlushed().finally(() => {
      originalSend(...args);
    });
    return res;
  };

  res.end = function wrappedEnd(...args: any[]) {
    if (flushed) {
      return originalEnd(...args);
    }
    ensureFlushed().finally(() => {
      originalEnd(...args);
    });
    return res;
  };
}
