/**
 * Sample content from `scripts/seed-demo.mjs` has ids starting with `demo_`. Visitors see it like any other listing,
 * but search engines are told not to index it: the pages disappear when the sample data is removed, and made-up
 * ratings must never be published as structured data.
 */
export const isSampleId = (id: string) => id.startsWith('demo_');
