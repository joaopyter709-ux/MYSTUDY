# Security Summary

**Reviewed Files**: 14 (`server.ts`, `server/security/*.ts`, `src/App.tsx`, `src/data/mockRepository.ts`, `src/components/SettingsArchitectureView.tsx`, `src/components/ConnectionsView.tsx`, `src/integrations/openFinance/openFinanceClient.ts`, `supabase/migrations/001_mybalance_security_rls.sql`, `.env.example`)
**Issues Resolved**: 4
**Dependency Audit**: `bun audit` checked 295 packages — 0 vulnerabilities found.

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Browser Storage Exposure | `src/data/mockRepository.ts` | 361, 382 | Financial records were saved to `localStorage` under `mybalance_private_dataset_v1`. | Medium | Fixed | Removed all `localStorage` writes; state stays strictly in JS memory and legacy cached keys are purged on load. |
| Balance Leak in Notifications | `src/App.tsx` | 218, 348 | Toast notifications displayed currency amounts (`formatBRL`) after balance updates and contributions. | Low | Fixed | Replaced messages with neutral confirmations that never display monetary values. |
| Missing Auth Guard & Client-Supplied Owner ID | `server.ts` | 222–385 | Private `/api/open-finance/*` routes accepted requests without verifying a signed-in owner and read `clientUserId` from the request body. | High | Fixed | Added fail-closed `requireAuthenticatedOwner` middleware verifying Bearer JWTs against the configured auth provider and binding provider tokens solely to `res.locals.verifiedOwnerId`. |
| Missing Rate Limiting, CSRF Origin Check & Defensive Headers | `server.ts` | 109–124 | API routes lacked rate limiting, brute-force lockout, Origin verification on mutating calls, and strict `Referrer-Policy` / `Permissions-Policy` / `no-store` headers. | High | Fixed | Mounted `applySecurityHeaders`, `applyNoStoreApiHeaders`, sliding-window rate limiters, brute-force temporary lockout, and `enforceSameOriginCsrf` across `/api/*`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Key Isolation | `.env.example`, `server.ts`, `server/security/crypto.ts` | Provider credentials, encryption keys, and auth keys are read strictly from server `process.env` (never prefixed with `VITE_`). |
| Encrypted Token Vault Readiness | `server/security/crypto.ts`, `supabase/migrations/001_mybalance_security_rls.sql` | `AES-256-GCM` authenticated encryption helper implemented; `open_finance_connections` table revokes all privileges from `anon` and `authenticated`. |
| Database Isolation (RLS) | `supabase/migrations/001_mybalance_security_rls.sql` | All user-owned tables enforce `FORCE ROW LEVEL SECURITY` with `auth.uid() = owner_id` policies and account-ownership checks on inserts/updates. |
| Outbound Request Safety | `server.ts` | `getSafeProviderBaseUrl` enforces HTTPS and exact hostname allowlisting (`api.pluggy.ai`). |
| Input Validation | `server.ts`, `src/utils/formatters.ts` | Strict allowlists and regex patterns validate `institutionId`, `itemId`, `accountId`, and ISO dates before any downstream call. |
| Sanitized Security Logging | `server/security/auditLog.ts` | Allowlisted event buffer hashes client IPs with per-process HMAC salt and structurally excludes balances, passwords, and tokens. |
| Dependency Security | `bun.lock` | `bun audit` completed with 0 vulnerabilities across 295 packages. |
| Session Privacy Lock | `src/App.tsx` | Configurable inactivity timer (5 / 15 / 30 min) overlays the interface and hides all financial data automatically. |

### External Configuration Required Before Real Bank Data
| Item | Status | Action Needed |
|---|---|---|
| Individual Auth + MFA (TOTP) | Needs Follow-Up | Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY`, enable TOTP MFA in the auth provider, and connect the sign-in flow. |
| Token Encryption Key | Needs Follow-Up | Set a random 32-byte `TOKEN_ENCRYPTION_KEY` in server Secrets. |
| Live RLS Database | Needs Follow-Up | Apply `supabase/migrations/001_mybalance_security_rls.sql` to a dedicated Supabase PostgreSQL project. |
| Encrypted Cloud Backups | Needs Follow-Up | Enable automated encrypted backups and verify restoration in a staging environment before storing real balances. |

---

## PoC Verification

### 1. Unauthenticated Request & Owner-ID Spoofing on Open Finance Route

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In Check / Parameter Spoofing |
| Impact | High |
| Affected File | `server.ts` (`/api/open-finance/connect-token`) |
| Test Scenario | `POST /api/open-finance/connect-token` with body `{"institutionId":"nubank","clientUserId":"another_user"}` and no valid Bearer session token |

#### How It Was Fixed
Added `requireAuthenticatedOwner` middleware before every private Open Finance route and removed reliance on `req.body.clientUserId`. The handler reads the owner identifier solely from `res.locals.verifiedOwnerId`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api` middleware chain (`server.ts:119-121`) | No-store headers, rate limiter, and Origin check run |
| 2 | Hits `sensitiveLimit` (`20 req/min`) and `requireAuthenticatedOwner` (`server/security/middleware.ts:138`) | Missing auth provider or missing/invalid Bearer token triggers failure handler |
| 3 | Security event logged via `recordSecurityEvent` with hashed IP reference | Event saved with no financial or secret data |
| 4 | Returns HTTP `401` (`AUTH_PROVIDER_REQUIRED` or `AUTH_REQUIRED`); 5 repeated failures trigger `429` lockout for 15 min | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated callers and spoofed `clientUserId` values can no longer reach the Open Finance provider proxy.

---

### 2. Cross-Origin Mutating Request (CSRF Attempt)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Request Forgery |
| Impact | High |
| Affected File | `server/security/middleware.ts:81` |
| Test Scenario | `POST /api/open-finance/connect-token` with header `Origin: https://evil.example` against a different `Host` |

#### How It Was Fixed
Added `enforceSameOriginCsrf` middleware on `/api/*` verifying that any browser-supplied `Origin` host matches `X-Forwarded-Host` or `Host` on `POST`/`PUT`/`PATCH`/`DELETE`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Mutating request reaches `enforceSameOriginCsrf` | `Origin` header is parsed via `new URL(origin)` |
| 2 | `parsedOrigin.host` does not match expected host | Mismatch detected |
| 3 | `CSRF_ORIGIN_BLOCKED` event recorded and HTTP `403 ORIGIN_MISMATCH` returned | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cross-origin mutating requests from unauthorized domains are rejected before reaching any route handler.

---

### 3. Financial Records Written to Browser `localStorage`

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Data in Client Storage |
| Impact | Medium |
| Affected File | `src/data/mockRepository.ts:359` |
| Test Scenario | User updates an account balance or records a transaction and inspects `window.localStorage` |

#### How It Was Fixed
Removed `saveFinanceDataset` and all `localStorage.setItem` calls; added `purgeLegacyBrowserFinancialStorage()` on startup to clear any previously saved key.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | App initializes via `loadFinanceDataset()` | Calls `purgeLegacyBrowserFinancialStorage()` |
| 2 | User edits balances or transactions in React state | State updates exclusively in JS memory |
| 3 | Browser `localStorage` contains zero MYBALANCE financial records | **Handled Safely** |

#### Conclusion
**Fix Verified** - Financial values and transactions are never persisted to `localStorage` or `sessionStorage`.

---

### 4. Balance Values Shown in Toast Notifications

#### Summary
| Field | Value |
|---|---|
| Issue Type | Screen / Notification Privacy Exposure |
| Impact | Low |
| Affected File | `src/App.tsx:218, 348` |
| Test Scenario | User updates an account balance or records a goal contribution |

#### How It Was Fixed
Removed `formatBRL(...)` interpolation from all toast notification strings.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User confirms balance update or goal contribution | Handler updates in-memory state |
| 2 | `showToast('Saldo atualizado com sucesso.')` / `showToast('Aporte registrado com sucesso.')` executes | No currency amount rendered in notification overlay |
| 3 | Toast auto-clears cleanly and is suppressed during inactivity lock | **Handled Safely** |

#### Conclusion
**Fix Verified** - Monetary values never leak into toast notifications.
