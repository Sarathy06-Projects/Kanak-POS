import { and, eq } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { getAdminHttpDb } from '../db/client.js';
import type { TenantContext, TenantRole } from '../db/rls.js';
import { restaurants, tenantMemberships } from '../db/schema.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface MembershipSummary {
  restaurantId: string;
  restaurantName: string;
  role: TenantRole;
  displayName: string;
  currency: string;
  timezone: string;
}

export type RestaurantRow = typeof restaurants.$inferSelect;

export type AppEnv = {
  Variables: {
    authUser: AuthUser;
    tenantCtx: TenantContext | null;
    memberships: MembershipSummary[];
    activeRestaurant: RestaurantRow | null;
  };
};

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedAuthOrigin: string | null = null;

function getJwksVerifier() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) {
    throw new Error('NEON_AUTH_BASE_URL is not configured');
  }
  if (!cachedJwks || !cachedAuthOrigin) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const jwksUrl = process.env.NEON_AUTH_JWKS_URL || `${cleanBase}/.well-known/jwks.json`;
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl), {
      cacheMaxAge: 60 * 60 * 1000,
      cooldownDuration: 30 * 1000,
    });
    cachedAuthOrigin = new URL(cleanBase).origin;
  }
  return { jwks: cachedJwks, origin: cachedAuthOrigin };
}

export async function verifyNeonAuthJwt(token: string): Promise<AuthUser> {
  const { jwks, origin } = getJwksVerifier();
  const { payload }: { payload: JWTPayload } = await jwtVerify(token, jwks, {
    algorithms: ['EdDSA'],
    issuer: origin,
    audience: origin,
  });

  if (!payload.sub) {
    throw new Error('Token missing subject claim');
  }

  return {
    id: String(payload.sub),
    email: typeof payload.email === 'string' ? payload.email : '',
    name:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : typeof payload.email === 'string'
          ? payload.email.split('@')[0]
          : 'User',
  };
}

export async function getUserMemberships(
  userId: string,
  includeRestaurant = false
): Promise<{ memberships: MembershipSummary[]; restaurantsById: Map<string, RestaurantRow> }> {
  const adminDb = getAdminHttpDb();
  if (includeRestaurant) {
    const rows = await adminDb
      .select({
        membership: tenantMemberships,
        restaurant: restaurants,
      })
      .from(tenantMemberships)
      .innerJoin(restaurants, eq(tenantMemberships.restaurantId, restaurants.id))
      .where(and(eq(tenantMemberships.userId, userId), eq(tenantMemberships.status, 'ACTIVE')));

    const restaurantsById = new Map<string, RestaurantRow>();
    const memberships = rows.map((r) => {
      restaurantsById.set(r.restaurant.id, r.restaurant);
      return {
        restaurantId: r.membership.restaurantId,
        restaurantName: r.restaurant.name,
        role: r.membership.role as TenantRole,
        displayName: r.membership.displayName,
        currency: r.restaurant.currency,
        timezone: r.restaurant.timezone,
      };
    });
    return { memberships, restaurantsById };
  }

  const rows = await adminDb
    .select({
      restaurantId: tenantMemberships.restaurantId,
      restaurantName: restaurants.name,
      role: tenantMemberships.role,
      displayName: tenantMemberships.displayName,
      currency: restaurants.currency,
      timezone: restaurants.timezone,
    })
    .from(tenantMemberships)
    .innerJoin(restaurants, eq(tenantMemberships.restaurantId, restaurants.id))
    .where(and(eq(tenantMemberships.userId, userId), eq(tenantMemberships.status, 'ACTIVE')));

  return {
    memberships: rows.map((r) => ({
      ...r,
      role: r.role as TenantRole,
    })),
    restaurantsById: new Map(),
  };
}

export async function authMiddleware(c: Context<AppEnv>, next: Next) {
  const header = c.req.header('Authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: 'Authentication required' }, 401);
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return c.json({ error: 'Authentication required' }, 401);
  }

  let user: AuthUser;
  try {
    user = await verifyNeonAuthJwt(token);
  } catch (err) {
    console.error('JWT verification failed:', err instanceof Error ? err.message : err);
    return c.json({ error: 'Invalid or expired session token' }, 401);
  }

  const isMeRoute = c.req.path === '/api/me';
  const { memberships, restaurantsById } = await getUserMemberships(user.id, isMeRoute);
  const requestedTenantId = c.req.header('X-Tenant-Id')?.trim();

  let activeMembership: MembershipSummary | undefined;
  if (requestedTenantId) {
    activeMembership = memberships.find((m) => m.restaurantId === requestedTenantId);
    if (!activeMembership) {
      // Allow /api/me to recover gracefully from a stale client-side tenant ID
      // while strictly rejecting stale/cross-tenant headers on all other endpoints.
      if (isMeRoute) {
        activeMembership = memberships[0];
      } else {
        return c.json({ error: 'Access denied to requested restaurant tenant' }, 403);
      }
    }
  } else {
    activeMembership = memberships[0];
  }

  c.set('authUser', user);
  c.set('memberships', memberships);
  c.set(
    'activeRestaurant',
    activeMembership ? (restaurantsById.get(activeMembership.restaurantId) ?? null) : null
  );
  c.set(
    'tenantCtx',
    activeMembership
      ? {
          tenantId: activeMembership.restaurantId,
          userId: user.id,
          role: activeMembership.role,
          displayName: activeMembership.displayName || user.name,
        }
      : null
  );

  await next();
}

export async function requireTenant(c: Context<AppEnv>, next: Next) {
  const tenantCtx = c.get('tenantCtx');
  if (!tenantCtx) {
    return c.json({ error: 'Restaurant onboarding required before accessing this resource' }, 403);
  }
  await next();
}

export async function requireOwner(c: Context<AppEnv>, next: Next) {
  const tenantCtx = c.get('tenantCtx');
  if (!tenantCtx) {
    return c.json({ error: 'Restaurant onboarding required' }, 403);
  }
  if (tenantCtx.role !== 'OWNER') {
    return c.json({ error: 'Only restaurant owners can perform this action' }, 403);
  }
  await next();
}
