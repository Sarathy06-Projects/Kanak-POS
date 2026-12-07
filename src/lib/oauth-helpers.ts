import { getSafeNextPath } from './safe-redirect';

export interface GoogleOAuthCallbacks {
  callbackURL: string;
  newUserCallbackURL: string;
  errorCallbackURL: string;
}

export function buildGoogleOAuthCallbacks(
  origin: string,
  rawNextPath?: string | null,
  mode: 'signin' | 'signup' = 'signin'
): GoogleOAuthCallbacks {
  const safeNext = getSafeNextPath(rawNextPath ?? null);
  const callbackURL = `${origin}${safeNext || '/dashboard'}`;
  const newUserCallbackURL = `${origin}/onboarding${
    safeNext ? `?next=${encodeURIComponent(safeNext)}` : ''
  }`;

  const errParams = new URLSearchParams();
  if (mode === 'signup') errParams.set('mode', 'signup');
  if (safeNext) errParams.set('next', safeNext);
  const errQuery = errParams.toString();
  const errorCallbackURL = `${origin}/auth${errQuery ? `?${errQuery}` : ''}`;

  return {
    callbackURL,
    newUserCallbackURL,
    errorCallbackURL,
  };
}

export function formatOAuthCallbackError(
  rawError?: string | null,
  rawDescription?: string | null
): string {
  const code = (rawError || '').trim().toLowerCase();
  const desc = (rawDescription || '').trim();

  if (code === 'access_denied' || code === 'user_cancelled' || code === 'cancelled') {
    return 'Google sign-in was cancelled. You can try again or sign in with your email.';
  }

  if (
    code === 'state_mismatch' ||
    code === 'state_not_found' ||
    code === 'invalid_state' ||
    code === 'please_restart_the_process'
  ) {
    return 'Your Google sign-in session expired or became invalid. Please try continuing with Google again.';
  }

  if (
    code === 'invalid_callback_request' ||
    code === 'no_code' ||
    code === 'no_callback_url' ||
    code === 'oauth_code_missing'
  ) {
    return 'Invalid Google sign-in callback. Please start the sign-in flow again.';
  }

  if (
    code === 'account_not_linked' ||
    code === 'unable_to_link_account' ||
    code === 'email_not_verified' ||
    code === 'email_does_not_match'
  ) {
    return 'Could not link your Google account because the email address is unverified or could not be matched safely.';
  }

  if (code === 'email_not_found') {
    return 'Google did not provide an email address for this account. Please sign in with email instead.';
  }

  if (
    code === 'invalid_client' ||
    code === 'unauthorized_client' ||
    code === 'provider_not_found' ||
    code === 'unable_to_get_user_info' ||
    code === 'failed_to_get_user_info'
  ) {
    return 'Google Sign-In is temporarily unavailable due to provider configuration. Please try email sign-in or contact support.';
  }

  if (desc && desc.length <= 180 && !desc.includes('client_secret')) {
    return desc;
  }

  return 'Google sign-in failed. Please try again.';
}
