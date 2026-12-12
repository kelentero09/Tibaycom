import type { Metadata } from 'next';
import { PricingTable } from '@/components/pricing-table';
import { getSession } from '@/server/auth';
import { getPlanConfig } from '@/server/entitlements';
import { getT } from '@/server/locale';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'Tibay PH is free to start. Premium adds more projects, unlimited branded quotations and a custom cover photo.',
  alternates: { canonical: '/pricing' },
};

const faqs = [
  { q: 'How do I pay?', a: 'Securely through PayPal, using your PayPal balance or a debit/credit card. Premium renews automatically each month or year, and you can cancel any time from your subscription page. Tibay PH never sees or stores your card details.' },
  { q: 'Will I be charged automatically?', a: 'Yes. Premium is a PayPal subscription: PayPal charges you every month or every year, depending on the plan you choose, until you cancel. You can cancel any time from your subscription page or your PayPal account.' },
  { q: 'What happens if I cancel?', a: 'You keep Premium until the end of the period you already paid for, then your account returns to the Free plan. Nothing is deleted — projects and photos beyond the Free limits are simply hidden until you upgrade again.' },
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
      <PricingTable config={config} freeHref={session ? '/onboarding' : '/register'} premiumHref={session ? '/account/subscription' : '/register'} labels={t.pricing} />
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
