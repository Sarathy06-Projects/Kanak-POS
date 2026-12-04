import { BLOG_POSTS } from './blog-data';

export const SITE_URL = (
  import.meta.env?.VITE_SITE_URL || 'https://kanakpos.resonance.org.in'
).replace(/\/+$/, '');

export const SUPPORT_EMAIL = import.meta.env?.VITE_SUPPORT_EMAIL || 'projects.sarathy@gmail.com';

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  keywords: string;
  noindex?: boolean;
  breadcrumbLabel?: string;
  jsonLd?: Record<string, unknown>[];
}

export const FAQ_ITEMS = [
  {
    question: 'What devices does KANAK POS run on?',
    answer:
      'KANAK POS runs in modern desktop and tablet browsers across Windows PCs, macOS, iPad Safari, and Android tablets. You do not need proprietary POS hardware to start billing.',
  },
  {
    question: 'Does KANAK POS support 58mm and 80mm thermal receipt printers?',
    answer:
      'Yes. KANAK POS includes dedicated 58mm and 80mm thermal receipt layouts with live preview and margin controls, printing via your browser and OS print dialog over USB, LAN, or AirPrint.',
  },
  {
    question: 'How are GST, discounts, and bill totals calculated?',
    answer:
      'Every line item, bill-level discount, CGST/SGST split, and grand total is calculated on the server using integer-paise arithmetic. Finalized bills store immutable historical snapshots and unique sequential invoice numbers.',
  },
  {
    question: 'Can I edit or disable a menu item without affecting past bills?',
    answer:
      'Yes. Finalized bills preserve a snapshot of item name, unit price, quantity, and tax rules at billing time, so menu updates or out-of-stock toggles never alter historical invoices.',
  },
  {
    question: 'How does WhatsApp bill delivery work?',
    answer:
      'Each restaurant can connect its own WhatsApp Business Account via Meta Embedded Signup to dispatch approved receipt templates with a secure digital bill link. Counter billing and thermal printing remain fast even when WhatsApp is disconnected.',
  },
  {
    question: 'Are KANAK POS subscription prices inclusive of GST?',
    answer:
      'No. Listed prices—Kanak Basic at ₹399/month (₹3,990/year) and Kanak Growth at ₹599/month (₹5,990/year)—are exclusive of GST. Applicable 18% GST is calculated and shown clearly before Razorpay checkout.',
  },
  {
    question: 'Can cashiers create bills without editing menu prices or cancelling bills?',
    answer:
      'Yes. KANAK POS separates Owner and Cashier permissions. Owners control menu pricing, tax configuration, printer setup, reports, and bill cancellations, while Cashiers handle rapid counter billing and receipt printing.',
  },
  {
    question: 'Can I upgrade or switch between Monthly and Yearly plans later?',
    answer:
      'Yes. You can start on Kanak Basic and switch to Kanak Growth or change between Monthly and Yearly billing anytime.',
  },
] as const;

export const ORG_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'KANAK POS',
  url: SITE_URL,
  logo: `${SITE_URL}/kanak-logo.svg`,
  email: SUPPORT_EMAIL,
  areaServed: 'IN',
  description:
    'KANAK POS builds simple, affordable, GST-ready restaurant billing and thermal receipt printing software for Indian restaurants, cafes, and food outlets.',
};

export const WEBSITE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'KANAK POS',
  url: SITE_URL,
  inLanguage: 'en-IN',
};

export const SOFTWARE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'KANAK POS',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web, Windows, macOS, iPadOS, Android',
  url: SITE_URL,
  inLanguage: 'en-IN',
  description:
    'Simple restaurant billing software for Indian food businesses. Manage menus, compute GST totals on the server, print 58mm & 80mm thermal receipts, and send optional WhatsApp digital bills.',
  offers: [
    {
      '@type': 'Offer',
      name: 'Kanak Basic (Monthly)',
      price: '399',
      priceCurrency: 'INR',
      description: 'Monthly subscription excluding 18% GST.',
    },
    {
      '@type': 'Offer',
      name: 'Kanak Basic (Yearly)',
      price: '3990',
      priceCurrency: 'INR',
      description: 'Annual subscription excluding 18% GST (2 months free).',
    },
    {
      '@type': 'Offer',
      name: 'Kanak Growth (Monthly)',
      price: '599',
      priceCurrency: 'INR',
      description: 'Monthly subscription excluding 18% GST.',
    },
    {
      '@type': 'Offer',
      name: 'Kanak Growth (Yearly)',
      price: '5990',
      priceCurrency: 'INR',
      description: 'Annual subscription excluding 18% GST (2 months free).',
    },
  ],
};

export const FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_ITEMS.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.answer,
    },
  })),
};

function buildWebPageAndBreadcrumbs(
  path: string,
  title: string,
  description: string,
  breadcrumbLabel?: string
): Record<string, unknown>[] {
  const fullUrl = `${SITE_URL}${path === '/' ? '/' : path}`;
  const webPage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: fullUrl,
    inLanguage: 'en-IN',
    isPartOf: { '@type': 'WebSite', url: SITE_URL, name: 'KANAK POS' },
  };

  if (path === '/' || !breadcrumbLabel) {
    return [webPage];
  }

  const items: Array<{ '@type': 'ListItem'; position: number; name: string; item: string }> = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
  ];

  if (path.startsWith('/blog/')) {
    items.push({ '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` });
    items.push({ '@type': 'ListItem', position: 3, name: breadcrumbLabel, item: fullUrl });
  } else {
    items.push({ '@type': 'ListItem', position: 2, name: breadcrumbLabel, item: fullUrl });
  }

  return [
    webPage,
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items,
    },
  ];
}

export const STATIC_ROUTE_SEO: Record<string, RouteSeoMeta> = {
  '/': {
    path: '/',
    title: 'KANAK POS — Simple Restaurant Billing Software for Indian Restaurants',
    description:
      'Manage your restaurant menu, create bills in seconds, calculate GST accurately, and print 58mm/80mm customer receipts with KANAK POS. Starting at ₹399/month.',
    keywords:
      'restaurant billing software India, restaurant billing software, simple restaurant billing software, GST billing software for restaurants, KANAK POS',
    jsonLd: [ORG_SCHEMA, WEBSITE_SCHEMA, SOFTWARE_SCHEMA, FAQ_SCHEMA],
  },
  '/restaurant-billing-software-india': {
    path: '/restaurant-billing-software-india',
    breadcrumbLabel: 'Restaurant Billing Software India',
    title: 'Restaurant Billing Software India — Fast GST Billing & Receipts | KANAK POS',
    description:
      'Purpose-built restaurant billing software for India. Run counter billing on laptop, desktop, or tablet with CGST/SGST clarity, 58mm/80mm printing, and plans from ₹399/mo.',
    keywords:
      'restaurant billing software India, affordable restaurant billing software in India, hotel billing software India, GST restaurant billing app',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/restaurant-pos-software': {
    path: '/restaurant-pos-software',
    breadcrumbLabel: 'Restaurant POS Software',
    title: 'Restaurant POS Software India — Cloud Counter Billing & Reports | KANAK POS',
    description:
      'Cloud restaurant POS software for India without bloated setup. Manage menus, Cashier vs Owner permissions, payment mode splits (UPI/Cash/Card), and bill history.',
    keywords:
      'restaurant POS software India, POS software for restaurants, restaurant management software, restaurant POS software for small businesses',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/cafe-billing-software': {
    path: '/cafe-billing-software',
    breadcrumbLabel: 'Cafe Billing Software',
    title: 'Cafe Billing Software India — Fast Touch Counter Billing for Cafes & Bakeries | KANAK POS',
    description:
      'Easy billing software for cafes, coffee shops, bakeries, and tea counters in India. Tap items fast, print crisp 58mm or 80mm bills, and track UPI/Cash daily sales.',
    keywords:
      'cafe billing software, easy billing software for cafes, bakery billing software India, coffee shop POS India',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/small-restaurant-billing-software': {
    path: '/small-restaurant-billing-software',
    breadcrumbLabel: 'Small Restaurant Billing Software',
    title: 'Best Billing Software for Small Restaurants & Food Stalls in India | KANAK POS',
    description:
      'Affordable billing software for small restaurants, dhabas, tiffin centres, cloud kitchens, and family restaurants starting at ₹399/month. Zero hardware lock-in.',
    keywords:
      'best billing software for small restaurants, affordable restaurant billing software in India, small hotel billing app, dhaba food stall billing software',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/restaurant-billing-software-with-printer': {
    path: '/restaurant-billing-software-with-printer',
    breadcrumbLabel: 'Billing Software with Printer',
    title: 'Restaurant Billing Software with Thermal Printer (58mm & 80mm) | KANAK POS',
    description:
      'Create clean 58mm and 80mm thermal receipts with automatic text wrapping, custom business headers, GSTIN display, and USB/LAN/AirPrint system printing.',
    keywords:
      'restaurant billing software with thermal printer, restaurant receipt printing software, 58mm 80mm thermal printer software, how to print restaurant receipts',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/restaurant-menu-management': {
    path: '/restaurant-menu-management',
    breadcrumbLabel: 'Restaurant Menu Management',
    title: 'Restaurant Menu Management & Price Control Software | KANAK POS',
    description:
      'Organize restaurant categories, update item prices safely without altering past invoices, and toggle out-of-stock dishes off the billing counter in one tap.',
    keywords:
      'restaurant billing software with menu management, how to manage restaurant menu prices, restaurant category price management software',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/features': {
    path: '/features',
    breadcrumbLabel: 'Features',
    title: 'Features — Menu Management, Server-Verified GST Billing & Thermal Printing | KANAK POS',
    description:
      'Explore KANAK POS capabilities built for Indian food counters: category & item management, rapid touch/keyboard billing, integer-paise GST math, 58mm/80mm receipts, and immutable history.',
    keywords:
      'KANAK POS features, restaurant menu management, CGST SGST restaurant invoice, thermal receipt layout 58mm 80mm',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA],
  },
  '/pricing': {
    path: '/pricing',
    breadcrumbLabel: 'Pricing',
    title: 'Restaurant Billing Software Price in India — Plans from ₹399/mo | KANAK POS',
    description:
      'Transparent INR pricing for Indian restaurants. Kanak Basic at ₹399/month (₹3,990/year) and Kanak Growth at ₹599/month (₹5,990/year), excluding 18% GST.',
    keywords:
      'restaurant billing software cost in India, restaurant billing software price in India, Kanak Basic, Kanak Growth',
    jsonLd: [ORG_SCHEMA, SOFTWARE_SCHEMA, FAQ_SCHEMA],
  },
  '/whatsapp-receipts': {
    path: '/whatsapp-receipts',
    breadcrumbLabel: 'WhatsApp Receipts',
    title: 'WhatsApp Bill Delivery — Send Digital Receipts from Your Own Number | KANAK POS',
    description:
      'Connect your restaurant WhatsApp Business Account via Meta Embedded Signup and deliver approved utility receipt templates with a secure digital receipt link.',
    keywords:
      'WhatsApp restaurant bill, digital receipt WhatsApp India, Meta Cloud API Embedded Signup POS, KANAK POS WhatsApp',
    jsonLd: [ORG_SCHEMA],
  },
  '/security': {
    path: '/security',
    breadcrumbLabel: 'Security',
    title: 'Security & Multi-Tenant Architecture | KANAK POS',
    description:
      'How KANAK POS protects each restaurant tenant with PostgreSQL Row-Level Security, server-side calculation, integer-paise currency integrity, and immutable bill snapshots.',
    keywords:
      'secure restaurant POS, multi-tenant PostgreSQL RLS, immutable restaurant bills, GST audit trail billing software',
    jsonLd: [ORG_SCHEMA],
  },
  '/about': {
    path: '/about',
    breadcrumbLabel: 'About',
    title: 'About KANAK POS — Simple Billing Software Built for Indian Food Businesses',
    description:
      'Learn about the product philosophy behind KANAK POS: simple restaurant billing, faster counter service, less complexity, and honest INR pricing for India.',
    keywords: 'about KANAK POS, Indian restaurant POS company, simple restaurant software India',
    jsonLd: [ORG_SCHEMA],
  },
  '/contact': {
    path: '/contact',
    breadcrumbLabel: 'Contact',
    title: 'Contact & Support | KANAK POS',
    description:
      'Reach the KANAK POS team for onboarding assistance, printer setup questions, GST billing support, or subscription guidance in India.',
    keywords: 'KANAK POS contact, KANAK POS support email, restaurant POS onboarding help India',
    jsonLd: [ORG_SCHEMA],
  },
  '/blog': {
    path: '/blog',
    breadcrumbLabel: 'Blog',
    title: 'Restaurant Billing & POS Guides for India | KANAK POS Blog',
    description:
      'Practical guides for Indian restaurant owners on choosing billing software, understanding restaurant GST, picking 58mm vs 80mm thermal printers, and controlling menu prices.',
    keywords:
      'restaurant billing blog India, restaurant GST guide, thermal printer guide restaurant, manual vs digital billing',
    jsonLd: [ORG_SCHEMA, WEBSITE_SCHEMA],
  },
  '/privacy': {
    path: '/privacy',
    breadcrumbLabel: 'Privacy Policy',
    title: 'Privacy Policy | KANAK POS',
    description:
      'Read how KANAK POS handles restaurant account details, menu records, bill snapshots, and optional customer WhatsApp receipt delivery information.',
    keywords: 'KANAK POS privacy policy, restaurant billing data privacy',
    jsonLd: [ORG_SCHEMA],
  },
  '/terms': {
    path: '/terms',
    breadcrumbLabel: 'Terms of Service',
    title: 'Terms of Service | KANAK POS',
    description:
      'Terms governing KANAK POS restaurant billing software subscriptions, GST invoicing responsibilities, printer compatibility, and acceptable use.',
    keywords: 'KANAK POS terms of service, restaurant POS subscription terms',
    jsonLd: [ORG_SCHEMA],
  },
};

const PRIVATE_EXACT_PATHS = [
  '/auth',
  '/onboarding',
  '/dashboard',
  '/billing',
  '/history',
  '/menu',
  '/whatsapp',
  '/printer',
  '/settings',
];

export function isPrivateAppPath(pathname: string): boolean {
  if (pathname.startsWith('/r/')) return true;
  return PRIVATE_EXACT_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function getSeoForPath(pathname: string): RouteSeoMeta | null {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');

  if (isPrivateAppPath(normalized)) {
    return {
      path: normalized,
      title: 'KANAK POS — Workspace',
      description: 'KANAK POS restaurant billing workspace.',
      keywords: 'KANAK POS',
      noindex: true,
    };
  }

  if (normalized.startsWith('/blog/')) {
    const slug = normalized.slice('/blog/'.length);
    const post = BLOG_POSTS.find((p) => p.slug === slug);
    if (!post) return null;

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: post.title,
      description: post.metaDescription,
      datePublished: post.publishedAt,
      dateModified: post.publishedAt,
      inLanguage: 'en-IN',
      author: { '@type': 'Organization', name: 'KANAK POS' },
      publisher: {
        '@type': 'Organization',
        name: 'KANAK POS',
        logo: { '@type': 'ImageObject', url: `${SITE_URL}/kanak-logo.svg` },
      },
      mainEntityOfPage: `${SITE_URL}${normalized}`,
    };

    return {
      path: normalized,
      breadcrumbLabel: post.title,
      title: post.metaTitle,
      description: post.metaDescription,
      keywords: post.keywords,
      jsonLd: [
        ORG_SCHEMA,
        articleSchema,
        ...buildWebPageAndBreadcrumbs(normalized, post.title, post.metaDescription, post.title),
      ],
    };
  }

  const staticMeta = STATIC_ROUTE_SEO[normalized];
  if (!staticMeta) {
    return null;
  }

  return {
    ...staticMeta,
    jsonLd: [
      ...(staticMeta.jsonLd || []),
      ...buildWebPageAndBreadcrumbs(
        staticMeta.path,
        staticMeta.title,
        staticMeta.description,
        staticMeta.breadcrumbLabel
      ),
    ],
  };
}
