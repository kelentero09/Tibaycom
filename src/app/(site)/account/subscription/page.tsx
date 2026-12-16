import type { Metadata } from 'next';
import { desc, eq } from 'drizzle-orm';
import { PremiumValue } from '@/components/account/premium-value';
import { SubscriptionPanel } from '@/components/account/subscription-panel';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, Badge, PageHeader, type BadgeVariant } from '@/components/ui/misc';
import { formatPHP } from '@/lib/money';
import { requireUser } from '@/server/auth';
import { getDb, schema } from '@/server/db';
import { getEntitlements, getPlanConfig } from '@/server/entitlements';
import { PAYPAL_GRACE_MS, getPaypalConfig } from '@/server/paypal';
import { getProfileByUserId } from '@/server/profiles';
import { getDirectoryPosition, getProfileStats, STATS_WINDOW_DAYS } from '@/server/stats';

export const metadata: Metadata = { title: 'Subscription', robots: { index: false } };

const formatDate = (date: Date) => date.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });
const daysUntil = (date: Date) => Math.ceil((date.getTime() - Date.now()) / 86_400_000);
const statusBadge: Record<string, BadgeVariant> = { paid: 'success', pending: 'warning', failed: 'destructive', expired: 'outline', refunded: 'neutral' };

type Props = { searchParams: Promise<{ reason?: string }> };

export default async function SubscriptionPage({ searchParams }: Props) {
  const user = await requireUser('/account/subscription');
  const params = await searchParams;
  const [entitlements, config, history, profile] = await Promise.all([
    getEntitlements(user.id),
    getPlanConfig(),
    getDb().select().from(schema.payments).where(eq(schema.payments.userId, user.id)).orderBy(desc(schema.payments.createdAt)).limit(12),
    getProfileByUserId(user.id),
  ]);
  const { plan, subscription, limits } = entitlements;
  const isPremium = plan === 'premium';
  const daysLeft = subscription && isPremium ? daysUntil(subscription.currentPeriodEnd) : 0;
  const autoRenews = isPremium && !!subscription?.providerSubscriptionId;
  // Only professionals are listed in the directory, so only they are shown what Premium does for a listing.
  const listed = profile && profile.intent !== 'seeking_contractor' ? profile : null;
  const [stats, position] = listed ? await Promise.all([getProfileStats(listed.id), getDirectoryPosition(listed, isPremium)]) : [null, null];
  const paypalConfig = getPaypalConfig();
  // Only public values cross to the browser: the client id and plan ids are visible in any PayPal button.
  const paypal = paypalConfig ? { clientId: paypalConfig.clientId, plans: paypalConfig.plans } : null;

  return (
    <div className="container-page grid max-w-3xl gap-6 py-8">
      <PageHeader title="Subscription" description="Manage your Tibay PH plan and payments." />
      {params.reason === 'history' && <Alert variant="warning">Quotation history is a Premium feature. Upgrade to open quotations from previous months.</Alert>}

      {/* The case for Premium comes before the payment choices; a member who already pays sees it after their plan. */}
      {listed && !isPremium && <PremiumValue isPremium={false} config={config} days={STATS_WINDOW_DAYS} stats={stats} position={position} />}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Current plan <Badge variant={isPremium ? 'accent' : 'outline'}>{isPremium ? 'Premium' : 'Free'}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          {isPremium && subscription && autoRenews ? (
            <p className="text-sm text-muted-foreground">
              Premium renews automatically through PayPal. Your next payment of <span className="font-medium text-foreground">{formatPHP(subscription.priceAmount)}</span> is on{' '}
              <span className="font-medium text-foreground">{formatDate(new Date(subscription.currentPeriodEnd.getTime() - PAYPAL_GRACE_MS))}</span>.
            </p>
          ) : isPremium && subscription ? (
            <p className="text-sm text-muted-foreground">
              Premium is active until <span className="font-medium text-foreground">{formatDate(subscription.currentPeriodEnd)}</span> ({daysLeft} day{daysLeft === 1 ? '' : 's'} left). It does not renew automatically — you are only charged again if you choose to pay.
            </p>
          ) : subscription ? (
            <p className="text-sm text-muted-foreground">
              Your Premium {subscription.status === 'revoked' ? 'was ended early and no further payments will be taken' :`ended on ${formatDate(subscription.currentPeriodEnd)}`}. Your content is safe — pay for a new period to show everything again.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              You are on the Free plan: {limits.projects === null ? 'unlimited' : limits.projects} projects, {limits.photosPerProject} photos per project and {limits.quotationsPerMonth === null ? 'unlimited' : limits.quotationsPerMonth} quotations per month, {limits.updatesPerProject === null ? 'unlimited' : limits.updatesPerProject} timeline updates per project and {limits.postsPerDay === null ? 'unlimited' : limits.postsPerDay} community posts per day. Premium lists your page first in the directory with a Featured badge, features your new posts in the community and removes these limits.
            </p>
          )}
          <SubscriptionPanel pricing={config.pricing} isPremium={isPremium} autoRenews={autoRenews} cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd ?? false} userId={user.id} paypal={paypal} />
        </CardContent>
      </Card>

      {listed && isPremium && <PremiumValue isPremium config={config} days={STATS_WINDOW_DAYS} stats={stats} position={position} />}

      <Card>
        <CardHeader>
          <CardTitle>Payment history</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {history.map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">Premium — {payment.interval === 'annual' ? '1 year' : '1 month'}</p>
                    <p className="text-muted-foreground">{formatDate(payment.paidAt ?? payment.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant={statusBadge[payment.status]}>{payment.status}</Badge>
                    <span className="tabular-nums">{formatPHP(payment.amount)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
