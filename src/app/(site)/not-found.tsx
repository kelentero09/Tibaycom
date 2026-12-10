import { NotFoundState } from '@/components/not-found-state';

/** A missing profile, project, post or quotation: shown inside the site layout, which already has the header and footer. */
export default function SiteNotFound() {
  return <NotFoundState />;
}
