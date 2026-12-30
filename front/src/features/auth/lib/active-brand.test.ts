import { describe, it, expect } from 'vitest';
import { selectActiveBrand } from './active-brand';
import type { BrandMembership } from '../types/auth.types';

const m = (brandId: string, role: BrandMembership['role'] = 'MEMBER'): BrandMembership => ({
  brandId,
  brandName: `Brand ${brandId}`,
  brandSlug: brandId,
  role,
});

describe('selectActiveBrand', () => {
  it('returns none for zero memberships', () => {
    expect(selectActiveBrand({ memberships: [] })).toEqual({ kind: 'none' });
  });

  it('returns none for undefined memberships (missing data ≠ selection)', () => {
    expect(selectActiveBrand({ memberships: undefined })).toEqual({
      kind: 'none',
    });
  });

  it('selects the sole membership', () => {
    const result = selectActiveBrand({ memberships: [m('b1')] });
    expect(result).toEqual({ kind: 'selected', membership: m('b1') });
  });

  it('requires selection for several memberships without a choice', () => {
    const result = selectActiveBrand({ memberships: [m('b1'), m('b2')] });
    expect(result.kind).toBe('selection-required');
    if (result.kind === 'selection-required') {
      expect(result.memberships).toHaveLength(2);
    }
  });

  it('honors a valid explicit choice among several', () => {
    const result = selectActiveBrand({
      memberships: [m('b1'), m('b2'), m('b3')],
      preferredBrandId: 'b2',
    });
    expect(result).toEqual({ kind: 'selected', membership: m('b2') });
  });

  it('never picks memberships[0] arbitrarily when reordered', () => {
    // Same set, different order: without a choice the result is the
    // same decision (selection-required), not a different brand.
    const a = selectActiveBrand({ memberships: [m('b1'), m('b2')] });
    const b = selectActiveBrand({ memberships: [m('b2'), m('b1')] });
    expect(a.kind).toBe('selection-required');
    expect(b.kind).toBe('selection-required');
  });

  it('ignores a stale selection that no longer exists (lost membership)', () => {
    const result = selectActiveBrand({
      memberships: [m('b1'), m('b2')],
      preferredBrandId: 'revoked-brand',
    });
    // The stale choice is never silently remapped to another brand.
    expect(result.kind).toBe('selection-required');
  });

  it('falls back to the sole membership even with a stale preferred id', () => {
    const result = selectActiveBrand({
      memberships: [m('b1')],
      preferredBrandId: 'gone',
    });
    expect(result).toEqual({ kind: 'selected', membership: m('b1') });
  });

  it('preserves role information for permission-aware UI', () => {
    const result = selectActiveBrand({
      memberships: [m('b1', 'OWNER')],
    });
    if (result.kind === 'selected') {
      expect(result.membership.role).toBe('OWNER');
    } else {
      throw new Error('expected selected');
    }
  });
});
