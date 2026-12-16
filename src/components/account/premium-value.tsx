import { Check } from 'lucide-react';
import { formatPHP } from '@/lib/money';
import { formatQuota, type PlanConfig } from '@/lib/plans';
import type { DirectoryPosition, ProfileStats } from '@/server/stats';
import { DirectoryPositionNote } from '../directory-position';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

type Props = { isPremium: boolean; config: PlanConfig; days: number; stats: ProfileStats | null; position: DirectoryPosition | null };

const pesos = (centavos: number) => formatPHP(Math.round(centavos / 100) * 100).replace('.00', '');

/**
 * The case for Premium in the member's own numbers: where their page is listed today, what it brought them, and what
 * the plan adds. For a Premium member the same card shows what they are getting for their money.
 */
export function PremiumValue({ isPremium, config, days, stats, position }: Props) {
  const premium = config.limits.premium;
  const benefits = [
    'Listed first in the directory, ahead of every free page',
    'A “Featured” badge on your listing, so clients notice you',
    'Your new posts featured at the top of the community',
    'Statistics charts for your page: visits, time on page and requests by day, week, month and year',
    `${formatQuota(premium.projects)} projects with ${premium.photosPerProject} photos each, to show the full range of your work`,
    `${premium.quotationsPerMonth === null ? 'Unlimited' : premium.quotationsPerMonth} quotations with your own logo`,
    'A custom cover photo and no “Made with Tibay PH” on your page',
  ];
  const numbers = stats
    ? [
        { label: 'Page visits', value: stats.views.current },
        { label: 'Contact taps', value: stats.contacts.current },
        { label: 'Requests', value: stats.requests.current },
      ]
    : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{isPremium ? 'What Premium is doing for you' : 'Get seen first by clients'}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        {position && <DirectoryPositionNote position={position} isPremium={isPremium} />}
        {numbers.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">Your page in the last {days} days</p>
            <dl className="grid grid-cols-3 gap-3">
              {numbers.map(({ label, value }) => (
                <div key={label} className="grid gap-0.5 rounded-xl border p-3">
                  <dd className="text-2xl font-semibold tabular-nums tracking-tight">{value.toLocaleString('en-PH')}</dd>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
        )}
        <ul className="grid gap-2.5 text-sm">
          {benefits.map((benefit) => (
            <li key={benefit} className="flex items-start gap-2.5">
              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {benefit}
            </li>
          ))}
        </ul>
        {!isPremium && (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{pesos(config.pricing.monthly)} a month is about {pesos(config.pricing.monthly / 30)} a day.</span> On the yearly plan it is about {pesos(config.pricing.annual / 365)} a day.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
