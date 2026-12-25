import crypto from 'crypto';

export type SecurityEventType =
  | 'SERVER_BOOT'
  | 'API_AUTH_DENIED'
  | 'CSRF_ORIGIN_BLOCKED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'BRUTE_FORCE_LOCKOUT'
  | 'INVALID_INPUT_REJECTED'
  | 'OPEN_FINANCE_STATUS_CHECK'
  | 'OPEN_FINANCE_UNCONFIGURED_CALL'
  | 'OPEN_FINANCE_CONNECT_REQUEST'
  | 'OPEN_FINANCE_REVOKE_REQUEST'
  | 'SECURITY_OVERVIEW_VIEWED';

export type SecuritySeverity = 'info' | 'warning' | 'high';

export interface SecurityEventEntry {
  id: string;
  timestamp: string;
  event: SecurityEventType;
  severity: SecuritySeverity;
  clientRef: string;
  route: string;
  method: string;
  statusCode: number;
  summary: string;
}

const MAX_EVENTS = 150;
const eventBuffer: SecurityEventEntry[] = [];

/**
 * Strictly allowlisted security event logger.
 * By design, this module accepts NO financial amounts, NO account numbers,
 * NO tokens, NO passwords, and NO personal emails.
 */
export function recordSecurityEvent(params: {
  event: SecurityEventType;
  severity: SecuritySeverity;
  clientRef: string;
  route: string;
  method: string;
  statusCode: number;
  summary: string;
}): void {
  const entry: SecurityEventEntry = {
    id: crypto.randomBytes(6).toString('hex'),
    timestamp: new Date().toISOString(),
    event: params.event,
    severity: params.severity,
    clientRef: params.clientRef.slice(0, 16),
    route: params.route.slice(0, 120),
    method: params.method.slice(0, 10),
    statusCode: params.statusCode,
    summary: params.summary.slice(0, 180),
  };

  eventBuffer.unshift(entry);
  if (eventBuffer.length > MAX_EVENTS) {
    eventBuffer.length = MAX_EVENTS;
  }
}

export function listSecurityEvents(limit = 30): SecurityEventEntry[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  return eventBuffer.slice(0, safeLimit);
}
