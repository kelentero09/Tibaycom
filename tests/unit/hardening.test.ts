import { describe, expect, it } from 'vitest';
import { safe as pdfText } from '@/lib/quotation-pdf';
import { redactPath } from '@/lib/redact';
import { isSafeNext, safeNext, withNext } from '@/lib/safe-next';
import { directoryQuerySchema, profileUpdateSchema } from '@/lib/validation';

describe('share-link tokens never reach logs or alerts', () => {
  const token = 'A'.repeat(43);
  it.each([
    [`/q/${token}`, '/q/[token]'],
    [`/r/${token}`, '/r/[token]'],
    [`/api/r/${token}/messages`, '/api/r/[token]/messages'],
  ])('redacts %s', (path, expected) => expect(redactPath(path)).toBe(expected));

  it.each(['/api/reviews/abc/reply', '/api/reports', '/p/quality-builders', '/quotations/123', '/directory'])('leaves %s alone', (path) => expect(redactPath(path)).toBe(path));
});

describe('where someone lands after signing in', () => {
  it('accepts only same-site paths', () => {
    for (const next of ['/p/santos-architects', '/pricing', '/community/abc?x=1']) expect(isSafeNext(next)).toBe(true);
    for (const next of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', undefined, null]) expect(isSafeNext(next)).toBe(false);
  });
  it('falls back to onboarding, which forwards members who already have a profile', () => {
    expect(safeNext('//evil.example')).toBe('/onboarding');
    expect(safeNext('/p/santos-architects')).toBe('/p/santos-architects');
  });
  it('carries the destination between the login and register pages', () => {
    expect(withNext('/register', '/p/santos-architects#reviews')).toBe('/register?next=%2Fp%2Fsantos-architects%23reviews');
    expect(withNext('/register', 'https://evil.example')).toBe('/register');
    expect(withNext('/login', undefined)).toBe('/login');
  });
});

describe('quotation PDF text', () => {
  it('keeps the meaning of punctuation a phone keyboard types', () => {
    expect(pdfText('Client’s “final” quote — 50% down…')).toBe('Client\'s "final" quote - 50% down...');
    expect(pdfText('• Cement\n• Rebar')).toBe('- Cement\n- Rebar');
  });
  it('writes the peso sign as PHP and keeps Filipino letters', () => {
    expect(pdfText('₱1,250.50 — Parañaque')).toBe('PHP 1,250.50 - Parañaque');
  });
  it('drops what the PDF font cannot draw instead of printing boxes', () => {
    expect(pdfText('Salamat 🙏 po')).toBe('Salamat  po');
  });
});

describe('hand-edited or hostile input does not crash a page', () => {
  it('falls back to no filter for over-long or unknown directory values', () => {
    const parsed = directoryQuerySchema.parse({ q: 'a'.repeat(500), specialization: 'b'.repeat(500), city: 'c'.repeat(500), province: 'constructor', profession: 'toString', page: '-4' });
    expect(parsed).toEqual({ page: 1 });
  });
  it('does not mistake object built-ins for provinces', () => {
    const base = { intent: 'seeking_clients', businessName: 'Test Builders', bio: '', professions: ['mason'], specializations: [], services: [], yearsExperience: null, city: 'Argao', serviceAreas: [], phone: '', contactEmail: '', facebookUrl: '', messengerUrl: '', isPublished: true };
    expect(profileUpdateSchema.safeParse({ ...base, province: 'Cebu' }).success).toBe(true);
    for (const province of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(profileUpdateSchema.safeParse({ ...base, province }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ ...base, province: 'Cebu', serviceAreas: ['constructor'] }).success).toBe(false);
  });
});
