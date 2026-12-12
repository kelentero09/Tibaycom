import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/auth-forms';
import { safeNext } from '@/lib/safe-next';
import { getSession, socialProviders } from '@/server/auth';
import { getT } from '@/server/locale';
import { getEnv } from '@/server/db';
import { AuthCard } from '../auth-card';

export const metadata: Metadata = {
  title: 'Create your free profile',
  description: 'Join Tibay PH for free: publish your construction portfolio and send professional quotations.',
  alternates: { canonical: '/register' },
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSession()) redirect(safeNext(next));
  const t = await getT();
  return (
    <AuthCard title={t.auth.registerTitle} description={t.auth.registerSubtitle}>
      <RegisterForm siteKey={getEnv().TURNSTILE_SITE_KEY} labels={t.auth} social={socialProviders()} next={next} />
    </AuthCard>
  );
}
