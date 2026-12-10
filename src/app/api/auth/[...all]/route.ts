import { getAuth } from '@/server/auth';

/**
 * Better Auth's admin plugin is used only for its `role` / `banned` fields. Its own HTTP endpoints (set-role,
 * impersonate, set-user-password, remove-user, …) check the role alone: no two-factor requirement and no audit entry.
 * Every administrative change goes through `/api/admin/*` instead, so those endpoints are not reachable at all.
 */
const isPluginAdminEndpoint = (request: Request) => /\/api\/auth\/admin(\/|$)/.test(new URL(request.url).pathname);

const handler = (request: Request) => (isPluginAdminEndpoint(request) ? new Response('Not found', { status: 404 }) : getAuth().handler(request));
export { handler as GET, handler as POST };
