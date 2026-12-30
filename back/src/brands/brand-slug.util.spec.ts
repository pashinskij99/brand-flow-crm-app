import { describe, expect, it } from 'vitest';
import { slugifyBrandName, isValidBrandSlug } from './brand-slug.util.js';

describe('slugifyBrandName', () => {
  it('lowercases and trims the name', () => {
    expect(slugifyBrandName('  Acme Corp ')).toBe('acme-corp');
  });

  it('collapses non-alphanumeric runs into a single hyphen', () => {
    expect(slugifyBrandName('Foo -- Bar!!!')).toBe('foo-bar');
  });

  it('strips leading and trailing hyphens', () => {
    expect(slugifyBrandName('--Acme--')).toBe('acme');
  });

  it('returns an empty slug for names without usable characters', () => {
    expect(slugifyBrandName('!!!')).toBe('');
  });
});

describe('isValidBrandSlug', () => {
  it('accepts a non-empty slug', () => {
    expect(isValidBrandSlug('acme-corp')).toBe(true);
  });

  it('rejects an empty slug', () => {
    expect(isValidBrandSlug('')).toBe(false);
  });
});
