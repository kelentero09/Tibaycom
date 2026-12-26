import Link from 'next/link';
import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { AdminActionButton } from '@/components/admin/admin-action-button';
import { DataTable } from '@/components/admin/data-table';
import { Button } from '@/components/ui/button';
import { Badge, PageHeader } from '@/components/ui/misc';
import { LICENSE_LABELS } from '@/lib/validation';
import { requireAdmin } from '@/server/auth';
import { getDb, schema } from '@/server/db';
import { getInviteSummary } from '@/server/growth';
import { getProjects } from '@/server/profiles';
import { imageUrl } from '@/server/storage';

export const metadata = { title: 'Profile moderation' };

export default async function AdminProfileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const profile = await getDb().select().from(schema.profiles).where(eq(schema.profiles.id, id)).get();
  if (!profile) notFound();
  const [projects, inviter, invites] = await Promise.all([
    getProjects(profile.id),
    profile.referredByProfileId ? getDb().select({ id: schema.profiles.id, businessName: schema.profiles.businessName }).from(schema.profiles).where(eq(schema.profiles.id, profile.referredByProfileId)).get() : null,
    getInviteSummary(profile.id),
  ]);
  const photos = projects.flatMap((project) => project.photos.map((photo) => ({ ...photo, title: project.title })));
  return (
    <div className="grid gap-6">
      <PageHeader
        title={profile.businessName}
        description={`@${profile.username} · ${[profile.city, profile.province].filter(Boolean).join(', ') || 'No location'}`}
        actions={
          <Button asChild variant="outline">
            <Link href={`/p/${profile.username}`}>Open public page</Link>
          </Button>
        }
      />
      <p>
        <Badge variant={profile.status === 'active' ? 'success' : 'destructive'}>{profile.status}</Badge>{' '}
        {profile.foundingNumber !== null && <Badge variant="outline">Founding Builder no. {profile.foundingNumber}</Badge>}
      </p>
      <section className="grid gap-1 rounded-lg border p-4 text-sm">
        <h2 className="font-semibold">How they joined</h2>
        <p>
          Source: <span className="font-medium">{profile.signupSource || 'Direct or unknown'}</span>
          {inviter ? (
            <>
              {' '}
              · Invited by{' '}
              <Link href={`/admin/profiles/${inviter.id}`} className="font-medium underline-offset-4 hover:underline">
                {inviter.businessName}
              </Link>
              {profile.referralRewardedAt ? ' (page completed, inviter thanked)' : ' (page not complete yet)'}
            </>
          ) : null}
        </p>
        <p className="text-muted-foreground">
          Has brought in {invites.invited} {invites.invited === 1 ? 'member' : 'members'}; {invites.completed} completed their page.
        </p>
      </section>
      <section className="grid gap-3 rounded-lg border p-4">
        <h2 className="font-semibold">Licence</h2>
        {profile.licenseType && profile.licenseNumber ? (
          <>
            <p className="text-sm">
              {LICENSE_LABELS[profile.licenseType]} no. <span className="font-semibold">{profile.licenseNumber}</span>{' '}
              <Badge variant={profile.licenseVerifiedAt ? 'success' : 'warning'}>{profile.licenseVerifiedAt ? `verified ${profile.licenseVerifiedAt.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}` : 'to check'}</Badge>
            </p>
            <p className="text-sm text-muted-foreground">
              Check the number and the name against the public register ({profile.licenseType === 'pcab' ? 'the PCAB list of licensed contractors' : 'the PRC licence verification service'}) before verifying. The badge and the number then appear on the public page and in the directory. It is removed automatically if the member changes the number.
            </p>
            <div className="flex flex-wrap gap-2">
              {profile.licenseVerifiedAt ? (
                <AdminActionButton action="profile.unverify_license" body={{ profileId: profile.id }} label="Remove verification" done="Verification removed" variant="outline" />
              ) : (
                <AdminActionButton action="profile.verify_license" body={{ profileId: profile.id }} label="Mark licence as verified" done="Licence verified" />
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This member has not entered a licence number.</p>
        )}
      </section>
      <section className="grid gap-3">
        <h2 className="font-semibold">Projects ({projects.length})</h2>
        <DataTable
          page={1}
          hasMore={false}
          emptyTitle="No projects"
          rows={projects.map((p) => ({ id: p.id, title: p.title, location: p.location, photos: p.photos.length, createdAt: p.createdAt.getTime() }))}
          columns={[
            { key: 'title', header: 'Title' },
            { key: 'location', header: 'Location' },
            { key: 'photos', header: 'Photos', align: 'right' },
            { key: 'createdAt', header: 'Created', type: 'date' },
          ]}
          actions={[
            {
              label: 'Delete project',
              action: 'project.delete',
              payload: { projectId: 'id' },
              destructive: true,
              confirm: { title: 'Delete this project?', description: 'The project and its photos are permanently removed. This is recorded in the audit log.' },
            },
          ]}
        />
      </section>
      {photos.length > 0 && (
        <section className="grid gap-3">
          <h2 className="font-semibold">Photos</h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {photos.map((photo) => (
              <li key={photo.id} className="aspect-square overflow-hidden rounded-md border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl(photo.key)!} alt={`Photo from ${photo.title}`} loading="lazy" className="size-full object-cover" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
