import type { NextFunction, Request, Response } from 'express';
import { hashClientIdentifier } from './crypto.ts';
import { recordSecurityEvent } from './auditLog.ts';
import { createLockoutGuard, createSlidingWindowLimiter } from './rateLimiter.ts';
import { isFirebaseAuthConfigured, verifyFirebaseIdToken } from './firebaseAdmin.ts';

const generalApiLimiter = createSlidingWindowLimiter({
  windowMs: 60_000,
  maxRequests: 90,
});

const sensitiveActionLimiter = createSlidingWindowLimiter({
  windowMs: 60_000,
  maxRequests: 20,
});

const authFailureGuard = createLockoutGuard({
  maxFailures: 5,
  failureWindowMs: 10 * 60_000,
  lockoutDurationMs: 15 * 60_000,
});

export function getClientRef(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.socket.remoteAddress ?? 'unknown';
  return hashClientIdentifier(rawIp);
}

/**
 * Applies defensive HTTP headers without blocking iframe preview rendering.
 */
export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

export function applyNoStoreApiHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Sliding-window rate limiting middleware for API endpoints.
 */
export function createRateLimitMiddleware(sensitive = false) {
  const limiter = sensitive ? sensitiveActionLimiter : generalApiLimiter;
  return (req: Request, res: Response, next: NextFunction): void => {
    const clientRef = getClientRef(req);
    const result = limiter.check(`${sensitive ? 's' : 'g'}:${clientRef}`);

    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      recordSecurityEvent({
        event: 'RATE_LIMIT_EXCEEDED',
        severity: 'warning',
        clientRef,
        route: req.path,
        method: req.method,
        statusCode: 429,
        summary: 'Limite de requisições excedido e bloqueado temporariamente.',
      });
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Muitas requisições em sequência. Aguarde alguns segundos antes de tentar novamente.',
      });
      return;
    }

    next();
  };
}

/**
 * CSRF defense: rejects cross-origin mutating requests to /api/* when an Origin
 * header is present and does not match the request Host / X-Forwarded-Host.
 */
export function enforceSameOriginCsrf(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const origin = req.headers.origin;
  if (!origin) {
    // Non-browser or same-origin callers without Origin header require explicit check below
    next();
    return;
  }

  const forwardedHost = req.headers['x-forwarded-host'];
  const expectedHost = (
    typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim()
      : req.headers.host ?? ''
  ).toLowerCase();

  try {
    const parsedOrigin = new URL(origin);
    if (!expectedHost || parsedOrigin.host.toLowerCase() !== expectedHost) {
      recordSecurityEvent({
        event: 'CSRF_ORIGIN_BLOCKED',
        severity: 'high',
        clientRef: getClientRef(req),
        route: req.path,
        method: req.method,
        statusCode: 403,
        summary: 'Requisição mutável de origem externa bloqueada (proteção CSRF).',
      });
      res.status(403).json({
        code: 'ORIGIN_MISMATCH',
        message: 'Origem da requisição não autorizada.',
      });
      return;
    }
  } catch {
    res.status(403).json({
      code: 'INVALID_ORIGIN',
      message: 'Cabeçalho Origin inválido.',
    });
    return;
  }

  next();
}

export function isAuthProviderConfigured(): boolean {
  return isFirebaseAuthConfigured();
}

/**
 * Fail-closed authentication middleware for private Open Finance routes.
 * Never trusts client-supplied owner IDs. Cryptographically verifies Firebase ID tokens
 * (via firebase-admin verifyIdToken, no IAM required) and enforces brute-force lockout.
 */
export async function requireAuthenticatedOwner(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const clientRef = getClientRef(req);

  const lock = authFailureGuard.getLockStatus(clientRef);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    recordSecurityEvent({
      event: 'BRUTE_FORCE_LOCKOUT',
      severity: 'high',
      clientRef,
      route: req.path,
      method: req.method,
      statusCode: 429,
      summary: 'Acesso temporariamente bloqueado após tentativas repetidas não autorizadas.',
    });
    res.status(429).json({
      code: 'ACCOUNT_TEMP_LOCKED',
      message: 'Acesso temporariamente bloqueado por segurança após tentativas repetidas.',
    });
    return;
  }

  if (!isFirebaseAuthConfigured()) {
    recordSecurityEvent({
      event: 'API_AUTH_DENIED',
      severity: 'warning',
      clientRef,
      route: req.path,
      method: req.method,
      statusCode: 401,
      summary: 'Rota privada protegida: Firebase Auth não configurado neste projeto.',
    });
    res.status(401).json({
      code: 'AUTH_PROVIDER_REQUIRED',
      message:
        'Acesso negado. Configure o Firebase Auth antes de acessar rotas bancárias privadas.',
    });
    return;
  }

  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ') || authHeader.length < 32) {
    const failure = authFailureGuard.recordFailure(clientRef);
    recordSecurityEvent({
      event: failure.newlyLocked ? 'BRUTE_FORCE_LOCKOUT' : 'API_AUTH_DENIED',
      severity: failure.newlyLocked ? 'high' : 'warning',
      clientRef,
      route: req.path,
      method: req.method,
      statusCode: 401,
      summary: failure.newlyLocked
        ? 'Bloqueio temporário ativado após tentativas inválidas de acesso.'
        : 'Requisição privada recusada por ausência de token Firebase válido.',
    });
    res.status(401).json({
      code: 'AUTH_REQUIRED',
      message: 'Faça login com sua conta Google antes de acessar dados bancários.',
    });
    return;
  }

  const bearerToken = authHeader.slice('Bearer '.length).trim();

  try {
    const decoded = await verifyFirebaseIdToken(bearerToken);
    if (!decoded?.uid) {
      const failure = authFailureGuard.recordFailure(clientRef);
      recordSecurityEvent({
        event: failure.newlyLocked ? 'BRUTE_FORCE_LOCKOUT' : 'API_AUTH_DENIED',
        severity: failure.newlyLocked ? 'high' : 'warning',
        clientRef,
        route: req.path,
        method: req.method,
        statusCode: 401,
        summary: 'Token de sessão Firebase rejeitado.',
      });
      res.status(401).json({
        code: 'INVALID_SESSION',
        message: 'Sessão inválida ou expirada. Faça login novamente.',
      });
      return;
    }

    if (decoded.email_verified !== true) {
      recordSecurityEvent({
        event: 'API_AUTH_DENIED',
        severity: 'warning',
        clientRef,
        route: req.path,
        method: req.method,
        statusCode: 403,
        summary: 'Sessão recusada por e-mail não verificado.',
      });
      res.status(403).json({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Seu e-mail precisa estar verificado para conectar instituições financeiras.',
      });
      return;
    }

    authFailureGuard.reset(clientRef);
    res.locals.verifiedOwnerId = decoded.uid;
    next();
  } catch {
    const failure = authFailureGuard.recordFailure(clientRef);
    recordSecurityEvent({
      event: failure.newlyLocked ? 'BRUTE_FORCE_LOCKOUT' : 'API_AUTH_DENIED',
      severity: failure.newlyLocked ? 'high' : 'warning',
      clientRef,
      route: req.path,
      method: req.method,
      statusCode: 401,
      summary: 'Falha na verificação criptográfica do token Firebase.',
    });
    res.status(401).json({
      code: 'INVALID_SESSION',
      message: 'Sessão inválida ou expirada. Faça login novamente.',
    });
  }
}
