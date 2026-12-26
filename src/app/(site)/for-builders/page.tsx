import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, BarChart3, Check, FileText, Images, Inbox, QrCode, Search, Star } from 'lucide-react';
import { PricingTable } from '@/components/pricing-table';
import { QuotationDocumentView } from '@/components/quotations/quotation-document';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import type { QuotationBranding, QuotationDocument } from '@/lib/quotation-pdf';
import { getSession } from '@/server/auth';
import { getPlanConfig } from '@/server/entitlements';
import { getLocale, getT } from '@/server/locale';

export const metadata: Metadata = {
  title: 'For contractors and builders',
  description: 'A free page for your construction business: show finished projects, send professional quotations, collect reviews and get found by clients near you.',
  alternates: { canonical: '/for-builders' },
};

/** A made-up business used only to show what a quotation looks like. Clearly labelled as a sample on the page. */
const sampleQuotation: QuotationDocument = {
  number: 'Q-SAMPLE-001',
  title: 'Kitchen and dirty-kitchen renovation',
  clientName: 'Sample Client',
  clientAddress: 'Cebu City, Cebu',
  clientContact: '',
  issueDate: '2026-01-12',
  validUntil: '2026-02-11',
  items: [
    { type: 'material', description: 'Ceramic floor tiles 60×60', quantity: 18, unit: 'sqm', unitPrice: 65_000 },
    { type: 'material', description: 'Cement, sand and tile adhesive', quantity: 1, unit: 'lot', unitPrice: 850_000 },
    { type: 'labor', description: 'Tile setting and masonry', quantity: 6, unit: 'days', unitPrice: 250_000 },
    { type: 'service', description: 'Hauling and site clean-up', quantity: 1, unit: 'lot', unitPrice: 350_000 },
  ],
  discountType: 'percent',
  discountValue: 500,
  taxRateBps: 0,
  paymentTerms: '50% down payment, 50% on turnover.',
  notes: '',
};
const sampleBranding: QuotationBranding = { businessName: 'Your Business Name', addressLine: 'Your city, your province', phone: '0917 000 0000', email: '', logoUrl: null, showPlatformFooter: true };

const copy = {
  en: {
    eyebrow: 'For contractors, architects, engineers and skilled workers',
    title: 'Look as professional online as the work you build.',
    subtitle: 'Most clients check you online before they call. Tibay PH gives you a page that shows your finished projects, a quotation maker that does the maths, and a listing where clients search by trade and location.',
    cta: 'Create my free page',
    ctaNote: 'Free forever plan · No credit card · About 2 minutes',
    freeTitle: 'What you get for free',
    free: [
      { icon: Images, title: 'Your own page', body: 'A link you can send to any client, with your projects, services, service areas and contact buttons. It works on any phone.' },
      { icon: FileText, title: 'Quotation maker', body: 'Type the materials, labor and services. Totals, discount and VAT are computed for you. Send as many as you need, as a link or a clean PDF.' },
      { icon: Check, title: 'Know when to follow up', body: 'You are told when the client opens your quotation, and they can accept it with one tap.' },
      { icon: Search, title: 'Directory listing', body: 'Clients filter by profession, specialization, province and city — and send you a request without signing up.' },
      { icon: Inbox, title: 'Requests in one place', body: 'Every quotation request reaches your email and your inbox, where you can reply to the client.' },
      { icon: Star, title: 'Reviews', body: 'Clients can rate your work. Your stars show on your page and beside your name in the directory.' },
      { icon: BadgeCheck, title: 'Verified licence badge', body: 'Enter your PCAB or PRC licence number. Once we have checked it, your page and listing show a “Verified licence” badge.' },
      { icon: QrCode, title: 'QR code', body: 'Download it for your calling card, tarpaulin, vehicle and site fence. One scan opens your page.' },
    ],
    quoteTitle: 'A quotation your client can read in one minute',
    quoteBody: 'This is what a client sees when you send a quotation link. Premium adds your logo and removes the Tibay PH line.',
    sample: 'Sample — not a real business',
    premiumTitle: 'What Premium adds',
    premium: [
      { icon: Search, title: 'Listed first', body: 'Premium pages appear ahead of free pages in the directory, with a Featured badge. On the home page a Premium card shows three work photos instead of one.' },
      { icon: Images, title: 'Show all your work', body: 'Unlimited projects with more photos each, a cover photo, and unlimited progress updates per project.' },
      { icon: FileText, title: 'Quotations with your brand', body: 'Your logo on every quotation, no Tibay PH line, and your full quotation history to reopen and reuse.' },
      { icon: BarChart3, title: 'Statistics', body: 'Charts of page visits, time on page, contact taps and requests by day, week, month and year.' },
    ],
    honestTitle: 'What Tibay PH does not do',
    honest: 'We do not promise a number of clients, we do not take a commission on your projects, and we never stand between you and your client. Tibay PH gives you the tools to be found and to look professional; the work that wins the client is yours.',
    pricingTitle: 'Simple, honest pricing',
    finalTitle: 'Put your work where clients can see it.',
  },
  fil: {
    eyebrow: 'Para sa mga contractor, arkitekto, engineer at skilled worker',
    title: 'Maging kasing-propesyonal online ng mga gawa mo.',
    subtitle: 'Karamihan ng kliyente, tinitingnan ka muna online bago tumawag. Sa Tibay PH, may page ka na nagpapakita ng mga natapos mong project, gawaan ng quotation na kusa nang nagkukuwenta, at listing kung saan naghahanap ang kliyente ayon sa trabaho at lugar.',
    cta: 'Gumawa ng libreng page',
    ctaNote: 'May libreng plan habambuhay · Walang credit card · Mga 2 minuto lang',
    freeTitle: 'Ang makukuha mo nang libre',
    free: [
      { icon: Images, title: 'Sarili mong page', body: 'Link na puwede mong ipadala sa kahit sinong kliyente: mga project, serbisyo, lugar na sineserbisyuhan at contact mo. Maganda sa kahit anong cellphone.' },
      { icon: FileText, title: 'Gawaan ng quotation', body: 'Ilagay ang materyales, labor at serbisyo. Kusa nang kinukuwenta ang total, discount at VAT. Gumawa ng kahit ilan, at i-send bilang link o malinis na PDF.' },
      { icon: Check, title: 'Alam mo kung kailan mag-follow up', body: 'Sasabihan ka kapag binuksan ng kliyente ang quotation mo, at puwede nila itong tanggapin sa isang pindot.' },
      { icon: Search, title: 'Listing sa direktoryo', body: 'Naghahanap ang kliyente ayon sa propesyon, espesyalisasyon, probinsya at lungsod — at puwede silang mag-request kahit walang account.' },
      { icon: Inbox, title: 'Lahat ng request, isang lugar', body: 'Bawat request ng quotation ay dumarating sa email mo at sa inbox mo, kung saan puwede mong sagutin ang kliyente.' },
      { icon: Star, title: 'Mga review', body: 'Puwedeng mag-rate ang kliyente. Lalabas ang stars mo sa page mo at sa tabi ng pangalan mo sa direktoryo.' },
      { icon: BadgeCheck, title: 'Verified licence badge', body: 'Ilagay ang PCAB o PRC licence number mo. Kapag na-check na namin, may “Verified licence” badge na ang page at listing mo.' },
      { icon: QrCode, title: 'QR code', body: 'I-download para sa calling card, tarpaulin, sasakyan at bakod ng site. Isang scan, bukas na ang page mo.' },
    ],
    quoteTitle: 'Quotation na mababasa ng kliyente sa loob ng isang minuto',
    quoteBody: 'Ganito ang makikita ng kliyente kapag nagpadala ka ng link ng quotation. Sa Premium, may logo mo at wala na ang linya ng Tibay PH.',
    sample: 'Sample lang — hindi totoong negosyo',
    premiumTitle: 'Ang dagdag ng Premium',
    premium: [
      { icon: Search, title: 'Ikaw ang nauuna', body: 'Nauuna ang mga Premium page sa mga libreng page sa direktoryo, may Featured badge at tatlong litrato ng gawa sa listing sa halip na isa.' },
      { icon: Images, title: 'Ipakita ang lahat ng gawa mo', body: 'Walang limit na project na mas maraming litrato bawat isa, may cover photo, at walang limit na progress update.' },
      { icon: FileText, title: 'Quotation na may brand mo', body: 'May logo mo sa bawat quotation, wala na ang linya ng Tibay PH, at mabubuksan at magagamit ulit ang lahat ng dati mong quotation.' },
      { icon: BarChart3, title: 'Statistics', body: 'Chart ng bumisita sa page, tagal ng pagtingin, pindot sa contact at mga request kada araw, linggo, buwan at taon.' },
    ],
    honestTitle: 'Ang hindi ginagawa ng Tibay PH',
    honest: 'Hindi kami nangangako ng bilang ng kliyente, hindi kami kumukuha ng komisyon sa project mo, at hindi kami pumapagitna sa iyo at sa kliyente mo. Binibigyan ka ng Tibay PH ng paraan para mahanap at magmukhang propesyonal; ang gawa mo pa rin ang makakakuha ng kliyente.',
    pricingTitle: 'Simple at tapat na presyo',
    finalTitle: 'Ilagay ang gawa mo kung saan ito makikita ng kliyente.',
  },
};

type Item = { icon: typeof Images; title: string; body: string };

function Cards({ items, columns }: { items: Item[]; columns: string }) {
  return (
    <ul className={`grid gap-4 ${columns}`}>
      {items.map(({ icon: Icon, title, body }) => (
        <li key={title} className="grid content-start gap-2 rounded-xl border bg-background p-5 shadow-card">
          <span className="flex size-10 items-center justify-center rounded-md bg-brand text-brand-foreground">
            <Icon className="size-5" aria-hidden />
          </span>
          <h3 className="font-sans text-base font-semibold tracking-normal">{title}</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
        </li>
      ))}
    </ul>
  );
}

export default async function ForBuildersPage() {
  const [config, session, t, locale] = await Promise.all([getPlanConfig(), getSession(), getT(), getLocale()]);
  const c = copy[locale];
  const joinHref = session ? '/onboarding' : '/register';
  return (
    <>
      <section className="relative overflow-hidden bg-primary text-primary-foreground">
        <div className="bg-blueprint-dark pointer-events-none absolute inset-0" aria-hidden />
        <div className="container-page relative grid gap-6 py-14 sm:py-20">
          <p className="eyebrow text-white/80">{c.eyebrow}</p>
          <h1 className="max-w-3xl text-4xl font-bold uppercase leading-[1.02] sm:text-6xl">{c.title}</h1>
          <p className="max-w-2xl text-lg leading-relaxed text-white/75">{c.subtitle}</p>
          <div className="grid gap-2">
            <Button asChild size="lg" variant="accent" className="group w-fit">
              <Link href={joinHref}>
                {c.cta} <ArrowRight className="transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </Button>
            <p className="text-sm text-white/70">{c.ctaNote}</p>
          </div>
        </div>
      </section>

      <section className="container-page grid gap-6 py-14" aria-labelledby="free-heading">
        <h2 id="free-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
          {c.freeTitle}
        </h2>
        <Cards items={c.free} columns="sm:grid-cols-2 lg:grid-cols-4" />
      </section>

      <section className="border-y bg-subtle" aria-labelledby="quote-heading">
        <div className="container-page grid gap-6 py-14 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div className="grid gap-3 lg:sticky lg:top-28">
            <h2 id="quote-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
              {c.quoteTitle}
            </h2>
            <p className="text-muted-foreground">{c.quoteBody}</p>
            <Button asChild variant="outline" className="w-fit bg-background">
              <Link href={joinHref}>{c.cta}</Link>
            </Button>
          </div>
          <div className="grid gap-2">
            <Badge variant="warning" className="w-fit">
              {c.sample}
            </Badge>
            <QuotationDocumentView document={sampleQuotation} branding={sampleBranding} />
          </div>
        </div>
      </section>

      <section className="container-page grid gap-6 py-14" aria-labelledby="premium-heading">
        <h2 id="premium-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
          {c.premiumTitle}
        </h2>
        <Cards items={c.premium} columns="sm:grid-cols-2 lg:grid-cols-4" />
        <div className="rounded-xl border border-dashed bg-subtle p-5">
          <h3 className="font-sans text-base font-semibold tracking-normal">{c.honestTitle}</h3>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">{c.honest}</p>
        </div>
      </section>

      <section className="container-page grid gap-6 pb-14" aria-labelledby="pricing-heading">
        <h2 id="pricing-heading" className="text-3xl font-semibold uppercase sm:text-4xl">
          {c.pricingTitle}
        </h2>
        <PricingTable config={config} freeHref={joinHref} premiumHref="/pricing" labels={t.pricing} compact />
      </section>

      <section className="container-page pb-4">
        <div className="relative grid gap-5 overflow-hidden rounded-2xl bg-primary px-6 pb-12 pt-14 text-primary-foreground sm:px-12">
          <div className="bg-blueprint-dark pointer-events-none absolute inset-0" aria-hidden />
          <div className="hazard-stripe absolute inset-x-0 top-0 h-2" aria-hidden />
          <h2 className="relative max-w-xl text-3xl font-semibold uppercase sm:text-4xl">{c.finalTitle}</h2>
          <Button asChild size="lg" variant="accent" className="relative w-fit">
            <Link href={joinHref}>
              {c.cta} <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
