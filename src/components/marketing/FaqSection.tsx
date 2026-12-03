import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS } from '../../lib/seo';

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
          Frequently Asked Questions
        </p>
        <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F] sm:text-4xl">
          Clear answers before you start.
        </h2>
        <p className="mt-3 text-[15px] text-[#6E6E73]">
          Everything owners ask about thermal printers, GST billing, staff roles, and WhatsApp
          receipts.
        </p>
      </div>

      <div className="apple-card mt-10 divide-y divide-black/[0.06] overflow-hidden">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.question}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${idx}`}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full items-center justify-between gap-4 px-6 py-4.5 text-left transition-colors hover:bg-[#F5F5F7]/65 focus-visible:ring-4 focus-visible:ring-[#0071E3]/20 focus-visible:outline-none"
              >
                <span className="text-[15px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
                  {item.question}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#6E6E73] transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              <div
                id={`faq-panel-${idx}`}
                className={isOpen ? 'px-6 pb-5 text-sm leading-relaxed text-[#6E6E73]' : 'hidden'}
              >
                {item.answer}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
