import { neon, Pool } from '@neondatabase/serverless';
import { drizzle as drizzleHttp } from 'drizzle-orm/neon-http';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema.js';

const globalForDb = globalThis as unknown as {
  __adminPool?: Pool;
  __appPool?: Pool;
};

function getAdminConnectionString(): string {
  const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL or DATABASE_URL_POOLED must be configured');
  }
  return connectionString;
}

function getAdminPool(): Pool {
  if (!globalForDb.__adminPool) {
    globalForDb.__adminPool = new Pool({
      connectionString: getAdminConnectionString(),
      max: 5,
      idleTimeoutMillis: 60_000,
    });
    globalForDb.__adminPool.on('error', (err: Error) => {
      console.warn('Neon admin pool idle error (will reconnect on next query):', err?.message || err);
    });
  }
  return globalForDb.__adminPool;
}

function getAppPool(): Pool {
  if (!globalForDb.__appPool) {
    const authUrl = process.env.DATABASE_AUTHENTICATED_URL;
    if (authUrl) {
      globalForDb.__appPool = new Pool({
        connectionString: authUrl,
        max: 10,
        idleTimeoutMillis: 60_000,
      });
      globalForDb.__appPool.on('error', (err: Error) => {
        console.warn('Neon app pool idle error (will reconnect on next query):', err?.message || err);
      });
    } else {
      globalForDb.__appPool = getAdminPool();
    }
  }
  return globalForDb.__appPool;
}

/**
 * Stateless HTTP client for single-statement admin reads (never affected by idle WebSocket drops).
 */
export function getAdminHttpDb() {
  return drizzleHttp(neon(getAdminConnectionString()), { schema });
}

/**
 * Stateless HTTP client bound to the restricted non-BYPASSRLS `restaurantos_app` role.
 * Supports single-round-trip RLS transactions via `db.batch([...])`.
 */
export function getAppHttpDb() {
  const authUrl = process.env.DATABASE_AUTHENTICATED_URL;
  return authUrl ? drizzleHttp(neon(authUrl), { schema }) : getAdminHttpDb();
}

export function getAdminDb() {
  return drizzle(getAdminPool(), { schema });
}

export function getAppDb() {
  return drizzle(getAppPool(), { schema });
}

export const usingDedicatedAppRole = () => Boolean(process.env.DATABASE_AUTHENTICATED_URL);
