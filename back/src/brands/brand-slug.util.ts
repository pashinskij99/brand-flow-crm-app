/**
 * Reusable brand slug generation and validation, extracted from the
 * previous registration implementation.
 */

export function slugifyBrandName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isValidBrandSlug(slug: string): boolean {
  return slug.length > 0;
}
