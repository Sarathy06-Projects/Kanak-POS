import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { trackEvent } from '../../lib/analytics';

interface LandingFaq {
  question: string;
  answer: string;
}

interface SeoLandingConfig {
  eyebrow: string;
  h1: string;
  subtitle: string;
  slug: string;
  highlights: readonly { title: string; detail: string }[];
  checklist: readonly string[];
  faqs: readonly LandingFaq[];
  relatedLinks: ReadonlyArray<{ label: string; to: string }>;
}

function SeoLandingTemplate({ config }: { config: SeoLandingConfig }) {
  const { user, restaurant } = useAuth();
  const primaryDestination = user ? (restaurant ? '/dashboard' : '/onboarding') : '/auth?mode=signup';
  const primaryLabel = user ? (restaurant ? 'Open Dashboard' : 'Complete Setup') : 'Get Started';

  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <article className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <header className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
            {config.eyebrow}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl">
            {config.h1}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
            {config.subtitle}
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to={primaryDestination}
              onClick={() =>
                trackEvent('cta_click', { label: 'landing_get_started', source: config.slug })
              }
              className="apple-btn-primary rounded-full px-6 py-2.5 text-sm"
            >
              <span>{primaryLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pricing"
              onClick={() =>
                trackEvent('cta_click', { label: 'landing_view_pricing', source: config.slug })
              }
              className="apple-btn-secondary rounded-full px-6 py-2.5 text-sm"
            >
              View Pricing (From ₹399/mo)
            </Link>
          </div>
        </header>

        <section aria-label="Core capabilities" className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-3">
          {config.highlights.map((item) => (
            <div key={item.title} className="apple-card p-6">
              <h2 className="text-base font-semibold text-[#1D1D1F]">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{item.detail}</p>
            </div>
          ))}
        </section>

        <section
          aria-label="Included in KANAK POS"
          className="mt-10 rounded-3xl border border-black/7 bg-white p-7 sm:p-9"
        >
          <h2 className="text-xl font-semibold text-[#1D1D1F]">
            Practical features your staff actually use daily
          </h2>
          <ul className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {config.checklist.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-[#1D1D1F]">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#17722F]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Frequently asked questions" className="mt-10 space-y-4">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-[#1D1D1F]">
            <HelpCircle className="h-5 w-5 text-[#0071E3]" aria-hidden="true" />
            <span>Common Questions</span>
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {config.faqs.map((faq) => (
              <div key={faq.question} className="apple-card p-6">
                <h3 className="text-base font-semibold text-[#1D1D1F]">{faq.question}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <nav
          aria-label="Related guides"
          className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/7 bg-white p-6"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Continue Exploring
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {config.relatedLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="text-sm font-medium text-[#0071E3] hover:underline"
                >
                  {link.label} →
                </Link>
              ))}
            </div>
          </div>

          <Link to={primaryDestination} className="apple-btn-primary rounded-full px-6 text-xs">
            {primaryLabel}
          </Link>
        </nav>
      </article>
    </div>
  );
}

export function IndiaBillingLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Restaurant Billing Software India',
        h1: 'GST-Ready Restaurant Billing Software for Indian Food Businesses',
        subtitle:
          'Manage your menu, calculate CGST/SGST accurately on the server, print 58mm or 80mm bills, and track daily UPI, Cash, and Card settlements with KANAK POS.',
        slug: '/restaurant-billing-software-india',
        highlights: [
          {
            title: 'Built Around Indian GST',
            detail:
              'Configure 15-digit GSTIN, Tax-Exclusive or Tax-Inclusive pricing, CGST/SGST splits, and rupee rounding cleanly for Indian outlets.',
          },
          {
            title: 'Predictable ₹399/month Starting Plan',
            detail:
              'No expensive per-module surprise quotes. Start with Kanak Basic at ₹399/month (₹3,990/year) + 18% GST.',
          },
          {
            title: 'Works Across Any Modern Counter Device',
            detail:
              'Run your billing counter from existing Windows PCs, macOS laptops, iPads, or Android tablets over any modern web browser.',
          },
        ],
        checklist: [
          'Category and dish price management with instant availability switches',
          'Server-side integer-paise calculation to eliminate rounding drift',
          'Monotonic sequential invoice numbers (e.g., INV-0001) scoped per outlet',
          'Owner-controlled bill cancellations with tracked audit reason',
          'Separate Owner vs Cashier roles via outlet join codes',
          'Optional Meta Embedded Signup WhatsApp digital bill delivery',
        ],
        faqs: [
          {
            question: 'Does KANAK POS support Indian rupee formatting and GST splits?',
            answer:
              'Yes. KANAK POS formats amounts in ₹ (INR), enforces optional 15-character GSTIN validation, and prints CGST/SGST splits clearly on receipts.',
          },
          {
            question: 'How fast can an Indian restaurant go live?',
            answer:
              'Most outlets create an account, enter outlet GST details, add categories/items (or seed starter menu items), and print a test bill within 10–15 minutes.',
          },
        ],
        relatedLinks: [
          { label: 'View Simple Pricing', to: '/pricing' },
          { label: '58mm vs 80mm Printer Guide', to: '/blog/restaurant-thermal-printer-guide-58mm-vs-80mm' },
          { label: 'How GST Works on Restaurant Bills', to: '/blog/how-gst-works-on-restaurant-bills' },
        ],
      }}
    />
  );
}

export function RestaurantPosLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Restaurant POS Software India',
        h1: 'Cloud Restaurant POS Software Without Clutter or Lock-In',
        subtitle:
          'Simple restaurant POS software designed for Indian counters: tap items, generate server-verified bills, reconcile Cash/UPI/Card sales, and monitor daily operations securely.',
        slug: '/restaurant-pos-software',
        highlights: [
          {
            title: 'Zero Counter Friction',
            detail:
              'Cashiers see big touch-friendly category tabs, search, cart adjustments, and instant one-click payment settlement.',
          },
          {
            title: 'Daily Payment Mode Visibility',
            detail:
              'Reconcile Cash, UPI, and Card totals automatically at closing time without manual calculator tallying.',
          },
          {
            title: 'Multi-Tenant RLS Security',
            detail:
              'Menu prices, customer receipts, and sales figures remain strictly isolated per outlet inside Neon PostgreSQL.',
          },
        ],
        checklist: [
          'Draft bill staging & instant finalize workflow',
          'Live search across all active menu dishes',
          'Configurable maximum discount guardrails set by Owner',
          'Immutable historical bill archive with instant thermal reprint',
          'Dashboard summaries by revenue, bill count, and payment mix',
          'Works reliably in Chrome, Safari, Edge across desktop and tablet',
        ],
        faqs: [
          {
            question: 'Do I have to buy proprietary POS hardware from KANAK POS?',
            answer:
              'No. KANAK POS works on standard laptops, desktops, iPads, and Android tablets paired with any USB, LAN, or AirPrint-supported thermal printer.',
          },
          {
            question: 'Can my cashiers change item rates on the counter?',
            answer:
              'No. Only Owners can edit menu pricing, GST configuration, or cancel finalized invoices—protecting counter cash integrity.',
          },
        ],
        relatedLinks: [
          { label: 'Explore Core Features', to: '/features' },
          { label: 'Security Architecture', to: '/security' },
          { label: 'Compare Pricing', to: '/pricing' },
        ],
      }}
    />
  );
}

export function CafeBillingLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Cafe & Bakery Billing Software',
        h1: 'Easy Billing Software for Cafes, Bakeries & Quick-Service Counters',
        subtitle:
          'Built for fast coffee, pastry, juice, and snack counters where queues move quickly and cashiers need effortless item tapping, UPI splitting, and clean 58mm receipts.',
        slug: '/cafe-billing-software',
        highlights: [
          {
            title: 'Fast Touch & Tablet Friendly Grid',
            detail:
              'Arrange beverages, bakes, and snacks cleanly on an iPad or counter monitor so orders take seconds to assemble.',
          },
          {
            title: 'Inclusive GST Pricing for Round Totals',
            detail:
              'Enable Tax-Inclusive pricing so ₹120 Cold Coffee or ₹60 Muffin prices print cleanly without confusing odd decimals.',
          },
          {
            title: '58mm Compact Receipt Ready',
            detail:
              'Ideal for compact 2-inch cafe thermal printers with crisp wrapping for item names, quantities, and UPI/Cash status.',
          },
        ],
        checklist: [
          'Quick toggle when seasonal bakes or pastries sell out',
          'Split settlement reporting for high-volume UPI counters',
          'Optional digital WhatsApp receipt link for paperless guests',
          'Fast bill history search and instant slip reprint',
          'Zero per-bill commission or hidden gateway surcharge',
          'Simple ₹399/month Kanak Basic plan',
        ],
        faqs: [
          {
            question: 'Is KANAK POS suitable for single-counter cafes and tea shops?',
            answer:
              'Yes. The counter workflow focuses purely on rapid item selection, billing, and printing without forcing table maps or complex kitchen setups.',
          },
          {
            question: 'Can we switch items off when a pastry batch finishes?',
            answer:
              'Yes. Owners can toggle item availability in Menu Management in one click, immediately preventing unavailable orders.',
          },
        ],
        relatedLinks: [
          { label: 'Menu Management Overview', to: '/restaurant-menu-management' },
          { label: '58mm vs 80mm Printer Guide', to: '/blog/restaurant-thermal-printer-guide-58mm-vs-80mm' },
          { label: 'View Pricing', to: '/pricing' },
        ],
      }}
    />
  );
}

export function SmallRestaurantLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Small Restaurant Billing Software',
        h1: 'Affordable Billing Software for Small Restaurants, Dhabas & Food Stalls',
        subtitle:
          'Stop losing money to handwritten bill pad errors. Switch to clean digital billing, automated daily totals, and printed customer slips starting at ₹399/month.',
        slug: '/small-restaurant-billing-software',
        highlights: [
          {
            title: 'Built for Budget-Conscious Owners',
            detail:
              'Avoid ₹12,000–₹25,000 upfront POS quotes. Pay ₹399/month or ₹3,990/year (2 months free) plus 18% GST.',
          },
          {
            title: 'Replace Carbon Pads on Day One',
            detail:
              'Eliminate manual addition mistakes, faded duplicate books, and late-night cash vs UPI reconciliation delays.',
          },
          {
            title: 'Starter Menu Seeding During Onboarding',
            detail:
              'New outlets can pre-seed starter items during workspace setup and customize prices in minutes.',
          },
        ],
        checklist: [
          'Simple setup: no on-site technician needed',
          'Clear Cash vs UPI daily totals on your dashboard',
          'Works cleanly with Zero-Tax (non-GST composition/unregistered) or GST outlets',
          'Sequential bill numbers keep every shift organized',
          'Zero hardware lock-in: use your existing laptop or tablet',
          'Dedicated Cashier access code for your counter staff',
        ],
        faqs: [
          {
            question: 'Does KANAK POS work if my small restaurant is not GST registered yet?',
            answer:
              'Yes. You can set Tax Mode to NONE during setup and still generate clean sequential bills and receipts.',
          },
          {
            question: 'What happens to old printed bills if I raise menu prices next month?',
            answer:
              'Previous bills keep the exact historical prices charged on that day through immutable invoice snapshots.',
          },
        ],
        relatedLinks: [
          { label: 'POS vs Manual Billing Comparison', to: '/blog/restaurant-billing-software-vs-manual-billing' },
          { label: 'Software Cost Breakdown India', to: '/blog/restaurant-billing-software-price-in-india' },
          { label: 'View Pricing', to: '/pricing' },
        ],
      }}
    />
  );
}

export function PrinterBillingLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Thermal Receipt Printing Software',
        h1: 'Restaurant Billing Software with 58mm & 80mm Thermal Printer Support',
        subtitle:
          'Format-locked thermal bills that never clip item totals. Preview receipt width, margins, and alignment live before sending crisp customer slips to USB, LAN, or AirPrint printers.',
        slug: '/restaurant-billing-software-with-printer',
        highlights: [
          {
            title: 'Dedicated 58mm & 80mm Layouts',
            detail:
              'Switch effortlessly between 58mm (2-inch) compact rolls and 80mm (3-inch) standard rolls inside Printer & Receipt settings.',
          },
          {
            title: 'Custom Margin & Alignment Controls',
            detail:
              'Fine-tune 0–10mm print margins, centered or left header alignment, business logo/header, and custom receipt footer notes.',
          },
          {
            title: 'Print Job Tracking & Reprints',
            detail:
              'Reprint any historical invoice straight from Bill History with clean item wrapping and monospaced column alignment.',
          },
        ],
        checklist: [
          'Automatic long dish name wrapping without price overflow',
          'Clean bill header with restaurant name, address, phone, and GSTIN',
          'Itemized CGST / SGST breakdown and discount summary lines',
          'Browser-native OS printing across Windows, macOS, iPad, and Android',
          'Instant test-print button inside Printer Settings',
          'Optional digital WhatsApp receipt link as paperless backup',
        ],
        faqs: [
          {
            question: 'Why do web printouts sometimes cut off the right column on 58mm rolls?',
            answer:
              'Generic web pages do not constrain box widths or wrap dish names properly. KANAK POS uses fixed 58mm/80mm print containers and monospaced alignment so amounts never clip.',
          },
          {
            question: 'Can we test receipt layout before buying a yearly plan?',
            answer:
              'Yes. You can test the interactive 58mm/80mm receipt preview on our homepage and configure your own printer settings inside onboarding right away.',
          },
        ],
        relatedLinks: [
          { label: '58mm vs 80mm Printer Buying Guide', to: '/blog/restaurant-thermal-printer-guide-58mm-vs-80mm' },
          { label: 'Try Live Receipt Demo', to: '/' },
          { label: 'View Pricing', to: '/pricing' },
        ],
      }}
    />
  );
}

export function MenuManagementLandingPage() {
  return (
    <SeoLandingTemplate
      config={{
        eyebrow: 'Restaurant Menu Management Software',
        h1: 'Simple Restaurant Menu Management & Real-Time Price Control',
        subtitle:
          'Keep your counter menu accurate every service. Create ordered categories, update dish prices in rupees and paise, toggle out-of-stock dishes in one click, and protect past GST history.',
        slug: '/restaurant-menu-management',
        highlights: [
          {
            title: 'Structured Categories & Display Order',
            detail:
              'Keep Breakfast, Starters, Main Course, Beverages, and Combos neatly sorted in the exact order your cashiers bill.',
          },
          {
            title: 'Instant Out-of-Stock Toggles',
            detail:
              'Mark sold-out dishes unavailable in one tap during rush hours so counter staff stop billing unavailable items immediately.',
          },
          {
            title: 'Historical Invoice Protection',
            detail:
              'Price edits apply forward to new bills while past finalized bills preserve their exact historical pricing snapshots.',
          },
        ],
        checklist: [
          'Owner-restricted menu editing prevents unauthorized counter discounts or price edits',
          'Decimal-safe price parsing stored accurately in integer paise',
          'Quick dish descriptions and optional product thumbnails',
          'One-click starter menu seeding for fast initial onboarding',
          'Live search across active menu items on Billing Counter',
          'Consistent rate enforcement validated server-side at bill creation',
        ],
        faqs: [
          {
            question: 'Can Cashiers add or change item prices during a shift?',
            answer:
              'No. Menu creation, category ordering, and item pricing updates are restricted exclusively to Owners.',
          },
          {
            question: 'How fast do menu price updates show up on the billing screen?',
            answer:
              'Immediately. As soon as you update an item rate or toggle availability, new bills created on any counter use the updated value.',
          },
        ],
        relatedLinks: [
          { label: 'Menu Price Management Guide', to: '/blog/how-to-manage-restaurant-menu-prices' },
          { label: 'Restaurant Billing Features', to: '/features' },
          { label: 'Get Started Free', to: '/auth?mode=signup' },
        ],
      }}
    />
  );
}
