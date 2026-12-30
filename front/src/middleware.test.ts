// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '../middleware';

const req = (url: string) =>
  new NextRequest(url, { method: 'GET' });

describe('middleware external callback rejection', () => {
  it('rejects an external callbackUrl on auth routes', async () => {
    const res = await middleware(
      req('https://app.example/auth/callback?callbackUrl=https://evil.example/dashboard'),
    );
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.headers.get('location')).toBe('https://app.example/auth/login');
  });

  it('allows a same-origin callbackUrl', async () => {
    const res = await middleware(
      req('https://app.example/auth/callback?callbackUrl=/dashboard'),
    );
    expect(res.headers.get('location')).toBeNull();
  });

  it('allows auth routes without a callbackUrl', async () => {
    const res = await middleware(req('https://app.example/auth/login'));
    expect(res.headers.get('location')).toBeNull();
  });

  it('rejects a malformed callbackUrl', async () => {
    const res = await middleware(
      req('https://app.example/auth/callback?callbackUrl=http://[invalid'),
    );
    expect(res.headers.get('location')).toBe('https://app.example/auth/login');
  });
});
