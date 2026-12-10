/**
 * Share links (`/q/<token>`, `/r/<token>`) carry their secret in the path. Anything that logs or reports a path
 * goes through this first, so a token never ends up in logs, alert emails or a chat webhook.
 */
export const redactPath = (path: string) => path.replace(/(\/(?:api\/)?(?:q|r)\/)[^/?#]+/g, '$1[token]');
