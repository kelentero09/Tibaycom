/**
 * A template re-mounts on every navigation (a layout does not), so this gives each page a short
 * rise entrance (movement only: the content is visible from the first frame). Pure CSS; disabled automatically for users who prefer reduced motion.
 */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-page">{children}</div>;
}
