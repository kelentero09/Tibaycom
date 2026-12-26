import { describe, expect, it } from 'vitest';
import { professionsMatching, searchTerms } from '@/lib/search';

describe('directory search words', () => {
  it('keeps the words that matter and drops the filler around them', () => {
    expect(searchTerms('Plumber in Cebu')).toEqual(['plumber', 'cebu']);
    expect(searchTerms('naghahanap ng karpintero sa Davao')).toEqual(['karpintero', 'davao']);
    expect(searchTerms('  roof   repair, Quezon City ')).toEqual(['roof', 'repair', 'quezon', 'city']);
  });

  it('treats plurals as the singular so "electricians" finds "Electrician"', () => {
    expect(searchTerms('electricians')).toEqual(['electrician']);
    // Short words keep their "s": "gas" and "glass" are not plurals worth cutting to nothing.
    expect(searchTerms('gas')).toEqual(['gas']);
  });

  it('falls back to the filler words when nothing else was typed', () => {
    expect(searchTerms('sa')).toEqual(['sa']);
    expect(searchTerms('')).toEqual([]);
    expect(searchTerms('% _ !')).toEqual([]);
  });

  it('caps the number and length of words, and removes repeats', () => {
    expect(searchTerms('one two three four five six seven')).toHaveLength(5);
    expect(searchTerms('tile tile tile')).toEqual(['tile']);
    expect(searchTerms('x'.repeat(60))[0]).toHaveLength(20);
  });

  it('finds professions by their display name', () => {
    expect(professionsMatching('architect')).toContain('architect');
    expect(professionsMatching('contractor')).toContain('general-contractor');
    expect(professionsMatching('zzzz')).toEqual([]);
  });
});
