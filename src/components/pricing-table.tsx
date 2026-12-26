import Link from 'next/link';
import { Check, Minus } from 'lucide-react';
import type { Dictionary } from '@/lib/i18n';
import { formatPHP } from '@/lib/money';
import { formatQuota, type PlanConfig, type PlanLimits } from '@/lib/plans';
import { Button } from './ui/button';
import { Badge } from './ui/misc';

/** `premium` is true for the Premium column: placement in the directory and feed comes with the plan itself, not from a configurable limit. */
const rows: { label: string; value: (limits: PlanLimits, premium: boolean) => string | boolean }[] = [
  { label: 'Public profile page', value: () => true },
  { label: 'Directory listing', value: () => true },
  { label: 'Profile QR code', value: () => true },
  { label: 'Requests inbox', value: () => true },
  { label: 'Shareable quotation links', value: () => true },
  { label: '“Opened by client” notice and Accept button on quotations', value: () => true },
  { label: '“Verified licence” badge (PCAB or PRC, after we check it)', value: () => true },
  { label: 'Work photos on your home page card', value: (_, premium) => (premium ? '3' : '1') },
  { label: 'Statistics charts by day, week, month and year', value: (_, premium) => premium },
  { label: 'Listed first in the directory', value: (_, premium) => premium },
  { label: '“Featured” badge on your listing', value: (_, premium) => premium },
  { label: 'Portfolio projects', value: (l) => formatQuota(l.projects) },
  { label: 'Photos per project', value: (l) => String(l.photosPerProject) },
  { label: 'Project timeline updates', value: (l) => (l.updatesPerProject === null ? 'Unlimited' : `${l.updatesPerProject} per project`) },
  { label: 'Quotations (link or PDF)', value: (l) => (l.quotationsPerMonth === null ? 'Unlimited' : `${l.quotationsPerMonth} / month`) },
  { label: 'Your logo & branding on quotations', value: (l) => l.customQuotationBranding },
  { label: 'Quotation history', value: (l) => l.quotationHistory },
  { label: 'Custom cover photo', value: (l) => l.customCoverPhoto },
  { label: 'Remove “Made with Tibay PH”', value: (l) => l.removePlatformBranding },
];

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Check className="mx-auto size-5 text-success" aria-label="Included" />;
  if (value === false) return <Minus className="mx-auto size-5 text-muted-foreground" aria-label="Not included" />;
  return <span className="font-medium">{value}</span>;
}

type Props = { config: PlanConfig; freeHref: string; premiumHref: string; labels: Dictionary['pricing']; compact?: boolean };

/** Rendered from the live plan configuration — prices and limits are never hardcoded in the UI. */
export function PricingTable({ config, freeHref, premiumHref, labels, compact }: Props) {
  const { monthly, annual } = config.pricing;
  const savings = monthly * 12 - annual;
  // On its own page the plan names sit directly under the page title; on the home page they are inside a titled section.
  const Heading = compact ? 'h3' : 'h2';
  const highlights = (limits: PlanLimits, premium = false) => [
    ...(premium ? ['Listed first in the directory, with a Featured badge'] : ['A public page clients can find, with your own link and QR code']),
    `${formatQuota(limits.projects)} projects ·${limits.photosPerProject} photos each`,
    limits.quotationsPerMonth === null ? `${formatQuota(null)} quotations` : `${limits.quotationsPerMonth} quotations / month`,
    limits.updatesPerProject === null ? 'Unlimited timeline updates' : `${limits.updatesPerProject} timeline updates per project`,
  ];
  return (
    <div className="grid gap-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-4 rounded-2xl border bg-background p-6 shadow-card">
          <div>
            <Heading className="font-sans text-lg font-semibold tracking-normal">{labels.free}</Heading>
            <p className="text-sm text-muted-foreground">{labels.freeBody}</p>
          </div>
          <p className="text-4xl font-semibold tracking-tight">
            ₱0 <span className="text-sm font-normal tracking-normal text-muted-foreground">{labels.forever}</span>
          </p>
          <ul className="grid gap-1.5 text-sm text-muted-foreground">
            {highlights(config.limits.free).map((line) => (
              <li key={line} className="flex items-center gap-2">
                <Check className="size-4 text-success" aria-hidden /> {line}
              </li>
            ))}
          </ul>
          <Button asChild variant="outline">
            <Link href={freeHref}>{labels.startFree}</Link>
          </Button>
        </div>
        <div className="border-primary bg-background shadow-lift relative grid content-start gap-4 rounded-2xl border-2 p-6">
          <Badge variant="accent" className="border-accent/20 shadow-card absolute -top-3 left-6 border">
            {labels.recommended}
          </Badge>
          <div className="flex items-start justify-between gap-2">
            <div>
              <Heading className="font-sans text-lg font-semibold tracking-normal">{labels.premium}</Heading>
              <p className="text-sm text-muted-foreground">{labels.premiumBody}</p>
            </div>
            {savings > 0 && <Badge variant="success">−{formatPHP(savings).replace('.00', '')} / yr</Badge>}
          </div>
          <p className="text-4xl font-semibold tracking-tight">
            {formatPHP(monthly).replace('.00', '')} <span className="text-sm font-normal tracking-normal text-muted-foreground">{labels.perMonth}</span>
          </p>
          <ul className="grid gap-1.5 text-sm text-muted-foreground">
            {highlights(config.limits.premium, true).map((line) => (
              <li key={line} className="flex items-center gap-2">
                <Check className="size-4 text-success" aria-hidden /> {line}
              </li>
            ))}
          </ul>
          <p className="-mt-1 text-xs text-muted-foreground">
            {formatPHP(annual).replace('.00', '')} / year. {labels.payNote}
          </p>
          <Button asChild variant="accent">
            <Link href={premiumHref}>{labels.getPremium}</Link>
          </Button>
        </div>
      </div>
      {!compact && (
        <div className="overflow-x-auto rounded-xl border shadow-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Plan comparison</caption>
            <thead>
              <tr className="border-b bg-subtle text-left">
                <th scope="col" className="p-3 font-medium sm:p-4">
                  Feature
                </th>
                <th scope="col" className="w-20 p-3 text-center font-medium sm:w-28 sm:p-4">
                  {labels.free}
                </th>
                <th scope="col" className="w-20 p-3 text-center font-medium sm:w-28 sm:p-4">
                  {labels.premium}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b last:border-0 hover:bg-subtle/60">
                  <th scope="row" className="p-3 text-left font-normal sm:p-4">
                    {row.label}
                  </th>
                  <td className="p-3 text-center sm:p-4">
                    <Cell value={row.value(config.limits.free, false)} />
                  </td>
                  <td className="p-3 text-center sm:p-4">
                    <Cell value={row.value(config.limits.premium, true)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
