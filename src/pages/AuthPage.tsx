import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MailCheck, Printer, Receipt, ShieldCheck, Zap } from 'lucide-react';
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
import { AppleSegmented } from '../components/AppleControls';

type AuthStep = 'auth' | 'verify';
type AuthMode = 'signin' | 'signup';

export function AuthPage() {
  const { refreshMe } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next');

  const [step, setStep] = useState<AuthStep>('auth');
  const [mode, setMode] = useState<AuthMode>('signin');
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

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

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
          enterVerificationStep(
            normalizedEmail,
            `We sent a 6-digit verification code to ${normalizedEmail}. Enter it below within 15 minutes.`,
            15
          );
          showToast('Verification code sent to your email.', 'info');
          return;
        }

        await refreshMe(true);
        showToast('Account created. Welcome to Kanak POS.', 'success');
        if (nextPath && nextPath.startsWith('/')) {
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
        if (nextPath && nextPath.startsWith('/')) {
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
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#F5F5F7] px-4 py-10 sm:px-8">
      {/* Subtle Apple ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-[#0071E3]/[0.07] blur-3xl"
      />

      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial + Muted Video Showcase */}
        <div className="order-2 space-y-5 lg:order-1 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white/85 px-3.5 py-1.5 text-xs font-semibold tracking-tight text-[#1D1D1F] shadow-2xs backdrop-blur">
            <Receipt className="h-3.5 w-3.5 text-[#0071E3]" />
            Kanak POS · RestaurantOS
          </div>

          <div>
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[40px] sm:leading-[1.08]">
              Counter billing, refined for speed.
            </h1>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#6E6E73]">
              Add menu → Select items → Generate bill → Print. Purpose-built for Indian restaurants
              on desktop, laptop, iPad, and Android tablets.
            </p>
          </div>

          {/* Apple-framed Muted Ambient Product Video */}
          <div className="rounded-[24px] border border-black/[0.08] bg-white/95 p-2 shadow-[0_20px_50px_rgba(0,0,0,0.08),0_2px_8px_rgba(0,0,0,0.04)] backdrop-blur-sm">
            <div className="overflow-hidden rounded-[18px] bg-[#1D1D1F]">
              <video
                src="/videos/kanak-auth.mp4"
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                aria-label="Kanak POS counter billing and thermal receipt printing showcase"
                className="block aspect-video w-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pt-2.5 pb-1 text-[11.5px] text-[#6E6E73]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F]">
                <span className="h-2 w-2 rounded-full bg-[#34C759]" aria-hidden="true" />
                Live billing &amp; thermal receipt workflow
              </span>
              <span className="font-medium text-[#86868B]">
                58mm &amp; 80mm Ready · Server GST · WhatsApp Receipts
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {[
              {
                icon: Zap,
                title: 'Under-15s billing',
                desc: 'Integer-paise GST math',
              },
              {
                icon: Printer,
                title: '58mm & 80mm print',
                desc: 'Clean thermal receipts',
              },
              {
                icon: ShieldCheck,
                title: 'Isolated Neon RLS',
                desc: 'Neon Auth + row security',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/80 p-3 backdrop-blur-sm"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#1D1D1F]">{item.title}</div>
                    <div className="truncate text-[11px] text-[#6E6E73]">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Floating Apple-style Auth Sheet */}
        <div className="order-1 lg:order-2 lg:col-span-5">
          <div className="mx-auto w-full max-w-[430px] rounded-[26px] border border-black/[0.07] bg-white p-7 shadow-[0_12px_40px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] sm:p-8">
            {step === 'auth' ? (
              <>
                <AppleSegmented
                  value={mode}
                  onChange={(v) => {
                    setMode(v);
                    setError(null);
                    setInfoMessage(null);
                  }}
                  fullWidth
                  options={[
                    { value: 'signin', label: 'Sign In' },
                    { value: 'signup', label: 'Create Account' },
                  ]}
                />

                <div className="mt-6">
                  <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
                    {mode === 'signin' ? 'Sign in to Kanak' : 'Create your account'}
                  </h2>
                  <p className="mt-1 text-[13.5px] text-[#6E6E73]">
                    {mode === 'signin'
                      ? 'Access your restaurant billing workspace.'
                      : 'Get started as a restaurant owner or join as a cashier.'}
                  </p>
                </div>

                {infoMessage && (
                  <div className="mt-4 rounded-xl border border-[#34C759]/30 bg-[#34C759]/[0.1] px-3.5 py-2.5 text-[13px] font-medium text-[#17722F]">
                    {infoMessage}
                  </div>
                )}

                {error && (
                  <div className="mt-4 rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.07] px-3.5 py-2.5 text-[13px] font-medium text-[#C41E15]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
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
                        className="apple-input"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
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
                      className="apple-input"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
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
                      className="apple-input"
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
                    className="apple-btn-primary mt-2 w-full"
                  >
                    {submitting
                      ? mode === 'signup'
                        ? 'Creating account...'
                        : 'Signing in...'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Sign In'}
                  </button>
                </form>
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
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E6E73] transition hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Back to {mode === 'signup' ? 'Create Account' : 'Sign In'}
                  </span>
                </button>

                <div className="mt-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
                  <MailCheck className="h-5 w-5" aria-hidden="true" />
                </div>

                <h2 className="mt-4 text-[22px] font-bold tracking-[-0.025em] text-[#1D1D1F]">
                  Verify your email
                </h2>
                <p className="mt-1 text-[13.5px] leading-relaxed text-[#6E6E73]">
                  Enter the 6-digit code sent to {verificationEmail}.
                </p>

                {infoMessage && (
                  <div className="mt-4 rounded-xl border border-[#0071E3]/20 bg-[#0071E3]/[0.07] px-3.5 py-2.5 text-[13px] font-medium text-[#0A4DA2]">
                    {infoMessage}
                  </div>
                )}

                {error && (
                  <div className="mt-4 rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.07] px-3.5 py-2.5 text-[13px] font-medium text-[#C41E15]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleVerifySubmit} className="mt-5 space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2 text-xs">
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
                      className="ml-3 shrink-0 font-semibold text-[#0071E3] hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="verify-otp"
                      className="mb-1.5 block text-xs font-semibold text-[#3A3A3C]"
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
                      className="apple-input font-mono-receipt h-12 text-center text-xl font-semibold tracking-[0.42em]"
                    />
                    <p className="mt-1.5 text-[11.5px] text-[#86868B]">
                      Verification codes expire after 15 minutes.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || otpCode.length < 6}
                    className="apple-btn-primary w-full"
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
                    className="font-semibold text-[#0071E3] disabled:cursor-not-allowed disabled:text-[#86868B] hover:underline"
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

            <div className="mt-6 flex items-center justify-between border-t border-black/[0.06] pt-4 text-[11.5px] text-[#86868B]">
              <span>Secured by Neon Auth</span>
              <Link to="/pricing" className="font-semibold text-[#0071E3] hover:underline">
                View Plans &amp; Pricing →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
