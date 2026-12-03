import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  Printer,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const FEATURE_GROUPS = [
  {
    icon: Store,
    category: 'Menu Management',
    title: 'Organize dishes, prices, and availability in seconds',
    description:
      'Keep counter billing accurate from opening bell to closing time without calling support for every price change.',
    bullets: [
      'Group menu items by custom categories such as Starters, Combos, Beverages, or Desserts',
      'Toggle item availability on or off immediately when dishes sell out during rush hour',
      'Configure per-item pricing and GST applicability so tax totals stay consistent across shifts',
    ],
  },
  {
    icon: CreditCard,
    category: 'Counter Billing',
    title: 'Tap-first billing workspace for desktop and tablet counters',
    description:
      'Designed around the real four-step counter loop so new staff can process orders quickly without guesswork.',
    bullets: [
      'Filter dishes by category or search instantly by item name',
      'Increment quantities, edit line counts, and switch payment modes (UPI, Cash, Card)',
      'Server-calculated subtotal, CGST, SGST, and grand total in integer paise prevent rounding drift',
    ],
  },
  {
    icon: Printer,
    category: 'Thermal Receipt Printing',
    title: 'Clean 58mm & 80mm bills with automatic text wrapping',
    description:
      'Generate crisp thermal bills across Windows, macOS, iPad AirPrint, and Android tablets using native system print.',
    bullets: [
      'Dedicated print layout rules for 58mm (2-inch) and 80mm (3-inch) paper rolls',
      'Long dish names wrap gracefully across lines so quantities, rates, and amounts never clip',
      'Configure business header, address, phone number, GSTIN, FSSAI license, and footer message',
    ],
  },
  {
    icon: ClipboardList,
    category: 'Bill History & Audit Trail',
    title: 'Immutable sequential invoices with quick reprint',
    description:
      'Every generated bill stays searchable and unchanged after completion so daily reconciliation matches reality.',
    bullets: [
      'Monotonic, outlet-scoped sequential bill numbers with date-time stamps',
      'Inspect line items, payment mode, cashier attribution, and GST breakdown per bill',
      'Reprint thermal receipts or check customer WhatsApp receipt delivery status anytime',
    ],
  },
  {
    icon: BarChart3,
    category: 'Sales Reports & Customer History',
    title: 'Clear daily summaries without spreadsheet gymnastics',
    description:
      'Track revenue by day, payment mode, and top-selling dishes—plus repeat customer phone history in Kanak Growth.',
    bullets: [
      'Daily totals broken down cleanly across UPI, Cash, and Card settlements (Basic & Growth)',
      'Item-wise demand and advanced sales trends to spot high-margin dishes (Growth)',
      'Customer billing history linked by opt-in phone number for faster repeat visits (Growth)',
    ],
  },
  {
    icon: Users,
    category: 'Team Access',
    title: 'Separate Owner control from Cashier execution',
    description:
      'Protect menu prices, tax rates, and business reports while letting cashiers handle counter billing effortlessly.',
    bullets: [
      'Owner role manages menu setup, restaurant GST settings, team invitations, and sales reports',
      'Cashier role accesses the billing counter, receipt printing, and recent bill lookup cleanly',
      'Scoped strict multi-tenant session tokens ensure staff only ever see their outlet',
    ],
  },
] as const;

export function FeaturesPage() {
  const { user, restaurant } = useAuth();
  const appDestination = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth';

  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <section aria-labelledby="features-title" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
            POS Capabilities
          </p>
          <h1
            id="features-title"
            className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl"
          >
            Focused restaurant billing features engineered for speed and accuracy.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
            Every feature inside Kanak POS supports real counter operations: accurate menu rates,
            fast billing, reliable 58mm/80mm thermal receipts, GST clarity, and transparent close-of-day
            reports.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to={appDestination} className="apple-btn-primary rounded-full px-6 py-2.5 text-sm">
              {user ? (restaurant ? 'Open Dashboard' : 'Complete Setup') : 'Open Kanak POS'}
            </Link>
            <Link to="/pricing" className="apple-btn-secondary rounded-full px-6 py-2.5 text-sm">
              Compare Basic &amp; Growth Plans
            </Link>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2">
          {FEATURE_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <article key={group.category} className="apple-card p-7">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                    {group.category}
                  </span>
                </div>
                <h2 className="mt-4 text-xl font-semibold text-[#1D1D1F]">{group.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{group.description}</p>
                <ul className="mt-5 space-y-2.5 border-t border-black/6 pt-4 text-sm text-[#1D1D1F]">
                  {group.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        {/* Comparison note */}
        <div className="mt-12 rounded-3xl border border-black/7 bg-white p-7 sm:p-9">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#17722F]">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Right-Sized Plans</span>
              </div>
              <h2 className="mt-2 text-2xl font-semibold text-[#1D1D1F]">
                Start with Kanak Basic at ₹399/month or grow into ₹599/month.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
                Both plans include unlimited bill creation, menu management, thermal printer support,
                and clear sales visibility. Upgrade to Kanak Growth anytime for 1,000 WhatsApp
                receipts, customer history, advanced reports, and priority support.
              </p>
            </div>
            <Link
              to="/pricing"
              className="apple-btn-primary inline-flex shrink-0 items-center gap-2 rounded-full px-6 py-3 text-sm"
            >
              <span>See Pricing &amp; Yearly Savings</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-[#86868B]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              All subscription prices are exclusive of GST. GST will be calculated and added at
              checkout.
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}
