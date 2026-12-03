import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ShieldCheck, X } from 'lucide-react';
import { KanakLogo } from '../KanakLogo';
import {
  computeSubscriptionGstQuote,
  formatSubscriptionInrPaise,
  KANAK_PLAN_CARDS,
} from '../../lib/pricing';
import type { BillingPeriod, PlanCode } from '../../lib/types';

export function PricingSection({ showHeading = true }: { showHeading?: boolean }) {
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('MONTHLY');
  const [selectedPlan, setSelectedPlan] = useState<PlanCode | null>(null);

  useEffect(() => {
    if (!selectedPlan) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPlan(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPlan]);

  const selectedPlanConfig = selectedPlan
    ? KANAK_PLAN_CARDS.find((p) => p.code === selectedPlan) || null
    : null;

  const checkoutQuote = selectedPlanConfig
    ? computeSubscriptionGstQuote(
        billingPeriod === 'MONTHLY'
          ? selectedPlanConfig.monthlyPricePaise
          : selectedPlanConfig.yearlyPricePaise
      )
    : null;

  return (
    <section id="pricing" className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        {showHeading ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Transparent SaaS Pricing
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[42px] sm:leading-[1.1]">
              Simple pricing. Smarter billing.
            </h2>
          </>
        ) : (
          <>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Kanak POS Subscriptions
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[44px] sm:leading-[1.08]">
              Simple pricing. Smarter billing.
            </h1>
          </>
        )}

        <p className="mt-3 text-[15px] leading-relaxed text-[#6E6E73] sm:text-base">
          Everything your restaurant needs to manage menus, create bills, print receipts and send
          WhatsApp receipts.
        </p>

        {/* Billing-Period Toggle */}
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
      </div>

      {/* Pricing Cards */}
      <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
        {KANAK_PLAN_CARDS.map((plan) => {
          const isRecommended = Boolean(plan.recommendedLabel);
          const priceDisplay =
            billingPeriod === 'MONTHLY' ? plan.monthlyPriceInr : plan.yearlyPriceInr;
          const unitDisplay = billingPeriod === 'MONTHLY' ? '/month' : '/year';
          const billingText =
            billingPeriod === 'MONTHLY'
              ? 'Billed monthly · Excl. GST'
              : 'Billed yearly · Excl. GST';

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
                </div>

                <h3 className="mt-4 text-[22px] font-bold tracking-[-0.02em] text-[#1D1D1F]">
                  {plan.name}
                </h3>

                <div className="mt-4 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-[42px]">
                    {priceDisplay}
                  </span>
                  <span className="text-sm font-medium text-[#6E6E73]">{unitDisplay}</span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-[#6E6E73]">{billingText}</span>
                  {billingPeriod === 'YEARLY' && (
                    <span className="font-semibold text-[#17722F]">{plan.yearlySavingsLabel}</span>
                  )}
                </div>

                <div className="my-6 border-t border-black/[0.06]" />

                <ul className="space-y-3 text-[14px] text-[#3A3A3C]">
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
                  onClick={() => setSelectedPlan(plan.code)}
                  className={`w-full rounded-full ${
                    isRecommended ? 'apple-btn-primary' : 'apple-btn-secondary'
                  }`}
                >
                  {plan.ctaLabel}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mx-auto mt-8 max-w-2xl space-y-1 text-center text-xs text-[#6E6E73]">
        <p>GST will be calculated and added at checkout. Yearly plans offer 2 months free.</p>
        <p>You can upgrade or change your plan later.</p>
      </div>

      {/* Checkout Summary Modal */}
      {selectedPlanConfig && checkoutQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-checkout-summary"
          onClick={() => setSelectedPlan(null)}
        >
          <div
            className="w-full max-w-md rounded-[22px] border border-black/[0.08] bg-white p-6 shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.06] pb-4">
              <div>
                <KanakLogo className="mb-2 h-4 w-auto" />
                <h3
                  id="landing-checkout-summary"
                  className="text-[17px] font-bold tracking-[-0.02em] text-[#1D1D1F]"
                >
                  Checkout Summary
                </h3>
                <p className="mt-0.5 text-xs text-[#6E6E73]">
                  Review subscription price and 18% GST before proceeding to payment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                aria-label="Close checkout summary"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.06] text-[#6E6E73] hover:bg-black/[0.12]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-5 divide-y divide-black/[0.05] rounded-2xl border border-black/[0.07] bg-white text-sm tabular-nums">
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
                  {formatSubscriptionInrPaise(checkoutQuote.basePricePaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[#6E6E73]">Applicable GST (18%)</dt>
                <dd className="font-mono-receipt font-medium text-[#3A3A3C]">
                  +{formatSubscriptionInrPaise(checkoutQuote.gstPaise)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 bg-[#F5F5F7] px-4 py-3.5 text-base font-bold">
                <dt className="text-[#1D1D1F]">Final payable amount</dt>
                <dd className="font-mono-receipt text-lg text-[#0071E3]">
                  {formatSubscriptionInrPaise(checkoutQuote.finalPayablePaise)}
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-center text-xs text-[#86868B]">
              You can upgrade or change your plan later.
            </p>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="apple-btn-secondary flex-1 rounded-full"
              >
                Cancel
              </button>
              <Link
                to={`/pricing?plan=${selectedPlanConfig.code}&period=${billingPeriod}`}
                onClick={() => setSelectedPlan(null)}
                className="apple-btn-primary flex-[1.5] rounded-full"
              >
                <ShieldCheck className="h-4 w-4" />
                Proceed to Checkout
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
