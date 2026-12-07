import { describe, expect, it, vi } from 'vitest';
import {
  buildGoogleOAuthCallbacks,
  formatOAuthCallbackError,
} from '../src/lib/oauth-helpers';
import { getSafeNextPath } from '../src/lib/safe-redirect';

describe('Google SSO helpers and OAuth security workflows', () => {
  it('1. builds safe callbackURL, newUserCallbackURL (/onboarding), and errorCallbackURL for new users', () => {
    const callbacks = buildGoogleOAuthCallbacks('https://kanakpos.resonance.org.in', null, 'signup');
    expect(callbacks.callbackURL).toBe('https://kanakpos.resonance.org.in/dashboard');
    expect(callbacks.newUserCallbackURL).toBe('https://kanakpos.resonance.org.in/onboarding');
    expect(callbacks.errorCallbackURL).toBe('https://kanakpos.resonance.org.in/auth?mode=signup');
  });

  it('2 & 10. preserves safe internal nextPath across OAuth redirect and rejects open redirects', () => {
    const safeCallbacks = buildGoogleOAuthCallbacks(
      'http://localhost:5173',
      '/billing?table=123',
      'signin'
    );
    expect(safeCallbacks.callbackURL).toBe('http://localhost:5173/billing?table=123');
    expect(safeCallbacks.newUserCallbackURL).toBe(
      'http://localhost:5173/onboarding?next=%2Fbilling%3Ftable%3D123'
    );
    expect(safeCallbacks.errorCallbackURL).toBe(
      'http://localhost:5173/auth?next=%2Fbilling%3Ftable%3D123'
    );

    expect(getSafeNextPath('https://evil.example/steal')).toBeNull();
    expect(getSafeNextPath('//evil.example/steal')).toBeNull();
    const evilCallbacks = buildGoogleOAuthCallbacks(
      'https://kanakpos.resonance.org.in',
      'https://evil.example/steal',
      'signin'
    );
    expect(evilCallbacks.callbackURL).toBe('https://kanakpos.resonance.org.in/dashboard');
  });

  it('4. handles user-cancelled Google authentication gracefully', () => {
    const msg = formatOAuthCallbackError('access_denied', 'User denied access');
    expect(msg).toMatch(/cancelled/i);
  });

  it('5. handles invalid OAuth credentials / provider configuration errors without leaking secrets', () => {
    expect(formatOAuthCallbackError('invalid_client', 'client_secret_mismatch')).toMatch(
      /unavailable due to provider configuration/i
    );
    expect(formatOAuthCallbackError('provider_not_found')).toMatch(
      /unavailable due to provider configuration/i
    );
    // Must never echo client_secret back even as fallback description
    expect(formatOAuthCallbackError('unknown_error', 'bad client_secret value')).not.toContain(
      'client_secret'
    );
  });

  it('6. handles invalid OAuth callback parameters', () => {
    expect(formatOAuthCallbackError('invalid_callback_request')).toMatch(/invalid google sign-in callback/i);
    expect(formatOAuthCallbackError('no_code')).toMatch(/invalid google sign-in callback/i);
    expect(formatOAuthCallbackError('no_callback_url')).toMatch(/invalid google sign-in callback/i);
  });

  it('7. handles expired or invalid OAuth state (CSRF protection)', () => {
    expect(formatOAuthCallbackError('state_mismatch')).toMatch(/expired or became invalid/i);
    expect(formatOAuthCallbackError('state_not_found')).toMatch(/expired or became invalid/i);
    expect(formatOAuthCallbackError('please_restart_the_process')).toMatch(
      /expired or became invalid/i
    );
  });

  it('3 & 8. enforces verified-email linking and duplicate account protection error messages', () => {
    expect(formatOAuthCallbackError('account_not_linked')).toMatch(/unverified or could not be matched/i);
    expect(formatOAuthCallbackError('email_not_verified')).toMatch(/unverified/i);
    expect(formatOAuthCallbackError('email_not_found')).toMatch(/did not provide an email/i);
  });

  it('9. invokes Neon Auth signIn.social with google provider and only standard OIDC flow (no extra scopes)', async () => {
    const mockSocial = vi.fn().mockResolvedValue({
      data: {
        url: 'https://accounts.google.com/o/oauth2/v2/auth?scope=openid%20email%20profile',
        redirect: true,
      },
      error: null,
    });

    const assignMock = vi.fn();
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:5173', assign: assignMock },
    });
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });

    vi.resetModules();
    vi.doMock('@neon/neon-js/auth', () => ({
      createAuthClient: () => ({
        signIn: { social: mockSocial },
        getSession: vi.fn(),
        signOut: vi.fn(),
      }),
    }));
    vi.doMock('@neon/neon-js/auth/react/adapters', () => ({
      BetterAuthReactAdapter: () => ({}),
    }));

    // Ensure import.meta.env.VITE_NEON_AUTH_URL is defined for module load
    (import.meta as unknown as { env: Record<string, string> }).env.VITE_NEON_AUTH_URL =
      'https://ep-dark-butterfly-bed24w62.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth';

    const { signInWithGoogle } = await import('../src/lib/auth');
    await signInWithGoogle({ nextPath: '/billing', mode: 'signin' });

    expect(mockSocial).toHaveBeenCalledTimes(1);
    expect(mockSocial).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: 'http://localhost:5173/billing',
      newUserCallbackURL: 'http://localhost:5173/onboarding?next=%2Fbilling',
      errorCallbackURL: 'http://localhost:5173/auth?next=%2Fbilling',
    });
    expect(assignMock).toHaveBeenCalledWith(
      'https://accounts.google.com/o/oauth2/v2/auth?scope=openid%20email%20profile'
    );

    vi.unstubAllGlobals();
    vi.doUnmock('@neon/neon-js/auth');
    vi.doUnmock('@neon/neon-js/auth/react/adapters');
  });
});
