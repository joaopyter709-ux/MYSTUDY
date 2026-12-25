import type {
  AuthorizedAccountSnapshot,
  AuthorizedCreditBillSnapshot,
  AuthorizedTransactionSnapshot,
  ConnectTokenResponse,
  OpenFinanceStatusResponse,
} from './types.ts';

export class OpenFinanceClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'OpenFinanceClientError';
    this.code = code;
    this.status = status;
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as
    | (T & { code?: string; message?: string })
    | null;

  if (!response.ok) {
    throw new OpenFinanceClientError(
      data?.code ?? 'REQUEST_FAILED',
      data?.message ?? 'Não foi possível concluir a comunicação com o servidor.',
      response.status
    );
  }

  if (!data) {
    throw new OpenFinanceClientError('EMPTY_RESPONSE', 'Resposta vazia do servidor.', response.status);
  }

  return data;
}

function buildHeaders(idToken?: string | null, includeJson = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  return headers;
}

/**
 * Browser client for MYBALANCE's own backend Open Finance proxy (/api/open-finance/*).
 * Never stores provider secrets, API keys, or bank credentials in the browser.
 * Private calls pass the Firebase Auth ID token in the Authorization Bearer header.
 */
export async function fetchOpenFinanceStatus(): Promise<OpenFinanceStatusResponse> {
  const response = await fetch('/api/open-finance/status', {
    method: 'GET',
    headers: buildHeaders(null, false),
  });
  return parseJsonOrThrow<OpenFinanceStatusResponse>(response);
}

export async function requestConnectToken(params: {
  institutionId?: string;
  itemId?: string;
  idToken: string;
  oauthRedirectUri?: string;
}): Promise<ConnectTokenResponse> {
  const response = await fetch('/api/open-finance/connect-token', {
    method: 'POST',
    headers: buildHeaders(params.idToken, true),
    body: JSON.stringify({
      institutionId: params.institutionId,
      itemId: params.itemId,
      oauthRedirectUri: params.oauthRedirectUri,
    }),
  });
  return parseJsonOrThrow<ConnectTokenResponse>(response);
}

export interface AuthorizedItemInfo {
  itemId: string;
  connectorId: number | null;
  connectorName: string;
  status: string | null;
  executionStatus: string | null;
  consentExpiresAt: string | null;
  lastUpdatedAt: string;
}

export async function fetchAuthorizedItem(
  itemId: string,
  idToken: string
): Promise<AuthorizedItemInfo> {
  const response = await fetch(
    `/api/open-finance/items/${encodeURIComponent(itemId)}`,
    { headers: buildHeaders(idToken, false) }
  );
  return parseJsonOrThrow<AuthorizedItemInfo>(response);
}

export async function fetchAuthorizedAccounts(
  itemId: string,
  idToken: string
): Promise<{
  itemId: string;
  fetchedAt: string;
  accounts: AuthorizedAccountSnapshot[];
}> {
  const response = await fetch(
    `/api/open-finance/items/${encodeURIComponent(itemId)}/accounts`,
    { headers: buildHeaders(idToken, false) }
  );
  return parseJsonOrThrow(response);
}

export async function fetchAuthorizedTransactions(params: {
  itemId: string;
  accountId: string;
  from?: string;
  to?: string;
  idToken: string;
}): Promise<{
  itemId: string;
  accountId: string;
  fetchedAt: string;
  transactions: AuthorizedTransactionSnapshot[];
}> {
  const query = new URLSearchParams({ accountId: params.accountId });
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);

  const response = await fetch(
    `/api/open-finance/items/${encodeURIComponent(params.itemId)}/transactions?${query.toString()}`,
    { headers: buildHeaders(params.idToken, false) }
  );
  return parseJsonOrThrow(response);
}

export async function fetchAuthorizedCreditBills(params: {
  itemId: string;
  accountId: string;
  idToken: string;
}): Promise<{
  itemId: string;
  accountId: string;
  fetchedAt: string;
  bills: AuthorizedCreditBillSnapshot[];
}> {
  const query = new URLSearchParams({ accountId: params.accountId });
  const response = await fetch(
    `/api/open-finance/items/${encodeURIComponent(params.itemId)}/bills?${query.toString()}`,
    { headers: buildHeaders(params.idToken, false) }
  );
  return parseJsonOrThrow(response);
}

export async function revokeOpenFinanceConnection(
  itemId: string,
  idToken: string
): Promise<{
  itemId: string;
  status: 'revoked';
  revokedAt: string;
}> {
  const response = await fetch(
    `/api/open-finance/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE', headers: buildHeaders(idToken, false) }
  );
  return parseJsonOrThrow(response);
}
