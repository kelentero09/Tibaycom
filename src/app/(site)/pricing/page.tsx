import type { Metadata } from 'next';
import { PricingTable } from '@/components/pricing-table';
import { withNext } from '@/lib/safe-next';
import { getSession } from '@/server/auth';
import { getPlanConfig } from '@/server/entitlements';
import { getT } from '@/server/locale';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Tibay PH is free to start. Premium lists your page first in the directory with a Featured badge, and adds more projects and unlimited branded quotations.',
  alternates: { canonical: '/pricing' },
};

const faqs = [
  { q: 'How does Premium help clients find me?', a: 'Premium pages are listed ahead of free pages in the directory, including searches for your profession and province, and carry a Featured badge. Recent posts by Premium members are also pinned at the top of the community feed (the three newest, for up to three days). Every member, free or Premium, can see how many people visited their page and sent a request.' },
  { q: 'How do I pay?', a: 'Securely through PayPal, using your PayPal balance or a debit/credit card. You pay for one month or one year at a time. Tibay PH never sees or stores your card details.' },
  { q: 'Will I be charged automatically?', a: 'Not unless you ask for it. By default Premium is a one-time payment: it does not renew, and we email you a reminder before it ends so you can decide whether to pay again. If you prefer, you can choose automatic renewal at checkout — PayPal then charges you every month or year only after you tick a box agreeing to it, and you can cancel any time from your subscription page or your PayPal account.' },
  { q: 'What happens when my Premium ends or I cancel?', a: 'You keep Premium until the end of the period you already paid for, then your account returns to the Free plan. Nothing is deleted — projects and photos beyond the Free limits are simply hidden until you upgrade again.' },
  { q: 'Can I get a refund?', a: 'Contact us within 7 days of payment if something went wrong and we will make it right.' },
];

export default async function PricingPage() {
  const [config, session, t] = await Promise.all([getPlanConfig(), getSession(), getT()]);
  return (
    <div className="container-page grid gap-12 py-10">
      <div className="grid gap-2">
        <h1 className="border-l-4 border-brand pl-3 text-3xl font-semibold leading-tight sm:text-4xl">{t.pricing.title}</h1>
        <p className="max-w-xl text-muted-foreground">{t.pricing.subtitle}</p>
      </div>
      <PricingTable config={config} freeHref={session ? '/onboarding' : '/register'} premiumHref={session ? '/account/subscription' : withNext('/register', '/account/subscription')} labels={t.pricing} />
      <section aria-labelledby="faq-heading" className="grid gap-4">
        <h2 id="faq-heading" className="text-xl font-semibold">
          Questions
        </h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          {faqs.map((faq) => (
            <div key={faq.q} className="rounded-xl border bg-background p-5 shadow-card">
              <dt className="font-medium">{faq.q}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{faq.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
