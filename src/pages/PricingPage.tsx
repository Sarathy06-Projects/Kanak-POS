import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { ensureRazorpayCheckoutLoaded, getRazorpayPublicKey } from '../lib/razorpay';
import type { BillingPeriod, PlanCode, TenantSubscription } from '../lib/types';
import { Modal } from '../components/Modal';

const PENDING_CHECKOUT_KEY = 'kanak.pendingSubscriptionCheckout';

interface PlanConfig {
  code: PlanCode;
  name: string;
  recommendedLabel?: string;
  monthlyPriceInr: string;
  yearlyPriceInr: string;
  monthlyPricePaise: number;
  yearlyPricePaise: number;
  yearlySavingsLabel: string;
  features: readonly string[];
  ctaLabel: string;
}

const PLANS: readonly PlanConfig[] = [
  {
    code: 'BASIC',
    name: 'Kanak Basic',
    recommendedLabel: 'Recommended starting plan',
    monthlyPriceInr: '₹399',
    yearlyPriceInr: '₹3,990',
    monthlyPricePaise: 39900,
    yearlyPricePaise: 399000,
    yearlySavingsLabel: 'Save ₹798/year.',
    features: [
      'Unlimited bill creation',
      'Menu management',
      'Thermal printer support',
      '300 WhatsApp receipts',
      'Basic sales reports',
    ],
    ctaLabel: 'Get Basic',
  },
  {
    code: 'GROWTH',
    name: 'Kanak Growth',
    monthlyPriceInr: '₹599',
    yearlyPriceInr: '₹5,990',
    monthlyPricePaise: 59900,
    yearlyPricePaise: 599000,
    yearlySavingsLabel: 'Save ₹1,198/year.',
    features: [
      'Everything in Basic',
      '1,000 WhatsApp receipts',
      'Customer history',
      'Advanced sales reports',
      'Priority support',
    ],
    ctaLabel: 'Get Growth',
  },
];

function formatInrPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function computeGstQuote(basePricePaise: number) {
  const baseBig = BigInt(basePricePaise);
  const numerator = baseBig * 1800n;
  const quotient = numerator / 10_000n;
  const remainder = numerator % 10_000n;
  const gstPaise = Number(remainder * 2n >= 10_000n ? quotient + 1n : quotient);
  return {
    basePricePaise,
    gstPaise,
    finalPayablePaise: basePricePaise + gstPaise,
  };
}

export function PricingPage() {
  const { user, restaurant, activeRole } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('MONTHLY');
  const [selectedPlan, setSelectedPlan] = useState<PlanCode | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const [activeSub, setActiveSub] = useState<TenantSubscription | null>(null);
  const [loadingSub, setLoadingSub] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedSub, setConfirmedSub] = useState<TenantSubscription | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const inWorkspace = Boolean(user && restaurant);

  useEffect(() => {
    if (!user || !restaurant) {
      setActiveSub(null);
      return;
    }

    let cancelled = false;
    setLoadingSub(true);
    api
      .getCurrentSubscription()
      .then((res) => {
        if (!cancelled) setActiveSub(res.activeSubscription);
      })
      .catch(() => {
        // Ignore if tenant unavailable
      })
      .finally(() => {
        if (!cancelled) setLoadingSub(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, restaurant]);

  useEffect(() => {
    const queryPlan = searchParams.get('plan')?.toUpperCase();
    const queryPeriod = searchParams.get('period')?.toUpperCase();
    if (queryPeriod === 'MONTHLY' || queryPeriod === 'YEARLY') {
      setBillingPeriod(queryPeriod);
    }
    if (queryPlan === 'BASIC' || queryPlan === 'GROWTH') {
      setSelectedPlan(queryPlan);
      setIdempotencyKey(crypto.randomUUID());
      setSearchParams({}, { replace: true });
      return;
    }

    try {
      const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          planCode?: PlanCode;
          billingPeriod?: BillingPeriod;
        };
        if (parsed.billingPeriod === 'MONTHLY' || parsed.billingPeriod === 'YEARLY') {
          setBillingPeriod(parsed.billingPeriod);
        }
        if (parsed.planCode === 'BASIC' || parsed.planCode === 'GROWTH') {
          setSelectedPlan(parsed.planCode);
          setIdempotencyKey(crypto.randomUUID());
        }
        if (user && restaurant) {
          sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [user, restaurant, searchParams, setSearchParams]);

  const handleSelectPlan = (code: PlanCode) => {
    setConfirmedSub(null);
    setPaymentError(null);
    setSelectedPlan(code);
    setIdempotencyKey(crypto.randomUUID());
  };

  const selectedPlanConfig = selectedPlan
    ? PLANS.find((p) => p.code === selectedPlan) || null
    : null;

  const checkoutQuote = selectedPlanConfig
    ? computeGstQuote(
        billingPeriod === 'MONTHLY'
          ? selectedPlanConfig.monthlyPricePaise
          : selectedPlanConfig.yearlyPricePaise
      )
    : null;

  const isExactSameActivePlan = Boolean(
    activeSub &&
      selectedPlan &&
      activeSub.planCode === selectedPlan &&
      activeSub.billingPeriod === billingPeriod
  );

  const handleConfirmCheckout = async () => {
    if (!selectedPlan || !selectedPlanConfig || !checkoutQuote) return;

    if (!user) {
      try {
        sessionStorage.setItem(
          PENDING_CHECKOUT_KEY,
          JSON.stringify({ planCode: selectedPlan, billingPeriod })
        );
      } catch {
        // ignore
      }
      navigate('/auth?next=/pricing');
      return;
    }

    if (!restaurant) {
      try {
        sessionStorage.setItem(
          PENDING_CHECKOUT_KEY,
          JSON.stringify({ planCode: selectedPlan, billingPeriod })
        );
      } catch {
        // ignore
      }
      navigate('/onboarding?next=/pricing');
      return;
    }

    if (activeRole !== 'OWNER') {
      showToast('Only the restaurant owner can manage subscriptions.', 'error');
      return;
    }

    if (isExactSameActivePlan) {
      showToast('This plan and billing period is already active for your restaurant.', 'info');
      return;
    }

    setPaymentError(null);
    setSubmitting(true);

    try {
      const razorpayKey = getRazorpayPublicKey();
      const RazorpayCheckout = await ensureRazorpayCheckoutLoaded();

      const order = await api.createRazorpayOrder({
        amount: checkoutQuote.finalPayablePaise,
        currency: 'INR',
        receipt: `knk_${restaurant.id.replace(/-/g, '').slice(0, 12)}_${Date.now()}`.slice(0, 40),
        planCode: selectedPlan,
        billingPeriod,
        idempotencyKey,
      });

      const rzp = new RazorpayCheckout({
        key: razorpayKey,
        amount: order.amount,
        currency: order.currency,
        name: 'Kanak POS',
        description: `${selectedPlanConfig.name} (${
          billingPeriod === 'MONTHLY' ? 'Monthly' : 'Yearly'
        })`,
        order_id: order.order_id,
        prefill: {
          name: restaurant.name,
          email: user.email,
        },
        notes: {
          planCode: selectedPlan,
          billingPeriod,
        },
        theme: {
          color: '#0071E3',
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setPaymentError('Payment window was closed before completing checkout.');
            showToast('Payment cancelled.', 'info');
          },
        },
        handler: async (response) => {
          try {
            const verified = await api.verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planCode: selectedPlan,
              billingPeriod,
              idempotencyKey,
            });

            if (verified.subscription) {
              setActiveSub(verified.subscription);
              setConfirmedSub(verified.subscription);
            }

            setPaymentError(null);
            showToast(
              verified.idempotentReplay
                ? 'Payment already verified and subscription active.'
                : `${selectedPlanConfig.name} (${
                    billingPeriod === 'MONTHLY' ? 'Monthly' : 'Yearly'
                  }) activated for ${restaurant.name}.`,
              'success'
            );
          } catch (verifyErr) {
            const msg =
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed. Please contact support.';
            setPaymentError(msg);
            showToast(msg, 'error');
          } finally {
            setSubmitting(false);
          }
        },
      });

      rzp.on('payment.failed', (failure) => {
        const msg =
          failure.error?.description ||
          failure.error?.reason ||
          'Payment failed. Please try another payment method.';
        setSubmitting(false);
        setPaymentError(msg);
        showToast(msg, 'error');
      });

      rzp.open();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Razorpay checkout';
      setPaymentError(msg);
      showToast(msg, 'error');
      setSubmitting(false);
    }
  };

  const content = (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
          Kanak POS Subscriptions
        </p>
        <h1 className="mt-1.5 text-[28px] font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[40px] sm:leading-[1.1]">
          Simple pricing. Smarter billing.
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#6E6E73]">
          Everything your restaurant needs to manage menus, create bills, print receipts and send
          WhatsApp receipts.
        </p>

        {/* Apple Segmented Billing-Period Toggle */}
        <div className="mt-7 flex flex-col items-center gap-2.5">
          <div
            role="radiogroup"
            aria-label="Billing period"
            className="inline-flex max-w-full rounded-[13px] bg-black/[0.06] p-[3.5px]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={billingPeriod === 'MONTHLY'}
              onClick={() => setBillingPeriod('MONTHLY')}
              className={`min-h-9 rounded-[10px] px-4 py-1.5 text-xs font-semibold transition-all focus-visible:ring-4 focus-visible:ring-[#0071E3]/25 focus-visible:outline-none sm:px-5 sm:text-[13px] ${
                billingPeriod === 'MONTHLY'
                  ? 'bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.04)]'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={billingPeriod === 'YEARLY'}
              onClick={() => setBillingPeriod('YEARLY')}
              className={`inline-flex min-h-9 items-center gap-2 rounded-[10px] px-4 py-1.5 text-xs font-semibold transition-all focus-visible:ring-4 focus-visible:ring-[#0071E3]/25 focus-visible:outline-none sm:px-5 sm:text-[13px] ${
                billingPeriod === 'YEARLY'
                  ? 'bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.04)]'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              <span>Yearly</span>
              <span className="rounded-full bg-[#34C759]/18 px-2 py-0.5 text-[11px] font-semibold text-[#17722F]">
                Save 2 months
              </span>
            </button>
          </div>

          <p className="text-xs font-medium text-[#6E6E73]">
            GST will be calculated and added at checkout.
          </p>
        </div>
      </section>

      {/* Active Subscription Banner */}
      {activeSub && restaurant && (
        <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-2 rounded-2xl border border-[#34C759]/30 bg-[#34C759]/10 px-5 py-3.5 text-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-[#17722F]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E8E3E]" />
            <span>
              Active plan for <strong>{restaurant.name}</strong>:{' '}
              <strong>
                {activeSub.planCode === 'BASIC' ? 'Kanak Basic' : 'Kanak Growth'} (
                {activeSub.billingPeriod === 'MONTHLY' ? 'Monthly' : 'Yearly'})
              </strong>
            </span>
          </div>
          <span className="font-medium text-[#1E8E3E]">
            You can upgrade or change your plan later.
          </span>
        </div>
      )}

      {/* Balanced Apple Cards Grid */}
      <section
        aria-label="Subscription plans"
        className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2"
      >
        {PLANS.map((plan) => {
          const isRecommended = Boolean(plan.recommendedLabel);
          const priceDisplay =
            billingPeriod === 'MONTHLY' ? plan.monthlyPriceInr : plan.yearlyPriceInr;
          const unitDisplay = billingPeriod === 'MONTHLY' ? '/month' : '/year';
          const billingText =
            billingPeriod === 'MONTHLY'
              ? 'Billed monthly · Excl. GST'
              : 'Billed yearly · Excl. GST';
          const isCurrentActive = Boolean(
            activeSub &&
              activeSub.planCode === plan.code &&
              activeSub.billingPeriod === billingPeriod
          );

          return (
            <article
              key={plan.code}
              className={`apple-card flex flex-col justify-between p-6 sm:p-8 ${
                isRecommended ? 'border-[#0071E3]/40 ring-4 ring-[#0071E3]/[0.08]' : ''
              }`}
            >
              <div>
                <div className="flex min-h-[28px] items-center justify-between gap-2">
                  {plan.recommendedLabel ? (
                    <span className="inline-flex items-center rounded-full bg-[#0071E3]/10 px-3 py-0.5 text-xs font-semibold text-[#0071E3]">
                      {plan.recommendedLabel}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#86868B]">
                      For higher-volume counters
                    </span>
                  )}

                  {isCurrentActive && (
                    <span className="inline-flex items-center rounded-full bg-[#34C759]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#17722F]">
                      Current plan
                    </span>
                  )}
                </div>

                <h2 className="mt-4 text-[21px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                  {plan.name}
                </h2>

                <div className="mt-4 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[42px]">
                    {priceDisplay}
                  </span>
                  <span className="text-sm font-medium text-[#6E6E73]">{unitDisplay}</span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-[#6E6E73]">{billingText}</span>
                  {billingPeriod === 'YEARLY' && (
                    <span className="font-semibold text-[#17722F]">
                      {plan.yearlySavingsLabel}
                    </span>
                  )}
                </div>

                <div className="my-6 border-t border-black/[0.06]" />

                <ul className="space-y-3 text-[13.5px] text-[#3A3A3C]">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#34C759]/15 text-[#17722F]">
                        <Check className="h-3 w-3" strokeWidth={2.7} aria-hidden="true" />
                      </span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                <button
                  type="button"
                  disabled={loadingSub || isCurrentActive}
                  onClick={() => handleSelectPlan(plan.code)}
                  className={`min-h-11 w-full rounded-[11px] px-5 text-sm font-semibold transition-all focus-visible:ring-4 focus-visible:ring-[#0071E3]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
                    isRecommended ? 'apple-btn-primary w-full' : 'apple-btn-secondary w-full'
                  }`}
                >
                  {isCurrentActive ? 'Active Plan' : plan.ctaLabel}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <footer className="mx-auto max-w-2xl space-y-1 text-center text-xs text-[#6E6E73]">
        <p>GST will be calculated and added at checkout. Yearly plans include 2 months free.</p>
        <p>You can upgrade or change your plan later.</p>
      </footer>

      {/* Apple-style Checkout Summary Modal */}
      <Modal
        open={Boolean(selectedPlanConfig && checkoutQuote)}
        onClose={() => {
          setSelectedPlan(null);
          setConfirmedSub(null);
          setPaymentError(null);
          setSubmitting(false);
        }}
        title="Checkout Summary"
        maxWidthClass="max-w-md"
      >
        {selectedPlanConfig && checkoutQuote && (
          <div className="space-y-5">
            <p className="text-xs text-[#6E6E73]">
              Review subscription price and applicable 18% GST before confirming.
            </p>

            <dl className="apple-inset-group divide-y divide-black/[0.05] text-sm tabular-nums">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[#6E6E73]">Selected plan</dt>
                <dd className="font-semibold text-[#1D1D1F]">{selectedPlanConfig.name}</dd>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[#6E6E73]">Billing frequency</dt>
                <dd className="font-medium text-[#1D1D1F]">
                  {billingPeriod === 'MONTHLY'
                    ? 'Monthly (billed monthly)'
                    : 'Yearly (billed annually)'}
                </dd>
              </div>

              {billingPeriod === 'YEARLY' && (
                <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
                  <dt className="text-[#6E6E73]">Yearly savings (2 months free)</dt>
                  <dd className="font-semibold text-[#17722F]">
                    {selectedPlanConfig.yearlySavingsLabel}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[#6E6E73]">Subscription price (excl. GST)</dt>
                <dd className="font-mono-receipt font-medium text-[#1D1D1F]">
                  {formatInrPaise(checkoutQuote.basePricePaise)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[#6E6E73]">Applicable GST (18%)</dt>
                <dd className="font-mono-receipt font-medium text-[#3A3A3C]">
                  +{formatInrPaise(checkoutQuote.gstPaise)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 bg-[#F5F5F7]/70 px-4 py-3.5 text-base font-bold">
                <dt className="text-[#1D1D1F]">Final payable amount</dt>
                <dd className="font-mono-receipt text-lg text-[#0071E3]">
                  {formatInrPaise(checkoutQuote.finalPayablePaise)}
                </dd>
              </div>
            </dl>

            {user && restaurant && activeRole !== 'OWNER' && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FF9500]/30 bg-[#FF9500]/10 p-3 text-xs text-[#9A5300]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Only the restaurant owner can subscribe or change billing plans.</span>
              </div>
            )}

            {isExactSameActivePlan && !confirmedSub && (
              <div className="rounded-xl border border-[#34C759]/30 bg-[#34C759]/10 p-3 text-xs text-[#17722F]">
                This plan and billing frequency is already active for {restaurant?.name}. Duplicate
                subscriptions are blocked automatically.
              </div>
            )}

            {confirmedSub && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#34C759]/35 bg-[#34C759]/12 p-3.5 text-xs text-[#17722F]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1E8E3E]" />
                <div>
                  <div className="font-semibold text-[#1D1D1F]">Subscription Active</div>
                  <div className="mt-0.5">
                    {selectedPlanConfig.name} ({billingPeriod.toLowerCase()}) is now active for{' '}
                    {restaurant?.name}.
                  </div>
                </div>
              </div>
            )}

            {paymentError && !confirmedSub && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/10 p-3 text-xs text-[#C62828]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{paymentError}</span>
              </div>
            )}

            <p className="text-center text-xs text-[#86868B]">
              Secured by Razorpay Checkout. You can upgrade or change your plan later.
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlan(null);
                  setConfirmedSub(null);
                  setPaymentError(null);
                  setSubmitting(false);
                }}
                className="apple-btn-secondary flex-1"
              >
                {confirmedSub ? 'Close' : 'Cancel'}
              </button>

              {!confirmedSub && (
                <button
                  type="button"
                  disabled={
                    submitting ||
                    isExactSameActivePlan ||
                    Boolean(user && restaurant && activeRole !== 'OWNER')
                  }
                  onClick={handleConfirmCheckout}
                  className="apple-btn-primary flex-[1.5]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting
                    ? 'Processing Payment...'
                    : !user
                      ? 'Sign In to Subscribe'
                      : !restaurant
                        ? 'Complete Setup & Subscribe'
                        : activeSub
                          ? `Pay & Switch to ${selectedPlanConfig.name}`
                          : `Pay & Subscribe`}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );

  // Inside workspace Layout, return main content directly
  if (inWorkspace) {
    return content;
  }

  // Signed-out / pre-onboarding standalone Apple light shell
  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-[#F5F5F7]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#0071E3] to-[#0055B3] text-xs font-bold text-white shadow-xs">
              KP
            </div>
            <span className="text-sm font-semibold tracking-[-0.015em] text-[#1D1D1F]">
              Kanak POS
            </span>
          </div>

          <Link
            to={user ? '/onboarding' : '/auth'}
            className="apple-btn-secondary min-h-9 rounded-full px-4 text-xs"
          >
            {user ? (
              <>
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Setup
              </>
            ) : (
              'Sign In'
            )}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">{content}</main>
    </div>
  );
}
