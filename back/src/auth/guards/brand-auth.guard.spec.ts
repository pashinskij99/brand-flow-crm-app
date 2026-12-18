import { ForbiddenException } from '@nestjs/common';
import { vi } from 'vitest';
import { BrandAuthGuard } from './brand-auth.guard.js';

const mockReflector = {
  get: vi.fn(),
};

const mockContext = (overrides: Record<string, any> = {}) => ({
  switchToHttp: () => ({
    getRequest: () => overrides,
  }),
  getHandler: () => ({}),
  ...overrides,
});

describe('BrandAuthGuard', () => {
  let guard: BrandAuthGuard;

  beforeEach(() => {
    guard = new BrandAuthGuard(mockReflector as any);
  });

  it('allows access when user has membership in the requested brand', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [
          { brandId: 'brand-1', role: 'OWNER' },
          { brandId: 'brand-2', role: 'MEMBER' },
        ],
      },
      params: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('allows access when user has MEMBER role and OWNER is not required', () => {
    mockReflector.get.mockReturnValue(['MEMBER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'MEMBER' }],
      },
      params: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('rejects access when user has no membership in the requested brand', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-2', role: 'OWNER' }],
      },
      params: { brandId: 'brand-1' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects access when user has insufficient role', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'MEMBER' }],
      },
      params: { brandId: 'brand-1' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects access when user has no memberships', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [],
      },
      params: { brandId: 'brand-1' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects access when no brand context is provided', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects access when user is not authenticated', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      params: { brandId: 'brand-1' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('allows access when no brand roles are required', () => {
    mockReflector.get.mockReturnValue(undefined);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'MEMBER' }],
      },
      params: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('supports brandId from query', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
      query: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('supports brandId from body', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
      body: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });
});
