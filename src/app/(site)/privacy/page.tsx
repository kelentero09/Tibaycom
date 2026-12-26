import type { Metadata } from 'next';
import Link from 'next/link';
import { AdsConsentControl } from '@/components/meta-pixel';
import { Prose } from '@/components/prose';
import { metaPixelId } from '@/server/db';

export const metadata: Metadata = { title: 'Privacy Policy', alternates: { canonical: '/privacy' } };

// NOTE: Template prepared with the Data Privacy Act of 2012 (RA 10173) in mind. Have it reviewed by counsel and
// fill in the operator's legal name, address and Data Protection Officer before launch.
export default function PrivacyPage() {
  const pixel = !!metaPixelId();
  return (
    <Prose title="Privacy Policy" updated={pixel ? 'December 2026' : 'November 2026'}>
      <p>
        This policy explains how Tibay PH (“we”, “us”) collects, uses and protects personal data in accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), its Implementing Rules and
        Regulations, and issuances of the National Privacy Commission (NPC).
      </p>
      <h2>Information we collect</h2>
      <ul>
        <li><strong>Account data:</strong> name, email address and a securely hashed password. If you sign in with Google or Facebook, we receive your name, email address and profile picture from that provider instead of a password.</li>
        <li><strong>Profile data you choose to publish:</strong> business name, profession, location, description, services, contact number, social links, photos and projects.</li>
        <li><strong>Licence number (optional):</strong> if you enter a PCAB or PRC licence number, we check it against the public register. It is shown on your page only after it has been verified.</li>
        <li><strong>Quotation data:</strong> the client names, contact details and line items you enter when creating quotations. You are responsible for having a lawful basis to record your clients’ details.</li>
        <li><strong>Payment data:</strong> subscription payments are processed by PayPal. We receive the payment status, amount and reference numbers. We never receive or store card numbers or PayPal credentials.</li>
        <li><strong>Technical data:</strong> IP address and browser information, used for security, rate limiting and fraud prevention.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To provide your account, public profile, directory listing and quotations (performance of our contract with you).</li>
        <li>To process subscriptions and send service emails such as verification, password reset and renewal reminders.</li>
        <li>To send professionals a welcome email, one reminder to finish their page and a monthly summary of how their page did. You can switch the reminder and summary off at any time in Edit profile.</li>
        <li>To tell a professional when a client opens or accepts a quotation they shared. When a client accepts, the name they type is recorded with the quotation.</li>
        <li>To keep the platform secure, prevent abuse and comply with legal obligations.</li>
      </ul>
      <p>We do not sell personal data.{pixel ? ' Advertising measurement is described under “Cookies and advertising” below and happens only with your consent.' : ' We do not use it for third-party advertising.'}</p>
      <h2>Messages sent to professionals</h2>
      <p>When a visitor sends a quotation request through a profile, the name, contact details and message are delivered to that professional only — by email and in their private requests inbox on Tibay PH. Requests are deleted automatically after 180 days, and the professional can delete them sooner.</p>
      <h2>Shared quotation links</h2>
      <p>A professional may share a quotation through a private link. Anyone who has the link can view that quotation until the professional turns the link off or deletes the quotation. These pages are not indexed by search engines.</p>
      <h2>Page statistics</h2>
      <p>We count how often a professional’s page and shared quotations are opened, how long a page stays on screen, and how often its contact buttons are tapped, so that the professional can see how their page is doing. Only daily totals are kept: we do not record who visited or build a profile of any visitor. These totals are deleted after about two years.</p>
      <h2>Service providers</h2>
      <p>We share data only with processors that help us run Tibay PH: Cloudflare (hosting, database, storage and bot protection), PayPal (payments), Resend (email delivery) and, if you choose social sign-in, Google or Meta (authentication). Some of these process data outside the Philippines under appropriate safeguards.</p>
      <h2>Retention</h2>
      <p>We keep account and profile data while your account is active. When you delete your account, your profile, projects, photos and quotations are removed. Payment and audit records are retained as required by tax and accounting laws.</p>
      <h2>Your rights</h2>
      <p>Under the Data Privacy Act you have the right to be informed, to access, to object, to rectify, to erase or block, to data portability, to damages, and to file a complaint with the NPC. You can edit most data from your profile, delete your account from Account settings, or contact us to exercise any right.</p>
      <h2>Security</h2>
      <p>We use encryption in transit, hashed passwords, access controls, two-factor authentication for administrators and audit logging. No system is perfectly secure; we will notify affected users and the NPC of a qualifying breach within the periods required by law.</p>
      <h2 id="cookies" className="scroll-mt-24">Cookies and advertising</h2>
      <p>Tibay PH uses essential cookies that keep you signed in, remember your language and protect forms from abuse. One more remembers, for up to 30 days, which link brought you to the site (for example a builder’s invite link), so that a sign-up can be credited to the right member. It holds a channel name and a username, nothing about you. These are always on.</p>
      {pixel && (
        <>
          <p>
            With your consent only, we also use the Meta Pixel, a tool from Meta Platforms that helps us measure and improve our Facebook and Instagram advertising. If you accept, Meta sets a cookie in your browser and
            receives the address of the public Tibay PH pages you visit, your IP address and browser details, and whether you created an account or sent a request to a professional. We do not send Meta your name, email
            address, messages or quotations, and nothing is sent from signed-in screens such as your inbox, quotations and account settings. Meta may combine this information with your Facebook or Instagram account
            under its own privacy policy.
          </p>
          <p>The Meta Pixel stays off unless you accept it, and you can change your choice here at any time.</p>
          <AdsConsentControl />
        </>
      )}
      {!pixel && <p>We do not use advertising or cross-site tracking cookies.</p>}
      <h2>Contact</h2>
      <p>
        For privacy questions or requests, reach our Data Protection Officer through the <Link href="/contact">contact page</Link>.
      </p>
    </Prose>
  );
}
