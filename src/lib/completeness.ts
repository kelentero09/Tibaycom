/** What a professional's page needs before a client can judge it. Shared by the page, the member home and the reminder email. */
export type CompletenessInput = {
  username: string;
  avatarKey: string | null;
  bio: string;
  services: string[];
  phone: string;
  facebookUrl: string;
  messengerUrl: string;
  /** Projects that have at least one photo. */
  projectsWithPhotos: number;
};

export type CompletenessStep = { key: 'photo' | 'about' | 'contact' | 'services' | 'project'; label: string; done: boolean; href: string };

/** A bio shorter than this says too little to count as "about". */
export const MIN_BIO_LENGTH = 40;

export function profileCompleteness(input: CompletenessInput): { percent: number; steps: CompletenessStep[]; missing: CompletenessStep[] } {
  const page = `/p/${input.username}`;
  const edit = `${page}?edit=1`;
  const steps: CompletenessStep[] = [
    { key: 'photo', label: 'Add a profile photo or logo', done: !!input.avatarKey, href: page },
    { key: 'about', label: 'Describe your work in a few sentences', done: input.bio.trim().length >= MIN_BIO_LENGTH, href: edit },
    { key: 'contact', label: 'Add a mobile number, Messenger or Facebook page', done: !!(input.phone || input.messengerUrl || input.facebookUrl), href: edit },
    { key: 'services', label: 'List the services you offer', done: input.services.length > 0, href: edit },
    { key: 'project', label: 'Add your first project with photos', done: input.projectsWithPhotos > 0, href: `${page}#projects` },
  ];
  const done = steps.filter((s) => s.done).length;
  return { percent: Math.round((done / steps.length) * 100), steps, missing: steps.filter((s) => !s.done) };
}
