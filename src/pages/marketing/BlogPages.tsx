import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Clock } from 'lucide-react';
import { BLOG_POSTS, getBlogPostBySlug } from '../../lib/blog-data';

export function BlogIndexPage() {
  return (
    <div className="pb-20 pt-12 sm:pt-16">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <header className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0071E3]">
            KANAK POS Resources
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-5xl">
            Practical Guides for Indian Restaurant Billing &amp; Operations
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6E6E73] sm:text-lg">
            Clear playbooks written for restaurant owners and counter managers on GST invoices,
            thermal receipt printers, menu pricing, and billing software ROI.
          </p>
        </header>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {BLOG_POSTS.map((post) => (
            <article key={post.slug} className="apple-card flex flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="flex items-center gap-3 text-xs text-[#86868B]">
                  <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 font-semibold text-[#0071E3]">
                    {post.category}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {post.readingTime}
                  </span>
                </div>

                <h2 className="mt-3 text-xl font-semibold tracking-tight text-[#1D1D1F]">
                  <Link to={`/blog/${post.slug}`} className="hover:text-[#0071E3]">
                    {post.title}
                  </Link>
                </h2>

                <p className="mt-2.5 text-sm leading-relaxed text-[#6E6E73]">{post.excerpt}</p>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-black/6 pt-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#86868B]">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {post.publishedAt}
                </span>
                <Link
                  to={`/blog/${post.slug}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#0071E3] hover:underline"
                >
                  Read guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const post = getBlogPostBySlug(slug);

  if (!post) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
          <BookOpen className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-[#1D1D1F]">Article not found</h1>
        <p className="mt-2 text-sm text-[#6E6E73]">
          The requested billing guide does not exist or moved.
        </p>
        <Link to="/blog" className="apple-btn-primary mt-6 rounded-full px-6 text-xs">
          Back to All Guides
        </Link>
      </div>
    );
  }

  return (
    <div className="pb-20 pt-10 sm:pt-14">
      <article className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <Link
          to="/blog"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0071E3] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Blog Guides
        </Link>

        <header className="mt-5">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#86868B]">
            <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 font-semibold text-[#0071E3]">
              {post.category}
            </span>
            <span>{post.publishedAt}</span>
            <span>·</span>
            <span>{post.readingTime}</span>
          </div>

          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#1D1D1F] sm:text-4xl">
            {post.title}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-[#6E6E73]">{post.excerpt}</p>
        </header>

        <div className="mt-8 space-y-8 rounded-3xl border border-black/7 bg-white p-7 sm:p-9">
          {post.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-xl font-semibold text-[#1D1D1F]">{section.heading}</h2>
              {section.paragraphs.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-[#3A3A3C] sm:text-[15px]">
                  {p}
                </p>
              ))}
              {section.bullets && (
                <ul className="list-disc space-y-2 pl-5 text-sm text-[#3A3A3C]">
                  {section.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <div className="border-t border-black/6 pt-6">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
              Recommended KANAK POS Pages
            </h3>
            <div className="mt-3 flex flex-wrap gap-3">
              {post.relatedLinks.map((link) => (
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
        </div>

        <aside className="mt-8 rounded-3xl border border-black/7 bg-white p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h2 className="text-lg font-semibold text-[#1D1D1F]">
              Ready to try simpler counter billing?
            </h2>
            <p className="mt-1 text-sm text-[#6E6E73]">
              Set up your menu and print test receipts in minutes with KANAK POS.
            </p>
          </div>
          <div className="mt-4 flex shrink-0 gap-2.5 sm:mt-0">
            <Link to="/auth?mode=signup" className="apple-btn-primary rounded-full px-5 text-xs">
              Get Started
            </Link>
            <Link to="/pricing" className="apple-btn-secondary rounded-full px-5 text-xs">
              View Pricing
            </Link>
          </div>
        </aside>
      </article>
    </div>
  );
}
