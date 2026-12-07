import { createAuthClient } from '@neon/neon-js/auth';
import { BetterAuthReactAdapter } from '@neon/neon-js/auth/react/adapters';
import { buildGoogleOAuthCallbacks, formatOAuthCallbackError } from './oauth-helpers';

export { buildGoogleOAuthCallbacks, formatOAuthCallbackError };

const neonAuthUrl = import.meta.env.VITE_NEON_AUTH_URL;
if (!neonAuthUrl) {
  throw new Error('VITE_NEON_AUTH_URL environment variable is required');
}

export const authClient = createAuthClient(neonAuthUrl, {
  adapter: BetterAuthReactAdapter({
    fetchOptions: {
      credentials: 'include',
    },
  }),
});

const AUTH_SESSION_HINT_KEY = 'kanak.hasSession';

export function hasAuthSessionHint(): boolean {
  try {
    return localStorage.getItem(AUTH_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAuthSessionHint(active: boolean) {
  try {
    if (active) {
      localStorage.setItem(AUTH_SESSION_HINT_KEY, '1');
    } else {
      localStorage.removeItem(AUTH_SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let fallbackToken: string | null = null;
let cachedJwt: { token: string; expMs: number } | null = null;
let inFlightTokenPromise: Promise<string | null> | null = null;

function decodeJwtExpMs(jwt: string): number {
  try {
    const payloadB64 = jwt.split('.')[1];
    if (!payloadB64) return Date.now() + 5 * 60 * 1000;
    const normalized = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(normalized)) as { exp?: number };
    if (typeof json.exp === 'number' && Number.isFinite(json.exp)) {
      return json.exp * 1000;
    }
  } catch {
    // fallback if payload is non-standard
  }
  return Date.now() + 5 * 60 * 1000;
}

function storeJwtInMemory(jwt: string) {
  fallbackToken = jwt;
  cachedJwt = {
    token: jwt,
    expMs: decodeJwtExpMs(jwt),
  };
  setAuthSessionHint(true);
}

export function setFallbackSessionToken(token: string | null) {
  if (token === null) {
    fallbackToken = null;
    cachedJwt = null;
    inFlightTokenPromise = null;
    return;
  }
  if (token.split('.').length === 3) {
    storeJwtInMemory(token);
  }
}

interface AuthResult<TData = Record<string, unknown>> {
  data?: TData | null;
  error?: unknown;
}

interface EmailOtpApi {
  sendVerificationOtp: (input: {
    email: string;
    type: 'email-verification' | 'sign-in' | 'forget-password';
  }) => Promise<AuthResult<{ success?: boolean }>>;
  verifyEmail: (input: {
    email: string;
    otp: string;
  }) => Promise<AuthResult<{ status?: boolean; token?: string | null; user?: unknown }>>;
}

function getEmailOtpApi(): EmailOtpApi {
  return (authClient as unknown as { emailOtp: EmailOtpApi }).emailOtp;
}

export async function sendEmailVerificationOtp(email: string) {
  const res = await getEmailOtpApi().sendVerificationOtp({
    email: email.trim().toLowerCase(),
    type: 'email-verification',
  });
  if (res?.error) {
    throw res.error;
  }
  return res?.data;
}

export async function verifyEmailWithOtp(email: string, otp: string) {
  const res = await getEmailOtpApi().verifyEmail({
    email: email.trim().toLowerCase(),
    otp: otp.trim(),
  });
  if (res?.error) {
    throw res.error;
  }
  return res?.data;
}

export interface ParsedAuthError {
  code: string;
  status?: number;
  message: string;
}

export function parseAuthError(err: unknown, fallbackMessage = 'Authentication failed'): ParsedAuthError {
  if (!err || typeof err !== 'object') {
    return {
      code: '',
      message: typeof err === 'string' && err.trim() ? err : fallbackMessage,
    };
  }

  const record = err as Record<string, unknown>;
  const nested =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : null;

  const rawCode =
    (typeof nested?.code === 'string' && nested.code) ||
    (typeof record.code === 'string' && record.code) ||
    '';

  const status =
    typeof nested?.status === 'number'
      ? nested.status
      : typeof record.status === 'number'
        ? record.status
        : undefined;

  const message =
    (typeof nested?.message === 'string' && nested.message.trim()) ||
    (typeof record.message === 'string' && record.message.trim()) ||
    fallbackMessage;

  return {
    code: rawCode.toUpperCase(),
    status,
    message,
  };
}

export function isEmailNotVerifiedError(err: unknown): boolean {
  const { code, status, message } = parseAuthError(err, '');
  if (code === 'EMAIL_NOT_VERIFIED' || code === 'EMAIL_NOT_CONFIRMED') {
    return true;
  }
  const lower = message.toLowerCase();
  if (
    lower.includes('email not verified') ||
    lower.includes('verify your email') ||
    lower.includes('email not confirmed') ||
    (status === 403 && lower.includes('verif'))
  ) {
    return true;
  }
  return false;
}

export function formatOtpErrorMessage(err: unknown, fallback = 'Verification failed'): string {
  const { code, status, message } = parseAuthError(err, fallback);
  if (code === 'INVALID_OTP') {
    return 'Invalid verification code. Please check your email and try again.';
  }
  if (code === 'OTP_EXPIRED') {
    return 'This verification code has expired. Click Resend code to receive a new one.';
  }
  if (code === 'TOO_MANY_ATTEMPTS' || code === 'OVER_REQUEST_RATE_LIMIT' || status === 429) {
    return 'Too many attempts. Please wait a moment or request a new verification code.';
  }
  return message || fallback;
}

async function fetchFreshJwt(forceRefresh: boolean): Promise<string | null> {
  try {
    const tokenApi = (
      authClient as unknown as {
        token?: () => Promise<{ data?: { token?: string } }>;
      }
    ).token;

    // On forced post-login / OTP refresh, try direct JWT token endpoint first using the
    // just-set session cookie to save an extra round trip to US-East Neon Auth.
    if (forceRefresh && tokenApi) {
      const jwtRes = await tokenApi().catch(() => null);
      const jwt = jwtRes?.data?.token;
      if (jwt && jwt.split('.').length === 3) {
        storeJwtInMemory(jwt);
        return jwt;
      }
    }

    const res = forceRefresh
      ? await authClient.getSession({
          fetchOptions: { headers: { 'X-Force-Fetch': '1' } },
        })
      : await authClient.getSession();
    const session = res?.data?.session;
    if (!session) {
      setFallbackSessionToken(null);
      setAuthSessionHint(false);
      return null;
    }

    const token = session.token;
    if (token && token.split('.').length === 3) {
      storeJwtInMemory(token);
      return token;
    }

    if (tokenApi) {
      const jwtRes = await tokenApi();
      const jwt = jwtRes?.data?.token;
      if (jwt && jwt.split('.').length === 3) {
        storeJwtInMemory(jwt);
        return jwt;
      }
    }
  } catch {
    // Fall back to cached in-memory JWT if still valid
  }
  return fallbackToken;
}

export async function getActiveSessionToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedJwt && cachedJwt.expMs > Date.now() + 30_000) {
    return cachedJwt.token;
  }

  if (!forceRefresh && inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  const promise = fetchFreshJwt(forceRefresh).finally(() => {
    if (inFlightTokenPromise === promise) {
      inFlightTokenPromise = null;
    }
  });
  inFlightTokenPromise = promise;
  return promise;
}

interface SocialSignInApi {
  social: (input: {
    provider: 'google';
    callbackURL: string;
    newUserCallbackURL?: string;
    errorCallbackURL?: string;
  }) => Promise<AuthResult<{ url?: string; redirect?: boolean }>>;
}

export async function signInWithGoogle(options: {
  nextPath?: string | null;
  mode?: 'signin' | 'signup';
}): Promise<void> {
  const origin = window.location.origin;
  const { callbackURL, newUserCallbackURL, errorCallbackURL } = buildGoogleOAuthCallbacks(
    origin,
    options.nextPath,
    options.mode ?? 'signin'
  );

  // Set session hint before external OAuth redirect so AuthContext checks session on return
  setAuthSessionHint(true);

  const signInApi = authClient.signIn as unknown as SocialSignInApi;
  const res = await signInApi.social({
    provider: 'google',
    callbackURL,
    newUserCallbackURL,
    errorCallbackURL,
  });

  if (res?.error) {
    setAuthSessionHint(false);
    throw res.error;
  }

  const redirectUrl = res?.data?.url;
  if (redirectUrl && typeof redirectUrl === 'string') {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(redirectUrl);
    } catch {
      setAuthSessionHint(false);
      throw new Error('Invalid OAuth authorization URL returned by auth server');
    }
    if (parsedUrl.protocol !== 'https:') {
      setAuthSessionHint(false);
      throw new Error('Unsafe OAuth authorization URL protocol');
    }
    window.location.assign(parsedUrl.toString());
  }
}
