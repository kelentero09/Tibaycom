'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { authClient, captchaHeaders } from '@/lib/auth-client';
import type { Dictionary } from '@/lib/i18n';
import { isSafeNext, safeNext, withNext } from '@/lib/safe-next';
import { SocialButtons } from './social-buttons';
import { trackPixel } from './meta-pixel';
import { CAPTCHA_PENDING_MESSAGE, Turnstile, type TurnstileHandle } from './turnstile';
import { Button } from './ui/button';
import { Field, Input } from './ui/form';
import { Alert } from './ui/misc';
import { FormError } from './ui/form-error';

function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const widget = useRef<TurnstileHandle>(null);
  const reset = () => widget.current?.reset();
  return [token, setToken, widget, reset] as const;
}

/**
 * "Check your email" with a way forward: send the link again, or go back and correct the address.
 * `resendTo` is the page the confirmation link opens; leave it out where there is nothing to resend (password reset).
 */
function CheckEmail({ email, children, resendTo, onBack }: { email: string; children: React.ReactNode; resendTo?: string; onBack?: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'limited' | 'failed'>('idle');
  async function resend() {
    setState('sending');
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: resendTo });
    setState(!error ? 'sent' : error.status === 429 ? 'limited' : 'failed');
  }
  return (
    <div className="grid justify-items-center gap-3 py-4 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
        <MailCheck className="size-6" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold">Check your email</h2>
      <p className="text-sm text-muted-foreground">
        {children} <span className="font-medium break-all text-foreground">{email}</span>
      </p>
      <p className="text-sm text-muted-foreground">It can take a minute to arrive. If you do not see it, look in your spam or promotions folder.</p>
      <div role="status" className="text-sm">
        {state === 'sent' && <span className="text-success">A new link is on its way.</span>}
        {state === 'limited' && <span className="text-warning">You have asked for several links already. Please wait an hour before trying again.</span>}
        {state === 'failed' && <span className="text-destructive">We could not send the email. Please try again.</span>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {resendTo && (
          <Button variant="outline" loading={state === 'sending'} disabled={state === 'limited'} onClick={() => void resend()}>
            Send the link again
          </Button>
        )}
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            Use a different email
          </Button>
        )}
      </div>
    </div>
  );
}

type AuthLabels = Dictionary['auth'];
type Social = { google: boolean; facebook: boolean };

export function LoginForm({ siteKey, next, labels, social, socialError }: { siteKey: string; next?: string; labels: AuthLabels; social: Social; socialError?: boolean }) {
  const [captchaToken, setCaptchaToken, captchaWidget, resetCaptcha] = useCaptcha();
  const [step, setStep] = useState<'credentials' | 'totp' | 'verify-email'>('credentials');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [useBackup, setUseBackup] = useState(false);
  const done = () => window.location.assign(safeNext(next));

  async function submitCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!captchaToken) return setError(CAPTCHA_PENDING_MESSAGE);
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({
      email: String(form.get('email')),
      password: String(form.get('password')),
      // Also where the confirmation link leads if the address still needs confirming.
      callbackURL: safeNext(next),
      fetchOptions: { headers: captchaHeaders(captchaToken) },
    });
    setLoading(false);
    resetCaptcha();
    if (error) {
      // 403 has three different causes; only one of them means "we emailed you a link".
      if (error.code === 'EMAIL_NOT_VERIFIED') return setStep('verify-email');
      if (error.code === 'BANNED_USER') return setError('This account has been suspended. If you think this is a mistake, please contact us.');
      if (error.status === 403) return setError('The security check did not pass. Please wait for it to finish and try again.');
      if (error.status === 429) return setError('Too many attempts. Please wait a few minutes and try again.');
      return setError('Incorrect email or password.');
    }
    if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) return setStep('totp');
    done();
  }

  async function submitCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code')).trim();
    setLoading(true);
    setError(null);
    const { error } = useBackup ? await authClient.twoFactor.verifyBackupCode({ code }) : await authClient.twoFactor.verifyTotp({ code });
    setLoading(false);
    if (error) return setError(error.status === 429 ? 'Too many attempts. Please wait and try again.' : 'That code is not valid. Try again.');
    done();
  }

  if (step === 'verify-email')
    return (
      <CheckEmail email={email} resendTo={safeNext(next)} onBack={() => setStep('credentials')}>
        Confirm your email to log in. We sent a new link to
      </CheckEmail>
    );

  if (step === 'totp')
    return (
      <form onSubmit={submitCode} className="grid gap-4" noValidate>
        <FormError message={error} />
        <Field label={useBackup ? 'Backup code' : 'Authentication code'} htmlFor="code" hint={useBackup ? 'Enter one of your saved backup codes.' : 'Enter the 6-digit code from your authenticator app.'}>
          <Input id="code" name="code" required autoFocus autoComplete="one-time-code" inputMode={useBackup ? 'text' : 'numeric'} aria-describedby="code-help" />
        </Field>
        <Button type="submit" loading={loading}>
          Verify
        </Button>
        <Button variant="link" size="sm" onClick={() => setUseBackup((v) => !v)}>
          {useBackup ? 'Use authenticator app instead' : 'Use a backup code instead'}
        </Button>
      </form>
    );

  return (
    <form onSubmit={submitCredentials} className="grid gap-4" noValidate>
      <SocialButtons providers={social} labels={labels} next={isSafeNext(next) ? next : undefined} />
      {socialError && !error && <Alert variant="destructive">We could not sign you in with that account. Please try again or use your email.</Alert>}
      <FormError message={error} />
      <Field label={labels.email} htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label={labels.password} htmlFor="password">
        <Input id="password" name="password" type="password" required autoComplete="current-password" />
      </Field>
      <Turnstile siteKey={siteKey} onToken={setCaptchaToken} ref={captchaWidget} />
      <Button type="submit" loading={loading}>
        {labels.login}
      </Button>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-muted-foreground underline-offset-4 hover:underline">
          {labels.forgot}
        </Link>
        <Link href={withNext('/register', next)} className="font-medium text-accent underline-offset-4 hover:underline">
          {labels.createAccount}
        </Link>
      </div>
    </form>
  );
}

export function RegisterForm({ siteKey, labels, social, next }: { siteKey: string; labels: AuthLabels; social: Social; next?: string }) {
  const [captchaToken, setCaptchaToken, captchaWidget, resetCaptcha] = useCaptcha();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    if (name.length < 2) return setError('Please enter your name.');
    if (password.length < 10) return setError('Password must be at least 10 characters.');
    if (!form.get('consent')) return setError('Please agree to the Terms of Service and Privacy Policy.');
    if (!captchaToken) return setError(CAPTCHA_PENDING_MESSAGE);
    setLoading(true);
    setError(null);
    // The confirmation link brings the new member back to what they were doing (a review, pricing, a comment).
    const { error } = await authClient.signUp.email({ name, email, password, callbackURL: safeNext(next), fetchOptions: { headers: captchaHeaders(captchaToken) } });
    setLoading(false);
    resetCaptcha();
    if (error) {
      if (error.status === 429) return setError('Too many attempts. Please try again later.');
      if (error.status === 403) return setError('The security check did not pass. Please wait for it to finish and try again.');
      return setError(error.message || 'We could not create your account. Please check your details.');
    }
    trackPixel('CompleteRegistration');
    setSentTo(email);
  }

  if (sentTo)
    return (
      <CheckEmail email={sentTo} resendTo={safeNext(next)} onBack={() => setSentTo(null)}>
        We sent a confirmation link to
      </CheckEmail>
    );

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <SocialButtons providers={social} labels={labels} next={isSafeNext(next) ? next : undefined} />
      <FormError message={error} />
      <Field label={labels.name} htmlFor="name">
        <Input id="name" name="name" required autoComplete="name" maxLength={80} />
      </Field>
      <Field label={labels.email} htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </Field>
      <Field label={labels.password} htmlFor="password" hint={labels.passwordHint}>
        <Input id="password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" aria-describedby="password-help" />
      </Field>
      <label className="flex items-start gap-2.5 text-sm text-muted-foreground">
        <input type="checkbox" name="consent" className="mt-0.5 size-4 accent-[var(--color-primary)]" />
        <span>
          I agree to the{' '}
          <Link href="/terms" className="underline" target="_blank">
            Terms of Service
          </Link>{' '}
          and consent to the processing of my personal data as described in the{' '}
          <Link href="/privacy" className="underline" target="_blank">
            Privacy Policy
          </Link>
          .
        </span>
      </label>
      <Turnstile siteKey={siteKey} onToken={setCaptchaToken} ref={captchaWidget} />
      <Button type="submit" loading={loading}>
        {labels.register}
      </Button>
      {(social.google || social.facebook) && <p className="text-center text-xs text-muted-foreground">By continuing with Google or Facebook you also agree to the Terms of Service and Privacy Policy.</p>}
      <p className="text-center text-sm text-muted-foreground">
        {labels.haveAccount}{' '}
        <Link href={withNext('/login', next)} className="font-medium text-accent underline-offset-4 hover:underline">
          {labels.login}
        </Link>
      </p>
      <p className="text-center text-sm text-muted-foreground">
        Contractor or skilled worker?{' '}
        <Link href="/for-builders" className="font-medium text-accent underline-offset-4 hover:underline">
          See what you get for free
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm({ siteKey }: { siteKey: string }) {
  const [captchaToken, setCaptchaToken, captchaWidget, resetCaptcha] = useCaptcha();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    if (!captchaToken) return setError(CAPTCHA_PENDING_MESSAGE);
    setLoading(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: '/reset-password', fetchOptions: { headers: captchaHeaders(captchaToken) } });
    setLoading(false);
    resetCaptcha();
    if (error?.status === 429) return setError('Too many requests. Please try again later.');
    // Same response whether or not the account exists (no account enumeration).
    setSentTo(email);
  }

  if (sentTo) return <CheckEmail email={sentTo}>If an account exists, a reset link is on its way to</CheckEmail>;
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <FormError message={error} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </Field>
      <Turnstile siteKey={siteKey} onToken={setCaptchaToken} ref={captchaWidget} />
      <Button type="submit" loading={loading}>
        Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const newPassword = String(new FormData(event.currentTarget).get('password'));
    if (newPassword.length < 10) return setError('Password must be at least 10 characters.');
    setLoading(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token });
    setLoading(false);
    if (error) return setError('This reset link is invalid or has expired. Request a new one.');
    setDone(true);
  }

  if (done)
    return (
      <div className="grid gap-4">
        <Alert variant="success">Your password has been changed.</Alert>
        <Button asChild>
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    );
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <FormError message={error} />
      <Field label="New password" htmlFor="password" hint="At least 10 characters.">
        <Input id="password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" aria-describedby="password-help" />
      </Field>
      <Button type="submit" loading={loading}>
        Change password
      </Button>
    </form>
  );
}
