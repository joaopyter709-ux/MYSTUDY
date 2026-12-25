import type { CurrencyCode } from '../../domain/models.ts';

export type ConsentStatus =
  | 'not_connected'
  | 'pending_authorization'
  | 'active'
  | 'expired'
  | 'revoked'
  | 'error';

export type OpenFinanceProviderId = 'pluggy' | 'belvo' | 'klavi' | 'direct_bacen';

export interface SupportedInstitutionInfo {
  id: string;
  name: string;
  compeCode: string;
}

export interface OpenFinanceStatusResponse {
  provider: OpenFinanceProviderId;
  configured: boolean;
  authRequired?: boolean;
  authConfigured?: boolean;
  requiredEnvVars: string[];
  supportedInstitutions: SupportedInstitutionInfo[];
  mode: 'provider_ready' | 'awaiting_credentials';
  architectureNote: string;
}

export interface ConnectTokenResponse {
  accessToken?: string;
  connectToken: string;
  provider: OpenFinanceProviderId;
  institutionId: string | null;
  issuedAt: string;
}

export interface AuthorizedDisaggregatedCreditLimit {
  creditLineLimitType: string | null;
  limitAmount: number | null;
  customizedLimitAmount: number | null;
  availableAmount: number | null;
  usedAmount: number | null;
}

export interface AuthorizedCreditData {
  creditLimit: number | null;
  availableCreditLimit: number | null;
  balanceCloseDate: string | null;
  balanceDueDate: string | null;
  brand: string | null;
  disaggregatedCreditLimits?: AuthorizedDisaggregatedCreditLimit[];
}

export interface AuthorizedAccountSnapshot {
  externalAccountId: string;
  itemId: string;
  name: string;
  type: string;
  subtype: string | null;
  balance: number;
  currency: CurrencyCode | string;
  lastUpdatedAt: string;
  creditData?: AuthorizedCreditData | null;
}

export interface AuthorizedTransactionSnapshot {
  externalTransactionId: string;
  externalAccountId: string;
  description: string;
  amount: number;
  date: string;
  type: string;
  category: string | null;
  installmentCount?: number | null;
  installmentNumber?: number | null;
}

export interface AuthorizedCreditBillSnapshot {
  id: string;
  dueDate: string;
  billClosingDate: string | null;
  totalAmount: number;
  minimumPaymentAmount: number | null;
}

export interface OpenFinanceConnectionRecord {
  itemId: string;
  ownerId: string;
  institutionId: string;
  provider: OpenFinanceProviderId;
  status: ConsentStatus;
  consentExpiresAt: string | null;
  lastSyncedAt: string | null;
  authorizedAccountIds: string[];
}

export interface ProviderComparisonEntry {
  id: OpenFinanceProviderId;
  name: string;
  recommendedForPersonal: boolean;
  audience: string;
  pricing: string;
  requiresCnpj: boolean;
  sandboxInfo: string;
  limitations: string;
  bankCoverage: {
    santander: boolean;
    nubank: boolean;
    caixa: boolean;
    inter: boolean;
    itau: boolean;
    bb: boolean;
    mercadopago: boolean;
  };
}
