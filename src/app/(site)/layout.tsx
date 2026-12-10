import { SiteFooter, SiteHeader } from '@/components/site-shell';
import { UpgradeDialogHost } from '@/components/upgrade-prompt';
import { MetaPixel } from '@/components/meta-pixel';
import { metaPixelId } from '@/server/db';
import { getPlanConfig } from '@/server/entitlements';
import { getT } from '@/server/locale';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [config, t] = await Promise.all([getPlanConfig(), getT()]);
  // Optional: the Meta Pixel is off until META_PIXEL_ID is set (wrangler.jsonc "vars"), and then only for visitors who accept.
  const pixelId = metaPixelId();
  return (
    <>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      {pixelId && <MetaPixel pixelId={pixelId} labels={t.consent} />}
      <UpgradeDialogHost monthly={config.pricing.monthly} annual={config.pricing.annual} premium={config.limits.premium} />
    </>
  );
}
