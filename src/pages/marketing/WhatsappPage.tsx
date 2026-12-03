import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  MessageCircle,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const STEPS = [
  {
    step: '01',
    title: 'Connect via Meta Embedded Signup',
    description:
      'Authorize your restaurant’s own WhatsApp Business Account (WABA) and business phone number directly inside Kanak Settings.',
  },
  {
    step: '02',
    title: 'Bill normally at the counter',
    description:
      'Select dishes, confirm payment mode, and optionally capture the customer’s mobile number when they request a WhatsApp bill.',
  },
  {
    step: '03',
    title: 'Instant billing + async WhatsApp dispatch',
    description:
      'Paper receipt printing and invoice completion finish immediately. Kanak dispatches the formatted bill via Meta’s Cloud API in the background.',
  },
  {
    step: '04',
    title: 'Clear delivery status per bill',
    description:
      'View queued, sent, delivered, or failed webhook status right inside Bill History—with safe retry if a network hiccup happens.',
  },
] as const;

export function WhatsappPage() {
  const { user, restaurant } = useAuth();
  const whatsappConnectDestination = user
    ? restaurant
      ? '/whatsapp'
      : '/onboarding?next=/whatsapp'
    : '/auth?next=/whatsapp';

  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <section aria-labelledby="whatsapp-title" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#34C759]/15 px-3 py-1 text-xs font-semibold text-[#17722F]">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>WhatsApp Bill Delivery</span>
          </div>

          <h1
            id="whatsapp-title"
            className="mt-4 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl"
          >
            Send digital receipts directly from your restaurant’s WhatsApp number.
          </h1>

          <p className="mt-4 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
            Reduce paper waste or pair thermal slips with an instant digital copy. With Kanak POS,
            every restaurant owns its own WhatsApp Business connection through official Meta
            Embedded Signup—and counter billing never pauses while messages deliver.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to={whatsappConnectDestination}
              className="apple-btn-primary rounded-full px-6 py-2.5 text-sm"
            >
              Connect Your Outlet in Kanak POS
            </Link>
            <Link to="/pricing" className="apple-btn-secondary rounded-full px-6 py-2.5 text-sm">
              View Plan Receipt Allowances
            </Link>
          </div>
        </div>

        {/* 4 Steps */}
        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => (
            <div key={item.step} className="apple-card p-6">
              <span className="inline-flex h-7 items-center rounded-full bg-[#F5F5F7] px-2.5 text-xs font-semibold text-[#1D1D1F]">
                Step {item.step}
              </span>
              <h2 className="mt-4 text-base font-semibold text-[#1D1D1F]">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{item.description}</p>
            </div>
          ))}
        </div>

        {/* Two key architectural promises */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="apple-card p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
              <Printer className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-[#1D1D1F]">
              Billing and thermal printing stay independent
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              WhatsApp delivery is strictly optional and decoupled from core invoice creation. Even if
              a customer declines sharing a phone number, or if Meta’s API experiences temporary
              latency, your invoice saves and your 58mm/80mm paper receipt prints immediately.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-[#1D1D1F]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                <span>Works cleanly with or without WhatsApp configured</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                <span>No blocking spinners on your cashier’s billing button</span>
              </li>
            </ul>
          </div>

          <div className="apple-card p-7">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#34C759]/15 text-[#17722F]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-[#1D1D1F]">
              Brand trust + encrypted credential storage
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Guests recognize your restaurant name in WhatsApp instead of an anonymous aggregator
              bot. Credentials issued during Meta Embedded Signup are encrypted at rest and scoped to
              your restaurant tenant alone.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-[#1D1D1F]">
              <li className="flex items-start gap-2">
                <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                <span>Includes 300 WhatsApp receipts in Kanak Basic and 1,000 in Kanak Growth</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                <span>Opt-in customer phone records unlock repeat history on Kanak Growth</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 rounded-3xl border border-black/7 bg-white p-7 sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold text-[#1D1D1F]">
                Need 300 or 1,000 WhatsApp receipts each month?
              </h2>
              <p className="mt-1 text-sm text-[#6E6E73]">
                Start on Kanak Basic (₹399/month) or choose Kanak Growth (₹599/month) with customer
                history and priority support.
              </p>
            </div>
            <Link
              to="/pricing"
              className="apple-btn-primary inline-flex shrink-0 items-center gap-2 rounded-full px-6 py-2.5 text-sm"
            >
              <span>Compare Plans</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
