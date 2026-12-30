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

  it('rejects access when no route brandId is provided', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
      // No params: query/body alone must never select the tenant.
      query: { brandId: 'brand-1' },
      body: { brandId: 'brand-1' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects a query brandId conflicting with the route brand', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [
          { brandId: 'brand-1', role: 'OWNER' },
          { brandId: 'brand-2', role: 'OWNER' },
        ],
      },
      params: { brandId: 'brand-1' },
      query: { brandId: 'brand-2' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('rejects a body brandId conflicting with the route brand', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [
          { brandId: 'brand-1', role: 'OWNER' },
          { brandId: 'brand-2', role: 'OWNER' },
        ],
      },
      params: { brandId: 'brand-1' },
      body: { brandId: 'brand-2' },
    });

    expect(() => guard.canActivate(context as any)).toThrow(ForbiddenException);
  });

  it('allows a matching query brandId alongside the route brand', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const context = mockContext({
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
      params: { brandId: 'brand-1' },
      query: { brandId: 'brand-1' },
    });

    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('rejects an owner of another brand accessing brand-1 (removed membership)', () => {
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

  it('attaches the verified route brand and role to the request', () => {
    mockReflector.get.mockReturnValue(['OWNER']);
    const request: Record<string, unknown> = {
      user: {
        id: 'user-1',
        memberships: [{ brandId: 'brand-1', role: 'OWNER' }],
      },
      params: { brandId: 'brand-1' },
    };
    const context = mockContext(request);

    expect(guard.canActivate(context as any)).toBe(true);
    expect(request.brand).toEqual({ id: 'brand-1', role: 'OWNER' });
  });
});
