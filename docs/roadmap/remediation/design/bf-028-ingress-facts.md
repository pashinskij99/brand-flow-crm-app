# BF-028 — Required ingress facts (operator gate PENDING)

**Status: operator gate PENDING — no runtime changes made.** The card's
external gate requires an operator to supply the actual ingress chain.
This document lists the facts that must be recorded before any trust-proxy
or forwarding change is implemented. Nothing below is assumed to be true
of the deployment.

**Characterization evidence added (2026-12-29, still no runtime change):**

- `front/src/app/api/[...path]/route.identity.test.ts` — proves the Next
  proxy drops every client-identity header (`X-Forwarded-For`,
  `X-Real-IP`, `X-Forwarded-Proto`, `Forwarded`, `CF-Connecting-IP`,
  `X-Client-IP`) and forwards only the approved allowlist plus cookies.
- `back/src/auth/auth.throttler.spec.ts` (proxy-collapse case) — proves
  two distinct external clients behind the proxy's single socket
  address share one throttler bucket, documenting the collapse in an
  isolated test with low test-only limits.
- Direct-Nest behavior (separate buckets per socket address, spoofed
  headers ignored) was already covered by the same spec and still
  passes.

## Current state (verified in code)

- `back/src/main.ts` does **not** call `app.set('trust proxy', ...)`.
  Express therefore uses the socket address as `req.ip` and ignores
  `X-Forwarded-For` — spoofed headers cannot affect throttling today
  (covered by `auth.throttler.spec.ts`).
- The Next proxy (`front/src/app/api/[...path]/route.ts`) forwards only
  `content-type`, `accept`, `authorization`, `x-csrf-token` and the
  `cookie` header. It does **not** forward `X-Forwarded-For`,
  `X-Real-IP` or any client-identity header.
- Consequence: every browser request reaches Nest with the **proxy's**
  socket address. All external users share one throttler bucket per
  endpoint limit (login: 5/15 min, register: 3/h, refresh: 30/min,
  resend: 3/h, recovery: 3–5/h). This is the collapse the card describes.

## Facts the operator must supply (from gates.md)

1. **Ingress chain**: the exact ordered hops from the browser to Nest
   (e.g. CDN → load balancer → Next → Nest), with the network address
   of each hop.
2. **Header rules**: which hop strips/replaces `X-Forwarded-For` and
   `X-Forwarded-Proto`, and whether the final value is appended or
   replaced.
3. **HTTPS termination point**: which hop terminates TLS (determines
   how Nest detects the secure scheme for `Secure` cookies).
4. **Trusted address sources**: the CIDR range or fixed addresses Nest
   may trust for the *single* documented hop (Next's egress).
5. **Multi-instance topology**: whether Next and Nest each run as
   single or multiple instances (affects whether in-memory throttler
   storage is acceptable at all).

## Required staging checks (after the facts are recorded)

- Two synthetic clients through the same proxy retain **separate**
  throttler buckets (distinct `X-Forwarded-For` values from the trusted
  hop).
- A request with a browser-supplied `X-Forwarded-For` is **ignored** —
  the untrusted value never reaches the tracker (strip at the edge or
  trust exactly one hop in Nest).
- HTTPS termination produces correct `Secure` cookie decisions for both
  direct and proxied requests.
- IPv4 and IPv6 client addresses both track correctly.
- No client IP is written to application logs (privacy requirement).

## Implementation shape once approved (preview only)

- `app.set('trust proxy', <approved literal hop count or trusted CIDR>)`
  in `main.ts` — never `true`.
- The Next proxy adds `X-Forwarded-For` from its own view of the client
  **only if** the operator approves it as the trusted hop; otherwise the
  edge load balancer's header is trusted directly and the proxy must
  strip any browser-supplied value.
- No change to endpoint limits, login lockout, verification cooldown or
  the invitation cooldown.
