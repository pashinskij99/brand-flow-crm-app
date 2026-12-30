// @vitest-environment jsdom
// Regression tests for the browser API client as the single owner of
// session refresh and CSRF renewal. Uses a real axios instance with a
// mocked adapter so the actual interceptor chain runs.
import axios, { AxiosError, type AxiosAdapter, type AxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type RequestLog = { method: string; url: string; headers: Record<string, string> };

let requests: RequestLog[] = [];
let responder: ((req: RequestLog) => { status: number; data?: unknown }) | null = null;

const adapter: AxiosAdapter = async (config: AxiosRequestConfig) => {
  const entry: RequestLog = {
    method: (config.method ?? 'get').toLowerCase(),
    url: config.url ?? '',
    headers: (config.headers ?? {}) as Record<string, string>,
  };
  requests.push(entry);
  const result = responder ? responder(entry) : { status: 200, data: {} };
  const status = result.status;
  const data = result.data ?? {};
  if (status >= 400) {
    throw new AxiosError(
      `Request failed with status ${status}`,
      String(status),
      config as never,
      null,
      {
        status,
        data,
        headers: {},
        config,
        statusText: '',
      } as never,
    );
  }
  return { data, status, statusText: 'OK', headers: {}, config } as never;
};

const importFresh = async () => {
  vi.resetModules();
  return import('./browser-api');
};

beforeEach(() => {
  requests = [];
  responder = null;
});

const count = (method: string, url: string) =>
  requests.filter((r) => r.method === method && r.url.includes(url)).length;

const makeApi = async () => {
  // The module uses the global axios default instance for CSRF and
  // refresh calls, so both need the mocked adapter.
  axios.defaults.adapter = adapter;
  const { createBrowserApi } = await importFresh();
  const api = createBrowserApi();
  api.defaults.adapter = adapter;
  return api;
};

describe('session refresh ownership', () => {
  it('refreshes once for parallel protected reads and retries each once', async () => {
    const api = await makeApi();
    let meCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/me')) {
        meCalls++;
        return meCalls <= 2
          ? { status: 401, data: {} }
          : { status: 200, data: { id: 'u' } };
      }
      if (req.url.includes('/auth/refresh')) return { status: 200, data: {} };
      return { status: 200, data: {} };
    };

    const [a, b] = await Promise.all([api.get('/auth/me'), api.get('/auth/me')]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(count('get', '/auth/me')).toBe(4); // 2 initial + 2 retries
    expect(count('post', '/auth/refresh')).toBe(1); // single-flight
  });

  it('does not refresh a second 401 after a failed retry', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/me')) return { status: 401, data: {} };
      if (req.url.includes('/auth/refresh')) return { status: 200, data: {} };
      return { status: 200, data: {} };
    };

    await expect(api.get('/auth/me')).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(count('post', '/auth/refresh')).toBe(1);
    expect(count('get', '/auth/me')).toBe(2); // initial + one retry
  });

  it('propagates the refresh failure when refresh is rejected', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/me')) return { status: 401, data: {} };
      if (req.url.includes('/auth/refresh')) return { status: 401, data: {} };
      return { status: 200, data: {} };
    };

    await expect(api.get('/auth/me')).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(count('get', '/auth/me')).toBe(1); // no retry after failed refresh
  });

  it('recovers later: refreshPromise is cleared on failure', async () => {
    const api = await makeApi();
    let refreshFails = true;
    let meCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/me')) {
        meCalls++;
        return meCalls <= 2 ? { status: 401, data: {} } : { status: 200, data: { id: 'u' } };
      }
      if (req.url.includes('/auth/refresh')) {
        return refreshFails ? { status: 401, data: {} } : { status: 200, data: {} };
      }
      return { status: 200, data: {} };
    };

    await expect(api.get('/auth/me')).rejects.toBeTruthy();
    refreshFails = false;
    const res = await api.get('/auth/me');
    expect(res.status).toBe(200);
    expect(count('post', '/auth/refresh')).toBe(2); // a new refresh ran
  });

  it('never refreshes for verification-status 401 (restricted session is terminal)', async () => {
    const api = await makeApi();
    responder = (req) =>
      req.url.includes('/auth/verification-status')
        ? { status: 401, data: { message: 'Unauthorized' } }
        : { status: 200, data: {} };

    await expect(api.get('/auth/verification-status')).rejects.toMatchObject({
      response: { status: 401 },
    });

    // No refresh call was ever issued.
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('never refreshes for bad login (401 is a business result)', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/login'))
        return { status: 401, data: { message: 'Invalid credentials' } };
      return { status: 200, data: {} };
    };

    await expect(api.post('/auth/login', {})).rejects.toMatchObject({
      response: { status: 401, data: { message: 'Invalid credentials' } },
    });
    expect(count('post', '/auth/refresh')).toBe(0);
    expect(count('post', '/auth/login')).toBe(1);
  });

  it('never refreshes for a failed Google-link password', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/google/link/confirm'))
        return { status: 401, data: { message: 'Invalid password' } };
      return { status: 200, data: {} };
    };

    await expect(
      api.post('/auth/google/link/confirm', { password: 'x' }),
    ).rejects.toMatchObject({
      response: { status: 401, data: { message: 'Invalid password' } },
    });
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('does not retry an ordinary 403 permission error', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/brands/b1/members'))
        return { status: 403, data: { message: 'Insufficient permissions for this brand' } };
      return { status: 200, data: {} };
    };

    await expect(api.get('/brands/b1/members')).rejects.toMatchObject({
      response: {
        status: 403,
        data: { message: 'Insufficient permissions for this brand' },
      },
    });
    expect(count('get', '/brands/b1/members')).toBe(1);
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('renews CSRF once on the CSRF-specific 403 and replays the write', async () => {
    const api = await makeApi();
    let writeCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'tok' } };
      if (req.url.includes('/brands/b1/invitations')) {
        writeCalls++;
        return writeCalls === 1
          ? { status: 403, data: { code: 'CSRF_TOKEN_INVALID', message: 'CSRF token validation failed' } }
          : { status: 201, data: { id: 'i1' } };
      }
      return { status: 200, data: {} };
    };

    const res = await api.post('/brands/b1/invitations', { email: 'x@y.test' });
    expect(res.status).toBe(201);
    expect(writeCalls).toBe(2); // rejected before execution, replayed once
  });

  it('does not loop on repeated CSRF failure: at most one renewal+replay', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'tok' } };
      if (req.url.includes('/brands/b1/invitations'))
        return { status: 403, data: { code: 'CSRF_TOKEN_INVALID', message: 'CSRF token validation failed' } };
      return { status: 200, data: {} };
    };

    await expect(
      api.post('/brands/b1/invitations', { email: 'x@y.test' }),
    ).rejects.toMatchObject({
      response: { status: 403, data: { code: 'CSRF_TOKEN_INVALID' } },
    });
    expect(count('post', '/brands/b1/invitations')).toBe(2); // initial + one replay
  });

  it('preserves network errors for the UI', async () => {
    const api = await makeApi();
    responder = () => {
      throw new AxiosError('Network Error', 'ECONNABORTED');
    };

    await expect(api.get('/auth/me')).rejects.toMatchObject({ message: 'Network Error' });
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('preserves 5xx errors for the UI without refresh', async () => {
    const api = await makeApi();
    responder = (req) => {
      if (req.url.includes('/auth/me'))
        return { status: 503, data: { message: 'Service unavailable' } };
      return { status: 200, data: {} };
    };

    await expect(api.get('/auth/me')).rejects.toMatchObject({
      response: { status: 503 },
    });
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('shares concurrent CSRF renewal across parallel failures', async () => {
    const api = await makeApi();
    let writeCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'tok' } };
      if (req.url.includes('/brands/b1/invitations')) {
        writeCalls++;
        return writeCalls <= 2
          ? { status: 403, data: { code: 'CSRF_TOKEN_INVALID' } }
          : { status: 201, data: {} };
      }
      return { status: 200, data: {} };
    };

    const [a, b] = await Promise.all([
      api.post('/brands/b1/invitations', { email: 'a@y.test' }),
      api.post('/brands/b1/invitations', { email: 'b@y.test' }),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    // 1 initial acquisition (shared by both request interceptors)
    // + 1 shared renewal after the parallel CSRF failures.
    expect(count('get', '/auth/csrf-token')).toBe(2);
  });

  it('renews CSRF once inside refresh when refresh hits stale CSRF', async () => {
    const api = await makeApi();
    let refreshCalls = 0;
    let meCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'fresh' } };
      if (req.url.includes('/auth/refresh')) {
        refreshCalls++;
        return refreshCalls === 1
          ? { status: 403, data: { code: 'CSRF_TOKEN_INVALID' } }
          : { status: 200, data: {} };
      }
      if (req.url.includes('/auth/me')) {
        meCalls++;
        return meCalls === 1 ? { status: 401, data: {} } : { status: 200, data: { id: 'u' } };
      }
      return { status: 200, data: {} };
    };

    const res = await api.get('/auth/me');
    expect(res.status).toBe(200);
    expect(count('post', '/auth/refresh')).toBe(2); // initial + CSRF-renewed retry
  });
});

describe('single CSRF acquisition owner (BF-013 frontend consolidation)', () => {
  it('a page readiness call and a simultaneous protected write share one acquisition', async () => {
    // One module instance: the readiness call and the POST interceptor
    // share the same csrfToken/csrfPromise state.
    const mod = await importFresh();
    const api = mod.createBrowserApi();
    api.defaults.adapter = adapter;
    const { acquireCsrfToken } = mod;

    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'shared-tok' } };
      if (req.url.includes('/invitations/preview'))
        return { status: 200, data: { state: 'REGISTER_REQUIRED' } };
      return { status: 200, data: {} };
    };

    // The invitation page's readiness query and the preview POST fire
    // at the same time: both must share the single in-flight
    // acquisition, not issue two GET /auth/csrf-token calls.
    const [token, preview] = await Promise.all([
      acquireCsrfToken(),
      api.post('/invitations/preview', { token: 'invite-token' }),
    ]);

    expect(token).toBe('shared-tok');
    expect(preview.status).toBe(200);
    expect(count('get', '/auth/csrf-token')).toBe(1);
  });

  it('an expired CSRF pair recovers with exactly one renewal and replay', async () => {
    const api = await makeApi();
    let writeCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'renewed' } };
      if (req.url.includes('/invitations/accept')) {
        writeCalls++;
        return writeCalls === 1
          ? { status: 403, data: { code: 'CSRF_TOKEN_INVALID' } }
          : { status: 200, data: { brandId: 'b1' } };
      }
      return { status: 200, data: {} };
    };

    const res = await api.post('/invitations/accept', { token: 't' });
    expect(res.status).toBe(200);
    // One acquisition + exactly one renewal: no retry loop.
    expect(count('get', '/auth/csrf-token')).toBe(2);
    expect(writeCalls).toBe(2);
  });

  it('an ordinary permission 403 is never retried as CSRF or refresh', async () => {
    const api = await makeApi();
    let writeCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'tok' } };
      if (req.url.includes('/invitations/accept')) {
        writeCalls++;
        // A plain 403 without the CSRF code: a real permission denial.
        return { status: 403, data: { message: 'Forbidden' } };
      }
      return { status: 200, data: {} };
    };

    const res = await api.post('/invitations/accept', { token: 't' }).catch(
      (e) => e.response,
    );
    expect(res.status).toBe(403);
    expect(writeCalls).toBe(1);
    // No renewal, no refresh, no replay of the denied write.
    expect(count('get', '/auth/csrf-token')).toBe(1);
    expect(count('post', '/auth/refresh')).toBe(0);
  });

  it('resetCsrfToken drops the cached pair so a late result cannot leak across accounts', async () => {
    const mod = await importFresh();
    const api = mod.createBrowserApi();
    api.defaults.adapter = adapter;
    const { acquireCsrfToken, resetCsrfToken } = mod;
    let issueCount = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token')) {
        issueCount++;
        return { status: 200, data: { csrfToken: `tok-${issueCount}` } };
      }
      if (req.url.includes('/invitations/accept'))
        return { status: 200, data: { brandId: 'b1' } };
      return { status: 200, data: {} };
    };

    // Account A acquires a pair.
    expect(await acquireCsrfToken()).toBe('tok-1');

    // Logout: the cached pair is dropped immediately.
    resetCsrfToken();

    // Account B's first write acquires a fresh pair — the previous
    // account's token is never reused.
    const res = await api.post('/invitations/accept', { token: 't' });
    expect(res.status).toBe(200);
    expect(issueCount).toBe(2);

    const accept = requests.find((r) => r.url.includes('/invitations/accept'));
    expect(accept?.headers['x-csrf-token']).toBe('tok-2');
  });

  it('a failed login is never retried as CSRF renewal or session refresh', async () => {
    const api = await makeApi();
    let loginCalls = 0;
    responder = (req) => {
      if (req.url.includes('/auth/csrf-token'))
        return { status: 200, data: { csrfToken: 'tok' } };
      if (req.url.includes('/auth/login')) {
        loginCalls++;
        return { status: 401, data: { message: 'Invalid credentials' } };
      }
      return { status: 200, data: {} };
    };

    const res = await api.post('/auth/login', { email: 'a@b.test', password: 'x' }).catch(
      (e) => e.response,
    );
    expect(res.status).toBe(401);
    expect(loginCalls).toBe(1);
    expect(count('post', '/auth/refresh')).toBe(0);
  });
});
