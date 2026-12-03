import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileText,
  Lock,
  MessageCircle,
  Printer,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { trackEvent } from '../../lib/analytics';
import { InteractiveBillingDemo } from '../../components/marketing/InteractiveBillingDemo';
import { PricingSection } from '../../components/marketing/PricingSection';
import { FaqSection } from '../../components/marketing/FaqSection';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Add Menu',
    description:
      'Set up food categories, rupee prices, GST rules, and instant out-of-stock toggles before counter service begins.',
  },
  {
    step: '02',
    title: 'Select Items',
    description:
      'Tap menu tiles on laptop, desktop, iPad, or Android tablet, adjust quantities, apply owner-capped discounts, and pick UPI, Cash, or Card.',
  },
  {
    step: '03',
    title: 'Generate Bill',
    description:
      'Every subtotal, CGST/SGST tax breakdown, discount, and sequential bill number is calculated server-side in integer paise.',
  },
  {
    step: '04',
    title: 'Print & Share',
    description:
      'Print crisp 58mm or 80mm thermal receipts—or send an optional digital WhatsApp receipt link via your own business number.',
  },
] as const;

const CAPABILITY_CARDS = [
  {
    icon: Store,
    title: 'Simple Menu Management',
    description:
      'Group dishes by category, adjust pricing anytime, and toggle sold-out items off the counter screen in one tap without touching historical bills.',
  },
  {
    icon: Zap,
    title: 'Fast Counter Billing',
    description:
      'Built for rush-hour counters at cafes, bakeries, tiffin centres, dhabas, and family dining rooms so staff finish orders quickly.',
  },
  {
    icon: FileText,
    title: 'GST Billing Accuracy',
    description:
      'Tax-Exclusive, Tax-Inclusive, and Zero-Tax settings with exact integer-paise CGST and SGST splits calculated reliably on the server.',
  },
  {
    icon: Printer,
    title: '58mm & 80mm Thermal Receipts',
    description:
      'Receipt templates wrap long dish names cleanly without clipping and work through system print on USB, LAN, or AirPrint thermal printers.',
  },
  {
    icon: ClipboardCheck,
    title: 'Immutable Bill History',
    description:
      'Completed invoices remain append-only with timestamps, item snapshots, cashier names, payment splits, and owner-controlled cancellations.',
  },
  {
    icon: Users,
    title: 'Owner & Cashier Roles',
    description:
      'Keep pricing, tax rates, printer setup, and sales summaries restricted to Owners while giving Cashiers a focused billing counter.',
  },
] as const;

const OUTLET_GUIDES = [
  {
    to: '/restaurant-billing-software-india',
    title: 'Restaurant Billing Software India',
    desc: 'GST-ready billing built for Indian independent restaurants and food outlets.',
  },
  {
    to: '/restaurant-pos-software',
    title: 'Restaurant POS Software',
    desc: 'Cloud counter workspace with Cash, UPI & Card split tracking.',
  },
  {
    to: '/cafe-billing-software',
    title: 'Cafe Billing Software',
    desc: 'Quick touch billing for coffee shops, bakeries, and tea counters.',
  },
  {
    to: '/small-restaurant-billing-software',
    title: 'Small Restaurant Billing',
    desc: 'Affordable plans starting at ₹399/month for tight-margin eateries.',
  },
  {
    to: '/restaurant-billing-software-with-printer',
    title: 'Billing Software with Printer',
    desc: '58mm & 80mm thermal slip formatting with live preview and margin setup.',
  },
  {
    to: '/restaurant-menu-management',
    title: 'Restaurant Menu Management',
    desc: 'Category sorting, rate edits, and instant out-of-stock toggles.',
  },
] as const;

const TRUST_PILLARS = [
  {
    icon: Database,
    title: 'Isolated Multi-Tenant Database',
    description:
      'Each outlet’s menu, bills, and customer records stay strictly isolated via PostgreSQL Row-Level Security policies.',
  },
  {
    icon: Lock,
    title: 'Server-Verified Billing Math',
    description:
      'Invoice totals, discounts, GST splits, and sequential invoice numbers are computed on the server—never blindly trusted from client browsers.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified Session Security',
    description:
      'Every API request checks signed JWKS JWT tokens and role permissions so cashiers and owners access only what they should.',
  },
] as const;

export function HomePage() {
  const { user, restaurant } = useAuth();
  const getStartedTo = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth?mode=signup';
  const getStartedLabel = user ? (restaurant ? 'Open Dashboard' : 'Complete Setup') : 'Get Started';

  return (
    <div>
      {/* Hero Section */}
      <section aria-labelledby="hero-heading" className="pt-12 pb-16 sm:pt-20 sm:pb-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-black/8 bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" aria-hidden="true" />
              <span>KANAK POS · Simple restaurant billing. Faster service. Less complexity.</span>
            </div>

            <h1
              id="hero-heading"
              className="mt-6 text-4xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]"
            >
              Simple Restaurant Billing Software for Indian Restaurants
            </h1>

            <p className="mt-5 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
              Manage your restaurant menu, create bills in seconds and print customer receipts with
              KANAK POS. Simple restaurant billing software designed for Indian food businesses.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to={getStartedTo}
                onClick={() => trackEvent('cta_click', { label: 'hero_get_started', source: '/' })}
                className="apple-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-sm sm:w-auto"
              >
                <span>{getStartedLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/pricing"
                onClick={() => trackEvent('cta_click', { label: 'hero_view_pricing', source: '/' })}
                className="apple-btn-secondary inline-flex w-full items-center justify-center rounded-full px-7 py-3 text-sm sm:w-auto"
              >
                View Pricing
              </Link>
            </div>

            <dl className="mt-10 grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
              <div className="rounded-2xl border border-black/6 bg-white/80 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-[#86868B]">
                  Plans From
                </dt>
                <dd className="mt-1 text-sm font-semibold text-[#1D1D1F]">₹399/mo + GST</dd>
              </div>
              <div className="rounded-2xl border border-black/6 bg-white/80 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-[#86868B]">
                  Receipts
                </dt>
                <dd className="mt-1 text-sm font-semibold text-[#1D1D1F]">58mm &amp; 80mm Print</dd>
              </div>
              <div className="rounded-2xl border border-black/6 bg-white/80 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-[#86868B]">
                  Tax Support
                </dt>
                <dd className="mt-1 text-sm font-semibold text-[#1D1D1F]">CGST &amp; SGST Ready</dd>
              </div>
              <div className="rounded-2xl border border-black/6 bg-white/80 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-[#86868B]">
                  Runs On
                </dt>
                <dd className="mt-1 text-sm font-semibold text-[#1D1D1F]">PC, Laptop &amp; Tablet</dd>
              </div>
            </dl>
          </div>

          {/* Interactive Product Preview */}
          <div className="mt-14">
            <div className="mb-4 flex flex-col items-center justify-between gap-2 text-center sm:flex-row sm:text-left">
              <div>
                <h2 className="text-lg font-semibold text-[#1D1D1F]">
                  Interactive restaurant counter &amp; thermal receipt preview
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Tap dishes, change payment mode (UPI, Cash, Card), and compare 58mm vs 80mm bills
                  before signing up.
                </p>
              </div>
              <Link
                to="/features"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] hover:underline"
              >
                <span>Explore all KANAK POS features</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <InteractiveBillingDemo />
          </div>
        </div>
      </section>

      {/* 4-Step Workflow */}
      <section aria-labelledby="workflow-heading" className="border-t border-black/6 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
              Counter Billing Workflow
            </p>
            <h2
              id="workflow-heading"
              className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl"
            >
              Train a new cashier in five minutes—even during lunch rush.
            </h2>
            <p className="mt-3 text-base text-[#6E6E73]">
              Built for busy Indian counters from tiffin centres and bakeries to cafes and family
              restaurants—without heavy ERP screens.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-black/7 bg-[#F5F5F7]/70 p-6"
              >
                <span className="inline-flex h-7 items-center rounded-full bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] shadow-2xs">
                  Step {item.step}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-[#1D1D1F]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section aria-labelledby="capabilities-heading" className="border-t border-black/6 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
                Actual Product Capabilities
              </p>
              <h2
                id="capabilities-heading"
                className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl"
              >
                Everything Indian food outlets use every shift—nothing bloated.
              </h2>
            </div>
            <Link
              to="/features"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] hover:underline"
            >
              <span>See complete feature breakdown</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITY_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <article key={card.title} className="apple-card p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[#1D1D1F]">{card.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{card.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Tailored Guides & Outlet Solutions (Internal Linking Hub) */}
      <section aria-labelledby="outlet-guides-heading" className="border-t border-black/6 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
              Built for Indian Food Businesses
            </p>
            <h2
              id="outlet-guides-heading"
              className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl"
            >
              Billing workflows matched to your outlet format.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#6E6E73] sm:text-base">
              Whether you operate an independent eatery, bakery, cafe, dhaba, food stall, or cloud
              kitchen across Tamil Nadu (Chennai, Coimbatore, Madurai, Salem, Erode, Tiruchirappalli)
              or major cities like Bengaluru, Hyderabad, Mumbai, Delhi, Pune, and Kochi, explore the
              setup tailored to your counter.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {OUTLET_GUIDES.map((guide) => (
              <Link
                key={guide.to}
                to={guide.to}
                className="group rounded-2xl border border-black/8 bg-[#F5F5F7]/65 p-5 transition-all hover:border-[#0071E3]/40 hover:bg-white hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1D1D1F] group-hover:text-[#0071E3]">
                    {guide.title}
                  </h3>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-[#86868B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0071E3]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2 text-sm text-[#6E6E73]">{guide.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Hardware, GST & WhatsApp */}
      <section aria-labelledby="operations-heading" className="border-t border-black/6 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <div className="apple-card p-7 sm:p-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-medium text-[#1D1D1F]">
                <Smartphone className="h-3.5 w-3.5 text-[#0071E3]" aria-hidden="true" />
                <span>Hardware &amp; GST Readiness</span>
              </div>

              <h2
                id="operations-heading"
                className="mt-4 text-2xl font-semibold tracking-tight text-[#1D1D1F]"
              >
                Indian GST clarity and browser-based thermal printing.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-[#6E6E73]">
                Run KANAK POS on Windows laptops, desktops, iPads, or Android tablets inside Chrome
                or Safari. Configure your GSTIN, receipt footer note, and paper roll once and print
                cleanly without proprietary bridges.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#1D1D1F]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>58mm compact rolls and 80mm standard counter rolls with custom margins</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>Tax-Exclusive &amp; Tax-Inclusive GST with CGST/SGST splits</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>Daily settlement visibility across UPI, Cash, and Card payments</span>
                </li>
              </ul>
            </div>

            <div className="apple-card p-7 sm:p-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#34C759]/15 px-3 py-1 text-xs font-medium text-[#17722F]">
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Optional WhatsApp Bill Delivery</span>
              </div>

              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                Deliver digital receipts from your restaurant’s own number.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-[#6E6E73]">
                Connect your restaurant’s WhatsApp Business Account via Meta Embedded Signup so
                customers receive digital receipt links directly from your verified brand profile.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#1D1D1F]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>Asynchronous dispatch never slows down billing or paper printing</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>300 WhatsApp receipts/month in Basic · 1,000/month in Growth</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]" aria-hidden="true" />
                  <span>Live status tracking inside Bill History (sent, delivered, failed)</span>
                </li>
              </ul>

              <div className="mt-6">
                <Link
                  to="/whatsapp-receipts"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] hover:underline"
                >
                  <span>Read how WhatsApp bill delivery works</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Trust */}
      <section aria-labelledby="trust-heading" className="border-t border-black/6 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
                Engineering &amp; Trust
              </p>
              <h2
                id="trust-heading"
                className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl"
              >
                Reliable billing architecture built to protect your numbers.
              </h2>
            </div>
            <Link
              to="/security"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] hover:underline"
            >
              <span>Review security practices</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {TRUST_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-2xl border border-black/7 bg-[#F5F5F7]/75 p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#1D1D1F] shadow-xs">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-[#1D1D1F]">{pillar.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{pillar.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Transparent Pricing */}
      <div className="border-t border-black/6">
        <PricingSection />
      </div>

      {/* FAQ */}
      <div className="border-t border-black/6 bg-white">
        <FaqSection />
      </div>

      {/* Bottom CTA */}
      <section aria-labelledby="bottom-cta-heading" className="border-t border-black/6 py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2
            id="bottom-cta-heading"
            className="text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl"
          >
            Start creating faster, cleaner restaurant bills today.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base text-[#6E6E73]">
            Create your KANAK POS account, add your menu in minutes, test receipt printing, and
            subscribe only when your outlet is ready.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to={getStartedTo}
              onClick={() => trackEvent('cta_click', { label: 'footer_get_started', source: '/' })}
              className="apple-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full px-7 py-3 text-sm sm:w-auto"
            >
              <span>{getStartedLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pricing"
              onClick={() => trackEvent('cta_click', { label: 'footer_view_pricing', source: '/' })}
              className="apple-btn-secondary inline-flex w-full items-center justify-center rounded-full px-7 py-3 text-sm sm:w-auto"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
