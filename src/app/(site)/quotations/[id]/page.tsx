import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { QuotationActions } from '@/components/quotations/quotation-actions';
import { QuotationDocumentView } from '@/components/quotations/quotation-document';
import { Alert } from '@/components/ui/misc';
import { UpgradeBanner } from '@/components/upgrade-prompt';
import { getEnv } from '@/server/db';
import { getQuotaUsage } from '@/server/quotations';
import { brandingFor, loadQuotationOr404, requireQuotationUser, toDocument } from '../shared';

export const metadata: Metadata = { title: 'Quotation', robots: { index: false } };

const formatWhen = (date: Date) => date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, profile } = await requireQuotationUser(`/quotations/${id}`);
  // Viewing is allowed for a quotation that is still with a client, even when the plan no longer lets the owner edit it.
  const data = await loadQuotationOr404(user.id, id, { forView: true });
  if (!data) notFound();
  const { row, entitlements, readOnly } = data;
  const branding = brandingFor(profile, entitlements, user.email);
  const document = toDocument(row);
  const limit = entitlements.limits.quotationsPerMonth;
  const remaining = limit === null ? Number.POSITIVE_INFINITY : Math.max(0, limit - (await getQuotaUsage(user.id)));

  return (
    <div className="container-page grid max-w-4xl gap-6 py-8">
      <Link href="/quotations" data-no-print className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> All quotations
      </Link>
      <QuotationActions id={row.id} quotation={document} branding={branding} siteUrl={getEnv().PUBLIC_SITE_URL} shareToken={row.shareToken} readOnly={readOnly} />

      {row.acceptedAt ? (
        <Alert variant="success">
          <span className="font-semibold">Accepted by {row.acceptedName}</span> on {formatWhen(row.acceptedAt)}. Editing this quotation withdraws the acceptance, because the client agreed to these figures.
        </Alert>
      ) : row.shareToken && row.viewCount > 0 && row.lastViewedAt ? (
        <Alert>
          Opened by your client {row.viewCount === 1 ? 'once' : `${row.viewCount} times`} — last on {formatWhen(row.lastViewedAt)}. A good moment to follow up.
        </Alert>
      ) : row.shareToken ? (
        <Alert>The client link is on, but it has not been opened yet. You will get an email the first time it is.</Alert>
      ) : null}

      {/* Prompts appear at the moment they matter: quota nearly used, or branding the client will notice. */}
      {readOnly ? (
        <UpgradeBanner tone="neutral" title="This quotation is from an earlier month." body="You can read it, send it and switch its link off. Premium unlocks your history, so you can edit and reuse it." cta="Unlock history" />
      ) : entitlements.plan === 'free' && remaining === 0 ? (
        <UpgradeBanner title={`That was your last quotation this month (${limit} of ${limit}).`} body="Premium gives you unlimited quotations, so you never have to keep a client waiting." cta="Get unlimited quotations" />
      ) : entitlements.plan === 'free' && remaining === 1 ? (
        <UpgradeBanner tone="neutral" title="1 quotation left this month." body="Premium gives you unlimited quotations." />
      ) : !entitlements.limits.customQuotationBranding ? (
        <UpgradeBanner tone="neutral" title="Want your logo on this quotation?" body="Premium adds your logo and removes the “Made with Tibay PH” footer." />
      ) : null}

      <QuotationDocumentView document={document} branding={branding} />
    </div>
  );
}
