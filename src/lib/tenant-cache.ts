interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  ttlMs: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function makeKey(tenantId: string, resource: string): string {
  return `${tenantId}:${resource}`;
}

export function peekTenantCache<T>(tenantId: string | null | undefined, resource: string): {
  value: T;
  isStale: boolean;
} | null {
  if (!tenantId) return null;
  const entry = cacheStore.get(makeKey(tenantId, resource)) as CacheEntry<T> | undefined;
  if (!entry) return null;
  return {
    value: entry.value,
    isStale: Date.now() - entry.fetchedAt > entry.ttlMs,
  };
}

export function setTenantCache<T>(
  tenantId: string | null | undefined,
  resource: string,
  value: T,
  ttlMs: number
) {
  if (!tenantId) return;
  cacheStore.set(makeKey(tenantId, resource), {
    value,
    fetchedAt: Date.now(),
    ttlMs,
  });
}

export function invalidateTenantCache(
  tenantId: string | null | undefined,
  ...resources: string[]
) {
  if (!tenantId) return;
  for (const resource of resources) {
    const k = makeKey(tenantId, resource);
    cacheStore.delete(k);
    inFlightRequests.delete(k);
  }
}

export function clearAllTenantCaches() {
  cacheStore.clear();
  inFlightRequests.clear();
}

export async function fetchWithTenantCache<T>(
  tenantId: string | null | undefined,
  resource: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  if (!tenantId) {
    return fetcher();
  }

  const key = makeKey(tenantId, resource);
  if (!forceRefresh) {
    const cached = peekTenantCache<T>(tenantId, resource);
    if (cached && !cached.isStale) {
      return cached.value;
    }
    const existing = inFlightRequests.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }
  }

  const promise = fetcher()
    .then((data) => {
      setTenantCache(tenantId, resource, data, ttlMs);
      return data;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === promise) {
        inFlightRequests.delete(key);
      }
    });

  inFlightRequests.set(key, promise);
  return promise;
}
