import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, MailCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  authClient,
  formatOtpErrorMessage,
  getActiveSessionToken,
  isEmailNotVerifiedError,
  parseAuthError,
  sendEmailVerificationOtp,
  verifyEmailWithOtp,
} from '../lib/auth';
import { setStoredTenantId } from '../lib/api';
import { trackEvent } from '../lib/analytics';
import { getSafeNextPath } from '../lib/safe-redirect';
import { KanakLogo } from '../components/KanakLogo';

type AuthStep = 'auth' | 'verify';
type AuthMode = 'signin' | 'signup';

export function AuthPage() {
  const { refreshMe } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get('next'));
  const requestedMode: AuthMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';

  const [step, setStep] = useState<AuthStep>('auth');
  const [mode, setMode] = useState<AuthMode>(requestedMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [verificationEmail, setVerificationEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    setMode(requestedMode);
    setError(null);
    setInfoMessage(null);
  }, [requestedMode]);

  const enterVerificationStep = (
    targetEmail: string,
    notice: string,
    cooldownSeconds: number
  ) => {
    setVerificationEmail(targetEmail);
    setOtpCode('');
    setError(null);
    setInfoMessage(notice);
    setResendCooldown(cooldownSeconds);
    setStep('verify');
  };

  const triggerSendVerificationOtp = async (targetEmail: string) => {
    await sendEmailVerificationOtp(targetEmail);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      setStoredTenantId(null);

      if (mode === 'signup') {
        const res = await authClient.signUp.email({
          name: name.trim() || normalizedEmail.split('@')[0] || 'Owner',
          email: normalizedEmail,
          password,
        });
        if (res?.error) {
          throw res.error;
        }

        const user = res?.data?.user as { emailVerified?: boolean } | undefined;
        const immediateToken =
          user?.emailVerified === true ? await getActiveSessionToken(true) : null;

        if (!immediateToken || user?.emailVerified === false) {
          trackEvent('sign_up', { method: 'email_otp_initiated' });
          enterVerificationStep(
            normalizedEmail,
            `We sent a 6-digit verification code to ${normalizedEmail}. Enter it below within 15 minutes.`,
            15
          );
          showToast('Verification code sent to your email.', 'info');
          return;
        }

        trackEvent('sign_up', { method: 'email' });
        await refreshMe(true);
        showToast('Account created. Welcome to KANAK POS.', 'success');
        if (nextPath) {
          navigate(nextPath, { replace: true });
        }
        return;
      }

      const res = await authClient.signIn.email({
        email: normalizedEmail,
        password,
      });
      if (res?.error) {
        throw res.error;
      }

      trackEvent('login', { method: 'email' });
      await refreshMe(true);
      showToast('Signed in.', 'success');
      if (nextPath && nextPath.startsWith('/')) {
        navigate(nextPath, { replace: true });
      }
    } catch (err) {
      if (mode === 'signin' && isEmailNotVerifiedError(err)) {
        try {
          await triggerSendVerificationOtp(normalizedEmail);
          enterVerificationStep(
            normalizedEmail,
            `Your email isn't verified yet. We sent a fresh 6-digit verification code to ${normalizedEmail}.`,
            30
          );
          showToast('Verification code sent to your email.', 'info');
        } catch (otpErr) {
          enterVerificationStep(
            normalizedEmail,
            `Enter the 6-digit verification code for ${normalizedEmail}, or request a new code below.`,
            0
          );
          setError(formatOtpErrorMessage(otpErr, 'Could not automatically send a new code.'));
        }
        return;
      }

      const parsed = parseAuthError(
        err,
        mode === 'signup' ? 'Sign up failed' : 'Invalid email or password'
      );
      setError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const targetEmail = verificationEmail.trim().toLowerCase();
    const cleanOtp = otpCode.replace(/\D/g, '').trim();

    if (!targetEmail) {
      setError('Enter the email address associated with your account.');
      return;
    }
    if (cleanOtp.length < 6) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setSubmitting(true);
    try {
      setStoredTenantId(null);

      await verifyEmailWithOtp(targetEmail, cleanOtp);

      let token = await getActiveSessionToken(true);
      if (!token && password && targetEmail === email.trim().toLowerCase()) {
        try {
          const signInRes = await authClient.signIn.email({
            email: targetEmail,
            password,
          });
          if (!signInRes?.error) {
            token = await getActiveSessionToken(true);
          }
        } catch {
          // Fall through to sign-in prompt if auto sign-in requires manual login
        }
      }

      if (token) {
        await refreshMe(true);
        showToast('Email verified. Welcome to Kanak POS!', 'success');
        if (nextPath) {
          navigate(nextPath, { replace: true });
        }
        return;
      }

      setEmail(targetEmail);
      setMode('signin');
      setStep('auth');
      setOtpCode('');
      setInfoMessage('Email verified! Enter your password to sign in.');
      showToast('Email verified. You can now sign in.', 'success');
    } catch (err) {
      setError(formatOtpErrorMessage(err, 'Invalid or expired verification code.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    const targetEmail = verificationEmail.trim().toLowerCase();
    if (!targetEmail) {
      setError('Please enter your email address before requesting a verification code.');
      return;
    }
    if (resendCooldown > 0 || resending) return;

    setError(null);
    setResending(true);
    try {
      await triggerSendVerificationOtp(targetEmail);
      setResendCooldown(30);
      setInfoMessage(`A new 6-digit verification code was sent to ${targetEmail}.`);
      showToast('Verification code sent.', 'success');
    } catch (err) {
      setError(formatOtpErrorMessage(err, 'Unable to send verification code right now.'));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white lg:grid-cols-2">
      {/* Left Half: Pure White Flat Auth Panel (No Shadows) */}
      <div className="flex min-h-screen flex-col justify-between bg-white px-6 py-6 sm:px-10 sm:py-8">
        {/* Top Navigation */}
        <header className="flex items-center justify-between">
          <Link
            to="/"
            aria-label="KANAK POS Home"
            className="inline-flex items-center rounded-md py-1 focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 focus-visible:outline-none"
          >
            <KanakLogo className="h-7 w-auto" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to website</span>
          </Link>
        </header>

        {/* Centered Form */}
        <main className="mx-auto my-auto w-full max-w-[360px] py-10">
          {step === 'auth' ? (
            <>
              <div>
                <h1 className="text-[24px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
                  {mode === 'signin' ? 'Sign in' : 'Create account'}
                </h1>
                <p className="mt-1.5 text-[13.5px] text-[#6E6E73]">
                  {mode === 'signin'
                    ? 'Welcome back! Sign in to your KANAK POS account.'
                    : 'Get started as a restaurant owner or join as a cashier.'}
                </p>
              </div>

              {infoMessage && (
                <div className="mt-5 rounded-lg border border-[#34C759]/30 bg-[#34C759]/[0.08] px-3.5 py-2.5 text-[13px] font-medium text-[#17722F]">
                  {infoMessage}
                </div>
              )}

              {error && (
                <div className="mt-5 rounded-lg border border-[#FF3B30]/25 bg-[#FF3B30]/[0.06] px-3.5 py-2.5 text-[13px] font-medium text-[#C41E15]">
                  {error}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="mb-1.5 block text-[12.5px] font-medium text-[#3A3A3C]"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rajesh Sharma"
                      required
                      className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[14px] text-[#1D1D1F] placeholder:text-[#9CA3AF] transition-colors focus:border-[#0071E3] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-[12.5px] font-medium text-[#3A3A3C]"
                  >
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@restaurant.in"
                    required
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[14px] text-[#1D1D1F] placeholder:text-[#9CA3AF] transition-colors focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1.5 block text-[12.5px] font-medium text-[#3A3A3C]"
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    required
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[14px] text-[#1D1D1F] placeholder:text-[#9CA3AF] transition-colors focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                  {mode === 'signup' && (
                    <p className="mt-1.5 text-[11.5px] text-[#86868B]">
                      We&apos;ll send a 6-digit verification code to confirm your email address.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0071E3] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#0066CC] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? mode === 'signup'
                        ? 'Creating account...'
                        : 'Signing in...'
                      : mode === 'signup'
                        ? 'Create account'
                        : 'Sign in'}
                  </span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>

              <p className="mt-6 text-center text-[13px] text-[#6E6E73]">
                {mode === 'signin' ? (
                  <>
                    Don&apos;t have an account yet?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className="cursor-pointer font-semibold text-[#0071E3] hover:underline"
                    >
                      Sign up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className="cursor-pointer font-semibold text-[#0071E3] hover:underline"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>
            </>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => {
                  setStep('auth');
                  setError(null);
                  setInfoMessage(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#6E6E73] transition-colors hover:text-[#1D1D1F] focus-visible:underline focus-visible:outline-none"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to {mode === 'signup' ? 'Create account' : 'Sign in'}</span>
              </button>

              <div className="mt-5 flex h-11 w-11 items-center justify-center rounded-xl border border-[#0071E3]/20 bg-[#0071E3]/[0.08] text-[#0071E3]">
                <MailCheck className="h-5 w-5" aria-hidden="true" />
              </div>

              <h1 className="mt-4 text-[22px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
                Verify your email
              </h1>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#6E6E73]">
                Enter the 6-digit code sent to {verificationEmail}.
              </p>

              {infoMessage && (
                <div className="mt-4 rounded-lg border border-[#0071E3]/20 bg-[#0071E3]/[0.07] px-3.5 py-2.5 text-[13px] font-medium text-[#0A4DA2]">
                  {infoMessage}
                </div>
              )}

              {error && (
                <div className="mt-4 rounded-lg border border-[#FF3B30]/25 bg-[#FF3B30]/[0.06] px-3.5 py-2.5 text-[13px] font-medium text-[#C41E15]">
                  {error}
                </div>
              )}

              <form onSubmit={handleVerifySubmit} className="mt-5 space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 text-xs">
                  <span className="truncate font-medium text-[#1D1D1F]">
                    {verificationEmail}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('auth');
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="ml-3 shrink-0 cursor-pointer font-semibold text-[#0071E3] hover:underline"
                  >
                    Change
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="verify-otp"
                    className="mb-1.5 block text-[12.5px] font-medium text-[#3A3A3C]"
                  >
                    Verification Code
                  </label>
                  <input
                    id="verify-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    autoFocus
                    required
                    className="font-mono-receipt h-12 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-center text-xl font-semibold tracking-[0.42em] text-[#1D1D1F] transition-colors focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11.5px] text-[#86868B]">
                    Verification codes expire after 15 minutes.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting || otpCode.length < 6}
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-lg bg-[#0071E3] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#0066CC] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Verifying code...' : 'Verify & Continue'}
                </button>
              </form>

              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="text-[#86868B]">Didn&apos;t receive it?</span>
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={resendCooldown > 0 || resending}
                  className="cursor-pointer font-semibold text-[#0071E3] hover:underline disabled:cursor-not-allowed disabled:text-[#86868B]"
                >
                  {resending
                    ? 'Sending...'
                    : resendCooldown > 0
                      ? `Resend code in ${resendCooldown}s`
                      : 'Resend verification code'}
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Bottom Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#86868B]">
          <span>&copy; 2026 KANAK POS</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="transition-colors hover:text-[#1D1D1F]">
              Privacy policy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-[#1D1D1F]">
              Terms of service
            </Link>
          </div>
        </footer>
      </div>

      {/* Right Half: Full-Bleed Muted Video (desktop only; avoids downloading 4 MB video on mobile/tablet) */}
      <div className="relative hidden overflow-hidden bg-[#1D1D1F] lg:block lg:min-h-screen">
        {isDesktop && (
          <video
            src="/videos/kanak-auth.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="KANAK POS billing and thermal receipt preview"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
      </div>
    </div>
  );
}
