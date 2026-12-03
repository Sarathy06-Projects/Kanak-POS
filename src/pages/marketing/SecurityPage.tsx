import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Database,
  FileLock2,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { SUPPORT_EMAIL } from '../../lib/seo';

const ARCHITECTURE_CONTROLS = [
  {
    icon: Database,
    title: 'Multi-Tenant Row-Level Isolation',
    description:
      'Menu items, bill headers, bill lines, customer records, and restaurant settings carry an explicit tenant scope enforced at the database layer via PostgreSQL Row-Level Security (RLS).',
  },
  {
    icon: Lock,
    title: 'Server-Verified Pricing & GST Totals',
    description:
      'Client browsers send item IDs and quantities—never arbitrary totals. Kanak computes line amounts, CGST, SGST, and grand totals server-side in integer paise from verified database rates.',
  },
  {
    icon: FileLock2,
    title: 'Append-Only Bill Integrity',
    description:
      'Once generated, bills keep an immutable snapshot of item name, unit rate, GST percentage, payment mode, cashier attribution, and sequential bill number for clean reconciliation.',
  },
  {
    icon: KeyRound,
    title: 'JWKS-Verified Authentication',
    description:
      'User sessions authenticate via signed JWT tokens validated against Neon Auth JWKS keys on every API call so unauthenticated or mismatched-tenant requests are rejected.',
  },
  {
    icon: UserCheck,
    title: 'Role-Based Counter Access',
    description:
      'Owners configure outlet details, menu prices, GST rules, WhatsApp integration, and team roles. Cashiers stay focused on rapid counter billing and receipt reprints.',
  },
  {
    icon: ShieldCheck,
    title: 'Duplicate Subscription Safeguards',
    description:
      'Subscription checkout enforces server-side idempotency and active-subscription state verification to guard against accidental double billing.',
  },
] as const;

export function SecurityPage() {
  const { user, restaurant } = useAuth();
  const appDestination = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth';

  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <section aria-labelledby="security-title" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
            Security &amp; Multi-Tenant Architecture
          </p>
          <h1
            id="security-title"
            className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl"
          >
            Built on clear engineering safeguards, not buzzwords.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
            Your menu pricing, daily sales totals, and customer billing history belong exclusively
            to your outlet. Here is exactly how Kanak POS isolates tenant data and verifies billing
            accuracy in production.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {ARCHITECTURE_CONTROLS.map((control) => {
            const Icon = control.icon;
            return (
              <article key={control.title} className="apple-card p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black/5 text-[#1D1D1F]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-[#1D1D1F]">{control.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
                  {control.description}
                </p>
              </article>
            );
          })}
        </div>

        {/* Operational Transparency */}
        <div className="mt-12 rounded-3xl border border-black/7 bg-white p-7 sm:p-9">
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Practical safeguards you can verify every day
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-start gap-2.5 text-sm text-[#1D1D1F]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
              <span>
                Strict HTTP transport headers (`X-Content-Type-Options`, frame protection, clean
                referrer policy) across app and marketing routes
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-sm text-[#1D1D1F]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
              <span>
                Restaurant-owned WhatsApp Business credentials encrypted and isolated per outlet
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-sm text-[#1D1D1F]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
              <span>
                No shared customer pools across different restaurants—your diners remain yours
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-sm text-[#1D1D1F]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
              <span>
                Direct engineering support channel at{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#0071E3] hover:underline">
                  {SUPPORT_EMAIL}
                </a>
              </span>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap gap-3 border-t border-black/6 pt-6">
            <Link to={appDestination} className="apple-btn-primary rounded-full px-6 py-2.5 text-sm">
              {user ? (restaurant ? 'Open Dashboard' : 'Complete Setup') : 'Sign In to Kanak POS'}
            </Link>
            <Link to="/privacy" className="apple-btn-secondary rounded-full px-6 py-2.5 text-sm">
              Read Privacy Policy
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
