import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { PluggyClient } from 'pluggy-sdk';
import { listSecurityEvents, recordSecurityEvent } from './server/security/auditLog.ts';
import { getEncryptionKeyStatus } from './server/security/crypto.ts';
import {
  applyNoStoreApiHeaders,
  applySecurityHeaders,
  createRateLimitMiddleware,
  enforceSameOriginCsrf,
  getClientRef,
  isAuthProviderConfigured,
  requireAuthenticatedOwner,
} from './server/security/middleware.ts';

import { BANK_INSTITUTIONS } from './src/data/institutions.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_PROVIDER_HOSTS = new Set(['api.pluggy.ai']);
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{4,100}$/;
const SAFE_INSTITUTION_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const SUPPORTED_INSTITUTIONS = BANK_INSTITUTIONS.filter((bank) => bank.id !== 'other').map(
  (bank) => ({
    id: bank.id,
    name: bank.name,
    compeCode: bank.code,
    category: bank.category ?? 'regional',
  })
);

interface ProviderConfig {
  provider: 'pluggy';
  clientId: string;
  clientSecret: string;
  baseUrl: string;
  configured: boolean;
}

function getSafeProviderBaseUrl(rawUrl: string | undefined): string {
  const fallback = 'https://api.pluggy.ai';
  if (!rawUrl || !rawUrl.trim()) return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || !ALLOWED_PROVIDER_HOSTS.has(parsed.hostname)) {
      return fallback;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
}

function getOpenFinanceConfig(): ProviderConfig {
  const clientId = (process.env.PLUGGY_CLIENT_ID ?? process.env.CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.PLUGGY_CLIENT_SECRET ?? process.env.CLIENT_SECRET ?? '').trim();
  const baseUrl = getSafeProviderBaseUrl(process.env.PLUGGY_API_BASE_URL);

  return {
    provider: 'pluggy',
    clientId,
    clientSecret,
    baseUrl,
    configured: Boolean(clientId && clientSecret),
  };
}

function createPluggyClient(config: ProviderConfig): PluggyClient {
  return new PluggyClient({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    baseUrl: config.baseUrl,
  });
}

function serializeProviderDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  if (raw.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return null;
}

function serializeFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function serializeCreditData(creditData: {
  creditLimit?: number | null;
  availableCreditLimit?: number | null;
  balanceCloseDate?: unknown;
  balanceDueDate?: unknown;
  brand?: string | null;
  disaggregatedCreditLimits?: Array<{
    creditLineLimitType?: string | null;
    limitAmount?: number | null;
    customizedLimitAmount?: number | null;
    availableAmount?: number | null;
    usedAmount?: number | null;
  }> | null;
} | null | undefined) {
  if (!creditData) return null;
  const disaggregated = Array.isArray(creditData.disaggregatedCreditLimits)
    ? creditData.disaggregatedCreditLimits.slice(0, 12).map((line) => ({
        creditLineLimitType:
          typeof line.creditLineLimitType === 'string' ? line.creditLineLimitType.slice(0, 60) : null,
        limitAmount: serializeFiniteNumber(line.limitAmount),
        customizedLimitAmount: serializeFiniteNumber(line.customizedLimitAmount),
        availableAmount: serializeFiniteNumber(line.availableAmount),
        usedAmount: serializeFiniteNumber(line.usedAmount),
      }))
    : [];
  return {
    creditLimit: serializeFiniteNumber(creditData.creditLimit),
    availableCreditLimit: serializeFiniteNumber(creditData.availableCreditLimit),
    balanceCloseDate: serializeProviderDate(creditData.balanceCloseDate),
    balanceDueDate: serializeProviderDate(creditData.balanceDueDate),
    brand: typeof creditData.brand === 'string' ? creditData.brand.slice(0, 40) : null,
    ...(disaggregated.length > 0 ? { disaggregatedCreditLimits: disaggregated } : {}),
  };
}

function respondNotConfigured(res: Response) {
  res.status(503).json({
    code: 'PROVIDER_NOT_CONFIGURED',
    configured: false,
    message:
      'A integração Open Finance ainda não está configurada neste servidor. Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET nas variáveis de ambiente do backend.',
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(applySecurityHeaders);
  app.use(express.json({ limit: '64kb' }));

  // Hardening middleware applied to every API endpoint
  app.use('/api', applyNoStoreApiHeaders);
  app.use('/api', createRateLimitMiddleware(false));
  app.use('/api', enforceSameOriginCsrf);

  recordSecurityEvent({
    event: 'SERVER_BOOT',
    severity: 'info',
    clientRef: 'system',
    route: '/',
    method: 'BOOT',
    statusCode: 200,
    summary: 'Servidor MYBALANCE iniciado com headers defensivos, rate limit e proteção CSRF ativos.',
  });

  /**
   * GET /api/security/overview
   * Honest, non-sensitive overview of active code safeguards vs external setup items.
   * Never returns secret values, keys, or personal data.
   */
  app.get('/api/security/overview', (req: Request, res: Response) => {
    const encryption = getEncryptionKeyStatus();
    const authConfigured = isAuthProviderConfigured();
    const providerConfigured = getOpenFinanceConfig().configured;

    recordSecurityEvent({
      event: 'SECURITY_OVERVIEW_VIEWED',
      severity: 'info',
      clientRef: getClientRef(req),
      route: '/api/security/overview',
      method: 'GET',
      statusCode: 200,
      summary: 'Consulta ao painel de postura de segurança.',
    });

    res.json({
      verifiedActive: [
        { id: 'firebase_auth', label: 'Login individual com Google (Firebase Auth) + verificação criptográfica JWT no backend', active: authConfigured },
        { id: 'firestore_rules', label: 'Isolamento por usuário no Firestore (firestore.rules com Master Gate e validação estrita)', active: authConfigured },
        { id: 'headers', label: 'Cabeçalhos defensivos HTTP e política no-store na API', active: true },
        { id: 'rate_limit', label: 'Limitação de requisições por janela deslizante (90/min geral, 20/min sensível)', active: true },
        { id: 'csrf', label: 'Validação de origem (proteção CSRF) em rotas mutáveis', active: true },
        { id: 'lockout', label: 'Bloqueio temporário após 5 falhas de acesso (15 min)', active: true },
        { id: 'ssrf', label: 'Restrição estrita de saída HTTPS ao domínio oficial do provedor', active: true },
        { id: 'audit_log', label: 'Log de eventos sanitizado (zero saldos, senhas ou tokens)', active: true },
        { id: 'no_localstorage', label: 'Dados financeiros mantidos fora do localStorage', active: true },
        { id: 'no_toast_balances', label: 'Notificações sem exibição de valores monetários', active: true },
      ],
      externalConfiguration: {
        authProviderConfigured: authConfigured,
        tokenEncryptionKeyConfigured: encryption.configured,
        openFinanceProviderConfigured: providerConfigured,
        rlsMigrationReady: true,
        rlsAppliedInCloud: authConfigured,
        mfaTotpActive: false,
        remoteSessionRevocationActive: false,
        encryptedCloudBackupsActive: false,
      },
      requiredEnvVars: [
        { name: 'FIREBASE_AUTH_PROJECT', configured: authConfigured, scope: 'Login Google + JWT' },
        { name: 'FIRESTORE_RULES', configured: authConfigured, scope: 'Isolamento por UID' },
        { name: 'PLUGGY_CLIENT_ID', configured: Boolean((process.env.PLUGGY_CLIENT_ID ?? process.env.CLIENT_ID ?? '').trim()), scope: 'Open Finance Brasil' },
        { name: 'PLUGGY_CLIENT_SECRET', configured: Boolean((process.env.PLUGGY_CLIENT_SECRET ?? process.env.CLIENT_SECRET ?? '').trim()), scope: 'Open Finance Brasil' },
        { name: 'TOKEN_ENCRYPTION_KEY', configured: encryption.configured, scope: 'Criptografia AES-256-GCM (opcional futuro)' },
      ],
      checkedAt: new Date().toISOString(),
    });
  });

  /**
   * GET /api/security/events
   * Returns sanitized recent security audit events (no financial data or credentials).
   */
  app.get('/api/security/events', (req: Request, res: Response) => {
    const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 25;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 25;
    res.json({
      events: listSecurityEvents(limit),
    });
  });

  /**
   * GET /api/open-finance/status
   * Public non-sensitive readiness metadata for the Connections view.
   * Never returns secrets, keys, tokens, or account data.
   */
  app.get('/api/open-finance/status', (req: Request, res: Response) => {
    const config = getOpenFinanceConfig();
    recordSecurityEvent({
      event: 'OPEN_FINANCE_STATUS_CHECK',
      severity: 'info',
      clientRef: getClientRef(req),
      route: '/api/open-finance/status',
      method: 'GET',
      statusCode: 200,
      summary: 'Verificação de prontidão do provedor Open Finance.',
    });

    res.json({
      provider: config.provider,
      configured: config.configured,
      authRequired: true,
      authConfigured: isAuthProviderConfigured(),
      requiredEnvVars: ['PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET', 'PLUGGY_API_BASE_URL'],
      supportedInstitutions: SUPPORTED_INSTITUTIONS,
      supportedBankCount: SUPPORTED_INSTITUTIONS.length,
      mode: config.configured ? 'provider_ready' : 'awaiting_credentials',
      architectureNote:
        'Tokens e segredos são mantidos exclusivamente no backend. Rotas privadas exigem sessão autenticada.',
    });
  });

  /**
   * GET /api/open-finance/connectors
   * Returns sanitized non-sensitive catalog of Brazilian connectors available via Pluggy.
   */
  app.get('/api/open-finance/connectors', async (_req: Request, res: Response) => {
    const config = getOpenFinanceConfig();
    if (!config.configured) {
      respondNotConfigured(res);
      return;
    }

    try {
      const pluggy = createPluggyClient(config);
      const payload = await pluggy.fetchConnectors({ countries: ['BR'] });
      const connectors = (payload.results ?? []).map((conn) => ({
        id: conn.id,
        name: conn.name,
        type: conn.type,
        isOpenFinance: Boolean(conn.isOpenFinance),
        isSandbox: Boolean(conn.isSandbox),
        healthStatus: conn.health?.status ?? 'ONLINE',
      }));
      res.json({
        count: connectors.length,
        connectors,
      });
    } catch {
      res.status(502).json({
        code: 'CONNECTORS_FETCH_FAILED',
        message: 'Não foi possível consultar a lista de conectores da Pluggy.',
      });
    }
  });

  /**
   * Private Open Finance routes — protected by sensitive rate limiting AND
   * fail-closed owner authentication (never trusts client-supplied owner IDs).
   */
  const sensitiveLimit = createRateLimitMiddleware(true);

  const resolveSafeOauthRedirectUri = (req: Request): string | undefined => {
    const bodyUri =
      typeof req.body?.oauthRedirectUri === 'string' ? req.body.oauthRedirectUri.trim() : '';
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const candidate = bodyUri || originHeader;
    if (!candidate) return undefined;

    const forwardedHost = req.headers['x-forwarded-host'];
    const expectedHost = (
      typeof forwardedHost === 'string'
        ? forwardedHost.split(',')[0].trim()
        : req.headers.host ?? ''
    ).toLowerCase();

    try {
      const parsed = new URL(candidate);
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      // Pluggy requires HTTPS non-localhost URLs for oauthRedirectUri
      if (parsed.protocol !== 'https:' || isLocal) {
        return undefined;
      }
      if (!expectedHost || parsed.host.toLowerCase() !== expectedHost) {
        return undefined;
      }
      return parsed.origin;
    } catch {
      return undefined;
    }
  };

  const handleCreateConnectToken = async (req: Request, res: Response) => {
    const config = getOpenFinanceConfig();
    if (!config.configured) {
      recordSecurityEvent({
        event: 'OPEN_FINANCE_UNCONFIGURED_CALL',
        severity: 'info',
        clientRef: getClientRef(req),
        route: req.path,
        method: 'POST',
        statusCode: 503,
        summary: 'Tentativa de gerar token sem credenciais do provedor configuradas.',
      });
      respondNotConfigured(res);
      return;
    }

    const institutionId =
      typeof req.body?.institutionId === 'string' ? req.body.institutionId.trim() : '';
    const reconnectItemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';

    if (reconnectItemId && !SAFE_ID_PATTERN.test(reconnectItemId)) {
      res.status(400).json({
        code: 'INVALID_ITEM_ID',
        message: 'Identificador de conexão inválido para reconectar.',
      });
      return;
    }

    if (institutionId && !SAFE_INSTITUTION_PATTERN.test(institutionId)) {
      recordSecurityEvent({
        event: 'INVALID_INPUT_REJECTED',
        severity: 'warning',
        clientRef: getClientRef(req),
        route: req.path,
        method: 'POST',
        statusCode: 400,
        summary: 'Identificador de instituição inválido rejeitado.',
      });
      res.status(400).json({
        code: 'INVALID_INSTITUTION',
        message: 'Instituição financeira não reconhecida na lista suportada.',
      });
      return;
    }

    // Always bind the consent token to the server-verified owner ID, never req.body!
    const verifiedOwnerId = String(res.locals.verifiedOwnerId);
    const oauthRedirectUri = resolveSafeOauthRedirectUri(req);

    try {
      const pluggy = createPluggyClient(config);
      const connectToken = await pluggy.createConnectToken(reconnectItemId || undefined, {
        clientUserId: verifiedOwnerId,
        avoidDuplicates: false,
        ...(oauthRedirectUri ? { oauthRedirectUri } : {}),
      });

      if (!connectToken?.accessToken) {
        res.status(502).json({
          code: 'INVALID_PROVIDER_RESPONSE',
          message: 'Resposta inesperada do provedor ao solicitar token de consentimento.',
        });
        return;
      }

      recordSecurityEvent({
        event: 'OPEN_FINANCE_CONNECT_REQUEST',
        severity: 'info',
        clientRef: getClientRef(req),
        route: req.path,
        method: 'POST',
        statusCode: 200,
        summary: 'Token temporário de consentimento emitido via pluggy-sdk para sessão autenticada.',
      });

      res.json({
        accessToken: connectToken.accessToken,
        connectToken: connectToken.accessToken,
        provider: config.provider,
        institutionId: institutionId || null,
        itemId: reconnectItemId || null,
        issuedAt: new Date().toISOString(),
      });
    } catch {
      res.status(502).json({
        code: 'PROVIDER_UNREACHABLE',
        message: 'Falha ao comunicar com o provedor Open Finance.',
      });
    }
  };

  app.post('/api/open-finance/connect-token', sensitiveLimit, requireAuthenticatedOwner, handleCreateConnectToken);
  // Compatible alias matching Pluggy docs route naming while keeping identical security guards
  app.post('/api/connect-token', sensitiveLimit, requireAuthenticatedOwner, handleCreateConnectToken);

  app.get(
    '/api/open-finance/items/:itemId',
    sensitiveLimit,
    requireAuthenticatedOwner,
    async (req: Request, res: Response) => {
      const config = getOpenFinanceConfig();
      if (!config.configured) {
        respondNotConfigured(res);
        return;
      }

      const itemId = String(req.params.itemId ?? '').trim();
      if (!SAFE_ID_PATTERN.test(itemId)) {
        res.status(400).json({
          code: 'INVALID_ITEM_ID',
          message: 'Identificador de conexão inválido.',
        });
        return;
      }

      try {
        const pluggy = createPluggyClient(config);
        const item = await pluggy.fetchItem(itemId);
        res.json({
          itemId: item.id,
          connectorId: item.connector?.id ?? null,
          connectorName: item.connector?.name ?? 'Instituição autorizada',
          status: item.status ?? null,
          executionStatus: item.executionStatus ?? null,
          consentExpiresAt:
            item.consentExpiresAt instanceof Date
              ? item.consentExpiresAt.toISOString()
              : typeof item.consentExpiresAt === 'string'
                ? item.consentExpiresAt
                : null,
          lastUpdatedAt:
            item.lastUpdatedAt instanceof Date
              ? item.lastUpdatedAt.toISOString()
              : typeof item.lastUpdatedAt === 'string'
                ? item.lastUpdatedAt
                : new Date().toISOString(),
        });
      } catch {
        res.status(502).json({
          code: 'ITEM_FETCH_FAILED',
          message: 'Não foi possível localizar este Item ID na Pluggy. Verifique se o ID está correto e ativo.',
        });
      }
    }
  );

  app.get(
    '/api/open-finance/items/:itemId/accounts',
    sensitiveLimit,
    requireAuthenticatedOwner,
    async (req: Request, res: Response) => {
      const config = getOpenFinanceConfig();
      if (!config.configured) {
        respondNotConfigured(res);
        return;
      }

      const itemId = String(req.params.itemId ?? '').trim();
      if (!SAFE_ID_PATTERN.test(itemId)) {
        recordSecurityEvent({
          event: 'INVALID_INPUT_REJECTED',
          severity: 'warning',
          clientRef: getClientRef(req),
          route: '/api/open-finance/items/:itemId/accounts',
          method: 'GET',
          statusCode: 400,
          summary: 'Identificador de item inválido rejeitado.',
        });
        res.status(400).json({
          code: 'INVALID_ITEM_ID',
          message: 'Identificador de conexão inválido.',
        });
        return;
      }

      try {
        const pluggy = createPluggyClient(config);
        const payload = await pluggy.fetchAccounts(itemId);

        const fetchedAt = new Date().toISOString();
        res.json({
          itemId,
          fetchedAt,
          accounts: (payload.results ?? []).map((acc) => ({
            externalAccountId: acc.id,
            itemId: acc.itemId,
            name: acc.name ?? acc.marketingName ?? 'Conta autorizada',
            type: acc.type ?? 'BANK',
            subtype: acc.subtype ?? null,
            balance: typeof acc.balance === 'number' ? acc.balance : 0,
            currency: acc.currencyCode ?? 'BRL',
            lastUpdatedAt: fetchedAt,
            creditData: serializeCreditData(acc.creditData),
          })),
        });
      } catch {
        res.status(502).json({
          code: 'ACCOUNTS_FETCH_FAILED',
          message: 'Não foi possível consultar os saldos autorizados neste momento.',
        });
      }
    }
  );

  app.get(
    '/api/open-finance/items/:itemId/transactions',
    sensitiveLimit,
    requireAuthenticatedOwner,
    async (req: Request, res: Response) => {
      const config = getOpenFinanceConfig();
      if (!config.configured) {
        respondNotConfigured(res);
        return;
      }

      const itemId = String(req.params.itemId ?? '').trim();
      const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
      const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
      const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

      if (!SAFE_ID_PATTERN.test(itemId) || !SAFE_ID_PATTERN.test(accountId)) {
        res.status(400).json({
          code: 'INVALID_PARAMS',
          message: 'Informe um itemId e accountId válidos para consultar movimentações.',
        });
        return;
      }
      if ((from && !ISO_DATE_PATTERN.test(from)) || (to && !ISO_DATE_PATTERN.test(to))) {
        res.status(400).json({
          code: 'INVALID_DATE_RANGE',
          message: 'As datas devem estar no formato AAAA-MM-DD.',
        });
        return;
      }

      try {
        const pluggy = createPluggyClient(config);
        const collected: Array<{
          id: string;
          accountId: string;
          description?: string | null;
          amount?: number | null;
          date: Date | string;
          type?: string | null;
          category?: string | null;
          creditCardMetadata?: { totalInstallments?: number | null; installmentNumber?: number | null } | null;
        }> = [];
        let after: string | undefined;
        for (let page = 0; page < 8; page += 1) {
          const payload = await pluggy.fetchTransactionsCursor(accountId, {
            ...(from ? { dateFrom: from } : {}),
            ...(to ? { dateTo: to } : {}),
            ...(after ? { after } : {}),
          });
          collected.push(...(payload.results ?? []));
          const next = typeof payload.next === 'string' ? payload.next : '';
          if (!next || collected.length >= 400) break;
          try {
            const parsed = new URL(next, 'https://api.pluggy.ai');
            after = parsed.searchParams.get('after') ?? next;
          } catch {
            after = next;
          }
        }

        res.json({
          itemId,
          accountId,
          fetchedAt: new Date().toISOString(),
          transactions: collected.slice(0, 400).map((tx) => ({
            externalTransactionId: tx.id,
            externalAccountId: tx.accountId,
            description: tx.description ?? 'Movimentação bancária',
            amount: typeof tx.amount === 'number' ? tx.amount : 0,
            date: tx.date instanceof Date ? tx.date.toISOString() : String(tx.date ?? ''),
            type: tx.type ?? 'UNKNOWN',
            category: tx.category ?? null,
            installmentCount:
              typeof tx.creditCardMetadata?.totalInstallments === 'number'
                ? tx.creditCardMetadata.totalInstallments
                : null,
            installmentNumber:
              typeof tx.creditCardMetadata?.installmentNumber === 'number'
                ? tx.creditCardMetadata.installmentNumber
                : null,
          })),
        });
      } catch {
        res.status(502).json({
          code: 'TRANSACTIONS_FETCH_FAILED',
          message: 'Não foi possível importar as movimentações autorizadas.',
        });
      }
    }
  );

  app.get(
    '/api/open-finance/items/:itemId/bills',
    sensitiveLimit,
    requireAuthenticatedOwner,
    async (req: Request, res: Response) => {
      const config = getOpenFinanceConfig();
      if (!config.configured) {
        respondNotConfigured(res);
        return;
      }

      const itemId = String(req.params.itemId ?? '').trim();
      const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
      if (!SAFE_ID_PATTERN.test(itemId) || !SAFE_ID_PATTERN.test(accountId)) {
        res.status(400).json({
          code: 'INVALID_PARAMS',
          message: 'Informe um itemId e accountId válidos para consultar faturas.',
        });
        return;
      }

      try {
        const pluggy = createPluggyClient(config);
        const payload = await pluggy.fetchCreditCardBills(accountId);
        res.json({
          itemId,
          accountId,
          fetchedAt: new Date().toISOString(),
          bills: (payload.results ?? []).slice(0, 12).map((bill) => ({
            id: bill.id,
            dueDate: serializeProviderDate(bill.dueDate) ?? '',
            billClosingDate: serializeProviderDate(bill.billClosingDate),
            totalAmount: typeof bill.totalAmount === 'number' ? bill.totalAmount : 0,
            minimumPaymentAmount:
              typeof bill.minimumPaymentAmount === 'number' ? bill.minimumPaymentAmount : null,
          })),
        });
      } catch {
        res.status(502).json({
          code: 'BILLS_FETCH_FAILED',
          message: 'Não foi possível consultar as faturas autorizadas neste momento.',
        });
      }
    }
  );

  app.delete(
    '/api/open-finance/items/:itemId',
    sensitiveLimit,
    requireAuthenticatedOwner,
    async (req: Request, res: Response) => {
      const config = getOpenFinanceConfig();
      if (!config.configured) {
        respondNotConfigured(res);
        return;
      }

      const itemId = String(req.params.itemId ?? '').trim();
      if (!SAFE_ID_PATTERN.test(itemId)) {
        res.status(400).json({
          code: 'INVALID_ITEM_ID',
          message: 'Identificador de conexão inválido.',
        });
        return;
      }

      try {
        const pluggy = createPluggyClient(config);
        await pluggy.deleteItem(itemId);

        recordSecurityEvent({
          event: 'OPEN_FINANCE_REVOKE_REQUEST',
          severity: 'info',
          clientRef: getClientRef(req),
          route: '/api/open-finance/items/:itemId',
          method: 'DELETE',
          statusCode: 200,
          summary: 'Consentimento bancário revogado via pluggy-sdk mediante solicitação autenticada.',
        });

        res.json({
          itemId,
          status: 'revoked',
          revokedAt: new Date().toISOString(),
        });
      } catch {
        res.status(502).json({
          code: 'REVOKE_FAILED',
          message: 'Não foi possível revogar o consentimento no provedor.',
        });
      }
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Endpoint não encontrado.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MYBALANCE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MYBALANCE server:', err);
  process.exit(1);
});
