// Prepares local development for PayPal SANDBOX subscriptions (no real money).
//
//   1. Put the sandbox app's PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in .dev.vars
//   2. node scripts/paypal-sandbox-setup.mjs
//
// It creates a "Tibay PH Premium" product with a monthly and an annual plan in the
// sandbox account, then writes PAYPAL_ENV=sandbox and the two plan ids to
// .dev.vars. Those local values override the live ones in wrangler.jsonc, which
// are left untouched. It only ever talks to the sandbox API.
import { readFileSync, writeFileSync } from 'node:fs';

const API = 'https://api-m.sandbox.paypal.com';
const FILE = '.dev.vars';
const PRICES = { monthly: '399.00', annual: '3990.00' };

const fail = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

let text;
try {
  text = readFileSync(FILE, 'utf8');
} catch {
  fail(`${FILE} not found. Run this from the project folder.`);
}

const read = (key) => {
  const match = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim().replace(/^["']|["']$/g, '') : '';
};
const write = (key, value) => {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  text = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\s*$/, '')}\n${line}\n`;
};

const clientId = read('PAYPAL_CLIENT_ID');
const clientSecret = read('PAYPAL_CLIENT_SECRET');
if (!clientId || !clientSecret)
  fail(`Fill in PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in ${FILE} first.\nUse the SANDBOX app's values from developer.paypal.com > Apps & Credentials (Sandbox toggle).`);

const tokenResponse = await fetch(`${API}/v1/oauth2/token`, {
  method: 'POST',
  headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
  body: 'grant_type=client_credentials',
});
if (!tokenResponse.ok)
  fail(`PayPal sandbox rejected the credentials (HTTP ${tokenResponse.status}).\nCheck that they are the SANDBOX app's Client ID and Secret, not the live ones.`);
const { access_token: token } = await tokenResponse.json();

const call = async (method, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
};

// Reuse plans from an earlier run when they still exist and are active.
const existing = { monthly: read('PAYPAL_PLAN_MONTHLY'), annual: read('PAYPAL_PLAN_ANNUAL') };
const usable = async (id) => !!id && (await call('GET', `/v1/billing/plans/${id}`)).data.status === 'ACTIVE';
const plans = {};
if (read('PAYPAL_ENV') === 'sandbox' && (await usable(existing.monthly)) && (await usable(existing.annual))) {
  Object.assign(plans, existing);
  console.log('Sandbox plans already exist, reusing them.');
} else {
  const product = await call('POST', '/v1/catalogs/products', { name: 'Tibay PH Premium', description: 'Tibay PH Premium membership', type: 'SERVICE', category: 'SOFTWARE' });
  if (!product.ok) fail(`Could not create the product (HTTP ${product.status}): ${JSON.stringify(product.data)}`);

  for (const [key, unit] of [['monthly', 'MONTH'], ['annual', 'YEAR']]) {
    const plan = await call('POST', '/v1/billing/plans', {
      product_id: product.data.id,
      name: `Tibay PH Premium ${key === 'monthly' ? 'Monthly' : 'Annual'}`,
      status: 'ACTIVE',
      billing_cycles: [
        {
          frequency: { interval_unit: unit, interval_count: 1 },
          tenure_type: 'REGULAR',
          sequence: 1,
          total_cycles: 0,
          pricing_scheme: { fixed_price: { value: PRICES[key], currency_code: 'PHP' } },
        },
      ],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: 'CANCEL', payment_failure_threshold: 2 },
    });
    if (!plan.ok) fail(`Could not create the ${key} plan (HTTP ${plan.status}): ${JSON.stringify(plan.data)}`);
    plans[key] = plan.data.id;
    console.log(`Created ${key} plan ${plan.data.id} (PHP ${PRICES[key]})`);
  }
}

write('PAYPAL_ENV', 'sandbox');
write('PAYPAL_PLAN_MONTHLY', plans.monthly);
write('PAYPAL_PLAN_ANNUAL', plans.annual);
// PayPal cannot deliver webhooks to localhost, so a placeholder is enough to
// switch the Subscribe button on locally. A deployed site needs the real id.
if (!read('PAYPAL_WEBHOOK_ID')) write('PAYPAL_WEBHOOK_ID', 'local-no-webhook');
writeFileSync(FILE, text);

console.log(`\n${FILE} updated for sandbox. Restart "pnpm dev", then open /account/subscription.`);
console.log('Pay with the sandbox PERSONAL account (Testing Tools > Sandbox Accounts), never a real one.');
