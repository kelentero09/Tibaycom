import { PROFESSIONS } from './professions';

/** Filler words people type around what they actually want ("plumber in Cebu", "naghahanap ng karpintero sa Davao"). */
const FILLER = new Set(['a', 'an', 'the', 'in', 'at', 'of', 'for', 'to', 'and', 'or', 'near', 'with', 'i', 'my', 'our', 'need', 'looking', 'sa', 'ng', 'na', 'ang', 'mga', 'po', 'ako', 'hanap', 'naghahanap', 'kailangan']);

const MAX_TERMS = 5;
/** D1 refuses LIKE patterns over 50 bytes; twenty characters stays under that even with accented letters. */
const MAX_TERM_LENGTH = 20;

/**
 * Splits a free-text directory search into the words that must each be found somewhere on a member's page.
 * A plural loses its final "s" so "electricians" also finds "Electrician".
 */
export function searchTerms(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2);
  const useful = words.filter((w) => !FILLER.has(w));
  const terms = (useful.length ? useful : words).map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w).slice(0, MAX_TERM_LENGTH));
  return [...new Set(terms)].slice(0, MAX_TERMS);
}

/** Professions whose name contains the word, so "aircon" finds "Aircon / HVAC Technician" whatever its stored slug is. */
export function professionsMatching(term: string, limit = 8): string[] {
  return PROFESSIONS.filter((p) => `${p.label} ${p.slug}`.toLowerCase().includes(term))
    .map((p) => p.slug)
    .slice(0, limit);
}
