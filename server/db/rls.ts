import { sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { getAppDb, getAppHttpDb, usingDedicatedAppRole } from './client.js';

export type TenantRole = 'OWNER' | 'CASHIER';

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: TenantRole;
  displayName: string;
}

export type AppTx = Parameters<Parameters<ReturnType<typeof getAppDb>['transaction']>[0]>[0];
export type AppHttpDb = ReturnType<typeof getAppHttpDb>;

function isTransientWsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const cause = (err as { cause?: unknown }).cause;
  const target = cause && typeof cause === 'object' ? cause : err;
  const type = (target as { type?: string }).type;
  const code = (target as { code?: string }).code;
  return type === 'error' || code === 'ECONNRESET' || code === 'ETIMEDOUT';
}

/**
 * Executes a batch of read-only tenant queries inside a single-round-trip
 * Neon HTTP transaction under the non-BYPASSRLS `restaurantos_app` role.
 * Collapses BEGIN + set_config + N sequential SELECTs + COMMIT into 1 HTTPS call.
 */
export async function withTenantReadBatch<
  const TQueries extends readonly [BatchItem<'pg'>, ...BatchItem<'pg'>[]],
>(
  ctx: TenantContext,
  buildQueries: (db: AppHttpDb | AppTx) => TQueries
): Promise<{ [K in keyof TQueries]: Awaited<TQueries[K]> }> {
  if (usingDedicatedAppRole()) {
    const httpDb = getAppHttpDb();
    const setConfigQuery = httpDb.execute(
      sql`SELECT
        set_config('app.current_tenant_id', ${ctx.tenantId}, true),
        set_config('app.current_user_id', ${ctx.userId}, true),
        set_config('app.current_role', ${ctx.role}, true)`
    );
    const queries = buildQueries(httpDb);
    const batchResults = await httpDb.batch([
      setConfigQuery,
      ...(queries as unknown as [BatchItem<'pg'>, ...BatchItem<'pg'>[]]),
    ]);
    return batchResults.slice(1) as { [K in keyof TQueries]: Awaited<TQueries[K]> };
  }

  return withTenantTx(ctx, async (tx) => {
    const queries = buildQueries(tx);
    const resolved = await Promise.all(queries as unknown as Promise<unknown>[]);
    return resolved as unknown as { [K in keyof TQueries]: Awaited<TQueries[K]> };
  });
}

/**
 * Executes a database callback inside a transaction scoped strictly to one tenant
 * and one authenticated role.
 *
 * Uses transaction-local `set_config(..., true)` so pooled Neon connections never
 * leak tenant state across requests, and enforces PostgreSQL Row-Level Security
 * via the non-BYPASSRLS `restaurantos_app` role.
 */
export async function withTenantTx<T>(
  ctx: TenantContext,
  callback: (tx: AppTx) => Promise<T>
): Promise<T> {
  const runOnce = () => {
    const db = getAppDb();
    return db.transaction(async (tx) => {
      if (!usingDedicatedAppRole()) {
        await tx.execute(sql`SET LOCAL ROLE restaurantos_app`);
      }
      await tx.execute(
        sql`SELECT
          set_config('app.current_tenant_id', ${ctx.tenantId}, true),
          set_config('app.current_user_id', ${ctx.userId}, true),
          set_config('app.current_role', ${ctx.role}, true)`
      );
      return callback(tx);
    });
  };

  try {
    return await runOnce();
  } catch (err) {
    if (isTransientWsError(err)) {
      return await runOnce();
    }
    throw err;
  }
}
