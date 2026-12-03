import { sql } from 'drizzle-orm';
import { getAppDb, usingDedicatedAppRole } from './client.js';

export type TenantRole = 'OWNER' | 'CASHIER';

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: TenantRole;
  displayName: string;
}

export type AppTx = Parameters<Parameters<ReturnType<typeof getAppDb>['transaction']>[0]>[0];

function isTransientWsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const cause = (err as { cause?: unknown }).cause;
  const target = cause && typeof cause === 'object' ? cause : err;
  const type = (target as { type?: string }).type;
  const code = (target as { code?: string }).code;
  return type === 'error' || code === 'ECONNRESET' || code === 'ETIMEDOUT';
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
