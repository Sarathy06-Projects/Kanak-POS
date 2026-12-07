# Sign in with Google (Google OAuth 2.0 / OpenID Connect) Setup

## Architecture

KANAK POS uses **Neon Managed Better Auth** (`@neon/neon-js/auth` + `BetterAuthReactAdapter`) for authentication and **Hono + `jose`** for EdDSA JWT verification against Neon Auth's JWKS endpoint.

1. User clicks **Continue with Google** on `/auth` ([`AuthPage.tsx`](../src/pages/AuthPage.tsx)).
2. [`signInWithGoogle`](../src/lib/auth.ts) invokes `authClient.signIn.social({ provider: 'google', callbackURL, newUserCallbackURL, errorCallbackURL })` requesting only `openid`, `email`, and `profile`.
3. Neon Managed Better Auth generates a signed OAuth `state`, PKCE `code_verifier`, and OIDC `nonce`, and redirects the browser to Google's authorization endpoint.
4. Google redirects back to `{NEON_AUTH_BASE_URL}/callback/google`.
5. Neon Managed Better Auth verifies `state`, PKCE, and ID token `nonce`, checks verified email status, creates or links the `neon_auth.user` + `neon_auth.account` (`providerId = 'google'`), sets an HTTP-only `Secure; SameSite` session cookie, and redirects to `newUserCallbackURL` (`/onboarding`) or `callbackURL` (`/dashboard` or safe `next` path).
6. [`AuthContext`](../src/contexts/AuthContext.tsx) retrieves the active session and EdDSA JWT, then calls `GET /api/me` to load the user's restaurant memberships and tenant RLS context.

## Database Integration

All user, session, and linked provider records live in Neon's managed `neon_auth` schema:
- `neon_auth.user` (`id`, `name`, `email`, `emailVerified`, `image`)
- `neon_auth.account` (`id`, `accountId` = Google `sub`, `providerId` = `'google'`, `userId`, `idToken`, `scope`, …)
- `neon_auth.session` (`id`, `token`, `userId`, `expiresAt`, `ipAddress`, `userAgent`)
- `public.tenant_memberships.user_id` references `neon_auth.user(id)`

Google Client ID and Client Secret are stored inside Neon Auth branch configuration—never in application database tables, frontend code, or Git.

## Environment Variables

Application env vars (`.env` / Vercel):
- `VITE_NEON_AUTH_URL` — Neon Auth base URL for the React client
- `NEON_AUTH_BASE_URL` — Neon Auth issuer/base URL for JWT verification
- `NEON_AUTH_JWKS_URL` — Neon Auth JWKS endpoint (`{NEON_AUTH_BASE_URL}/.well-known/jwks.json`)

No `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` env vars are needed in Vercel or `.env` because Neon Managed Better Auth holds the OAuth client credentials securely per branch.

## Google Cloud Console Configuration

- **Application type:** Web application
- **Authorized JavaScript origins:**
  - `http://localhost:5173`
  - `https://kanakpos.resonance.org.in`
  - `https://kanak-eta.vercel.app`
  - `https://ep-dark-butterfly-bed24w62.neonauth.c-9.us-east-2.aws.neon.tech`
- **Authorized redirect URI:**
  - `https://ep-dark-butterfly-bed24w62.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth/callback/google`
- **Scopes:** `openid`, `email`, `profile`
- **OAuth Consent Screen:** Fill App name (`KANAK POS`), support email, developer contact email, authorized domains (`resonance.org.in`, `vercel.app`, `neon.tech`), and **Publish App** before general user rollout.

## Local Testing

1. Start local dev servers: `npm run dev`
2. Open `http://localhost:5173/auth`
3. Click **Continue with Google** on either Sign In or Create Account
4. Verify:
   - New Google user lands on `/onboarding`
   - Returning Google user lands on `/dashboard`
   - Refreshing the browser preserves the session
   - Cancelling on Google consent screen returns to `/auth` with a clear cancellation notice
   - Signing out clears the session and redirects to `/auth`

## Production Deployment (Vercel)

1. Confirm `VITE_NEON_AUTH_URL`, `NEON_AUTH_BASE_URL`, and `NEON_AUTH_JWKS_URL` are set in Vercel Environment Variables.
2. Confirm Neon Auth Trusted Domains include your production origins (`https://kanakpos.resonance.org.in`, `https://kanak-eta.vercel.app`).
3. Confirm Google OAuth consent screen status is **In production** (Published) if non-test users will sign in.
4. Deploy (`vercel --prod` or git push).
