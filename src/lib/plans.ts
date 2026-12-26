import { z } from 'zod';

export type PlanId = 'free' | 'premium';
export type BillingInterval = 'monthly' | 'annual';

const limitsSchema = z.object({
  /** Portfolio projects. `null` = unlimited. */
  projects: z.number().int().min(0).max(1000).nullable(),
  /** Maximum photos in ONE project. */
  photosPerProject: z.number().int().min(0).max(50),
  /** Quotations that can be created per calendar month. `null` = unlimited. */
  quotationsPerMonth: z.number().int().min(0).max(100000).nullable(),
  /** Timeline entries in ONE project. `null` = unlimited. Defaults keep older stored configs valid. */
  updatesPerProject: z.number().int().min(0).max(500).nullable().default(3),
  customQuotationBranding: z.boolean(),
  quotationHistory: z.boolean(),
  customCoverPhoto: z.boolean(),
  removePlatformBranding: z.boolean(),
});

export const planConfigSchema = z.object({
  /** centavos */
  pricing: z.object({
    monthly: z.number().int().min(2000).max(10_000_000),
    annual: z.number().int().min(2000).max(100_000_000),
  }),
  limits: z.object({ free: limitsSchema, premium: limitsSchema }),
  /** Days before period end when the renewal reminder email is sent. */
  renewalReminderDays: z.number().int().min(1).max(30),
});

export type PlanLimits = z.infer<typeof limitsSchema>;
export type PlanConfig = z.infer<typeof planConfigSchema>;

/** Defaults; a Super Admin can override them in Platform Settings (stored in the `settings` table). */
export const DEFAULT_PLAN_CONFIG: PlanConfig = {
  // ₱199 / month, ₱1,990 / year (saves ₱398 against twelve monthly payments)
  pricing: { monthly: 19_900, annual: 199_000 },
  limits: {
    free: {
      projects: 3,
      photosPerProject: 2,
      // Unlimited on Free: every quotation a client opens carries the "Made with Tibay PH" line, which is how new builders hear of the site.
      quotationsPerMonth: null,
      updatesPerProject: 3,
      customQuotationBranding: false,
      quotationHistory: false,
      customCoverPhoto: false,
      removePlatformBranding: false,
    },
    premium: {
      projects: null,
      photosPerProject: 10,
      quotationsPerMonth: null,
      updatesPerProject: null,
      customQuotationBranding: true,
      quotationHistory: true,
      customCoverPhoto: true,
      removePlatformBranding: true,
    },
  },
  renewalReminderDays: 5,
};

/** "Unlimited" or the number, for display. */
export const formatQuota = (value: number | null) => (value === null ? 'Unlimited' : String(value));
/** Upload constraints shared by client (pre-compression target) and server (hard validation). */
export const IMAGE_RULES = {
  maxBytes: 1_500_000,
  maxDimension: 1920,
  allowedTypes: ['image/webp', 'image/jpeg', 'image/png'] as const,
};
