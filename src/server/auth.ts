import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin, captcha, twoFactor } from 'better-auth/plugins';
import { audit } from './audit';
import { eq } from 'drizzle-orm';
import { getDb, getEnv, optionalEnv, schema } from './db';
import { sendEmail } from './email';
import { hashPassword, verifyPassword } from './password';
import { deleteUserImages } from './storage';

/** Which social sign-in buttons to show — derived from which credentials are configured. */
export function socialProviders() {
  const google = optionalEnv('GOOGLE_CLIENT_ID') && optionalEnv('GOOGLE_CLIENT_SECRET');
  const facebook = optionalEnv('FACEBOOK_CLIENT_ID') && optionalEnv('FACEBOOK_CLIENT_SECRET');
  return { google: !!google, facebook: !!facebook };
}

export const getAuth = () => {
  const env = getEnv();
  const production = env.APP_ENV === 'production';
  const social = socialProviders();
  return betterAuth({
    appName: 'Tibay PH',
    baseURL: env.PUBLIC_SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.PUBLIC_SITE_URL],
    database: drizzleAdapter(getDb(), {
      provider: 'sqlite',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        twoFactor: schema.twoFactor,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
      // Signing up with an address that already has an account answers exactly like a new sign-up (so nobody can
      // probe who is a member) — which would leave the real owner waiting for a confirmation link that never comes.
      onExistingUserSignUp: async ({ user }) => {
        await sendEmail({
          to: user.email,
          subject: 'You already have a Tibay PH account',
          heading: 'You already have an account',
          paragraphs: [
            'Someone — probably you — just tried to create a Tibay PH account with this email address, but one already exists.',
            'Log in instead. If you signed up with Google or Facebook, use that button. If you forgot your password, you can reset it from the login page.',
            'If this was not you, you can ignore this email: nothing was changed.',
          ],
          action: { label: 'Log in', url: `${env.PUBLIC_SITE_URL}/login` },
        });
      },
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: 'Reset your Tibay PH password',
          heading: 'Reset your password',
          paragraphs: ['We received a request to reset your password. This link expires in 1 hour. If you did not ask for it, you can ignore this email.'],
          action: { label: 'Choose a new password', url },
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: 'Confirm your email for Tibay PH',
          heading: `Welcome to Tibay PH, ${user.name}`,
          paragraphs: ['Confirm your email address to activate your account and publish your profile.'],
          action: { label: 'Confirm email', url },
        });
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        // Stop PayPal first: once the account is gone nothing links the subscription to anyone, and it would keep
        // charging. If PayPal cannot be reached the deletion is refused, so the member can retry or cancel there.
        // Then remove the user's images from R2; database rows cascade from the user record.
        beforeDelete: async (user) => {
          try {
            const { stopPaypalBilling } = await import('./billing');
            await stopPaypalBilling(user.id, 'Tibay PH account deleted');
          } catch (error) {
            console.error('[auth] PayPal cancellation failed before account deletion', error);
            throw new APIError('BAD_GATEWAY', { message: 'We could not reach PayPal to stop your Premium payments, so your account was not deleted. Please try again in a few minutes, or cancel the subscription in your PayPal account first.' });
          }
          await deleteUserImages(user.id);
          await audit({ actorId: user.id, actorType: 'user', action: 'account.deleted' });
        },
      },
    },
    socialProviders: {
      ...(social.google ? { google: { clientId: optionalEnv('GOOGLE_CLIENT_ID')!, clientSecret: optionalEnv('GOOGLE_CLIENT_SECRET')!, prompt: 'select_account' as const } } : {}),
      ...(social.facebook ? { facebook: { clientId: optionalEnv('FACEBOOK_CLIENT_ID')!, clientSecret: optionalEnv('FACEBOOK_CLIENT_SECRET')! } } : {}),
    },
    account: {
      // A social login with the same email signs into the existing account instead of creating a duplicate. Google always
      // verifies addresses, so it is trusted outright; Facebook is linked only when it reports the email as verified.
      accountLinking: { enabled: true, trustedProviders: ['google'] },
    },
    databaseHooks: {
      account: {
        create: {
          before: async (account) => {
            if (account.providerId === 'credential') return;
            const owner = await getDb().select({ role: schema.user.role }).from(schema.user).where(eq(schema.user.id, account.userId)).get();
            // Administrators must sign in with password + two-factor; a social login would bypass the TOTP step.
            if (owner?.role === 'admin') return false;
          },
        },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    // Brute-force protection, persisted in D1 so it holds across Worker isolates.
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 300, max: 8 },
        '/sign-up/email': { window: 3600, max: 6 },
        '/request-password-reset': { window: 3600, max: 4 },
        '/send-verification-email': { window: 3600, max: 4 },
        '/two-factor/*': { window: 300, max: 8 },
      },
    },
    advanced: {
      useSecureCookies: production,
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    plugins: [
      admin(),
      twoFactor({ issuer: 'Tibay PH' }),
      captcha({
        provider: 'cloudflare-turnstile',
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: ['/sign-up/email', '/sign-in/email', '/request-password-reset'],
      }),
    ],
  });
};

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSession>>>['user'];

/** Memoised per render pass; always validated against the database (so bans and revocations apply at once). */
export const getSession = cache(async () => getAuth().api.getSession({ headers: await headers() }));

export async function requireUser(returnTo?: string) {
  const session = await getSession();
  if (!session) redirect(`/login${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ''}`);
  return session.user;
}

export const isAdmin = (user: { role?: string | null }) => user.role === 'admin';

/** Admin area gate: admin role AND two-factor authentication enabled. */
export async function requireAdmin() {
  const user = await requireUser('/admin');
  if (!isAdmin(user)) redirect('/');
  if (!user.twoFactorEnabled) redirect('/account/security?required=2fa');
  return user;
}
