import { BANK_INSTITUTIONS } from '../../data/institutions.ts';
import type {
  AccountType,
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  Transaction,
  TransactionCategory,
} from '../../domain/models.ts';
import type { AuthorizedAccountSnapshot, AuthorizedTransactionSnapshot } from './types.ts';
import { clampDay, dueDateForStatement, firstStatementMonth } from '../../utils/financeEngine.ts';
import { suggestTransactionCategory } from '../../utils/categorize.ts';

function toSafeFirestoreId(prefix: string, raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return `${prefix}_${cleaned}`;
}

function clip(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function detectInstitutionFromName(rawName: string): {
  institutionId: string;
  customInstitutionName?: string;
} {
  const lower = normalize(rawName);
  if (lower.includes('nu pagamentos') || lower.includes('nubank')) return { institutionId: 'nubank' };
  if (lower.includes('banco do brasil')) return { institutionId: 'bb' };
  if (lower.includes('gerencianet') || lower.includes('efi')) return { institutionId: 'efi' };
  if (lower.includes('pagseguro') || lower.includes('pagbank')) return { institutionId: 'pagbank' };
  if (lower.includes('viacredi') || lower.includes('ailos')) return { institutionId: 'ailos' };

  for (const bank of BANK_INSTITUTIONS) {
    if (bank.id === 'other') continue;
    const shortNorm = normalize(bank.shortName);
    const fullNorm = normalize(bank.name);
    if (
      (shortNorm.length >= 3 && lower.includes(shortNorm)) ||
      (fullNorm.length >= 3 && lower.includes(fullNorm)) ||
      (bank.id.length >= 3 && lower.includes(bank.id))
    ) {
      return { institutionId: bank.id };
    }
  }

  return {
    institutionId: 'other',
    customInstitutionName: clip(rawName || 'Open Finance', 60),
  };
}

function mapPluggyAccountType(type: string, subtype: string | null): AccountType {
  const t = (type || '').toUpperCase();
  const s = (subtype || '').toUpperCase();
  if (s.includes('SAVING')) return 'savings';
  if (t.includes('INVEST') || s.includes('INVEST')) return 'investment';
  return 'checking';
}

export function isPluggyCreditAccount(type: string, subtype: string | null): boolean {
  const t = (type || '').toUpperCase();
  const s = (subtype || '').toUpperCase();
  return t.includes('CREDIT') || s.includes('CREDIT');
}

function mapPluggyCategory(
  rawCategory: string | null,
  isIncome: boolean,
  description = ''
): TransactionCategory {
  const suggested = suggestTransactionCategory(description, rawCategory, isIncome);
  if (suggested !== 'Outros') return suggested;
  const c = (rawCategory ?? '').toLowerCase();
  if (isIncome) {
    if (c.includes('salary') || c.includes('salário')) return 'Salário';
    if (c.includes('invest') || c.includes('interest') || c.includes('dividend')) return 'Rendimentos';
    if (c.includes('refund') || c.includes('reembolso')) return 'Reembolso';
    return 'Outros';
  }
  if (c.includes('food') || c.includes('grocer') || c.includes('restaurant') || c.includes('aliment')) {
    return 'Alimentação';
  }
  if (c.includes('transport') || c.includes('fuel') || c.includes('uber') || c.includes('taxi')) {
    return 'Transporte';
  }
  if (c.includes('health') || c.includes('pharma') || c.includes('saúde')) return 'Saúde';
  if (c.includes('housing') || c.includes('rent') || c.includes('moradia') || c.includes('utilities')) {
    return 'Moradia';
  }
  if (c.includes('education') || c.includes('educação')) return 'Educação';
  if (c.includes('entertain') || c.includes('leisure') || c.includes('lazer')) return 'Lazer';
  if (c.includes('shop') || c.includes('retail') || c.includes('compras')) return 'Compras';
  if (c.includes('subscrip') || c.includes('telecom') || c.includes('internet')) return 'Assinaturas';
  return 'Outros';
}

export function mapPluggyAccountToDomain(params: {
  ownerId: string;
  connectorName: string;
  snapshot: AuthorizedAccountSnapshot;
}): BankAccount {
  const { ownerId, connectorName, snapshot } = params;
  const detected = detectInstitutionFromName(`${snapshot.name} ${connectorName}`);
  return {
    id: toSafeFirestoreId('of', snapshot.externalAccountId),
    ownerId,
    institutionId: detected.institutionId,
    ...(detected.customInstitutionName
      ? { customInstitutionName: detected.customInstitutionName }
      : {}),
    nickname: clip(snapshot.name || connectorName || 'Conta Open Finance', 60),
    type: mapPluggyAccountType(snapshot.type, snapshot.subtype),
    balance: Number.isFinite(snapshot.balance) ? Number(snapshot.balance) : 0,
    currency: 'BRL',
    includeInNetWorth: true,
    syncSource: 'open_finance',
    lastUpdatedAt: snapshot.lastUpdatedAt || new Date().toISOString(),
    notes: clip(`Sincronizado via Pluggy (${connectorName}).`, 280),
  };
}

function dayFromIsoDate(value: string | null | undefined, fallback: number): number {
  const raw = (value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fallback;
  return clampDay(Number(raw.slice(8, 10)));
}

function isoDateOrUndefined(value: string | null | undefined): string | undefined {
  const raw = (value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
}

function finiteOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function pickDisaggregatedLimits(creditData: AuthorizedAccountSnapshot['creditData']): {
  creditLimit: number | null;
  availableCreditLimit: number | null;
  usedAmount: number | null;
} {
  const lines = creditData?.disaggregatedCreditLimits ?? [];
  const total =
    lines.find((line) => (line.creditLineLimitType ?? '').toUpperCase() === 'LIMITE_CREDITO_TOTAL') ??
    lines[0];
  if (!total) return { creditLimit: null, availableCreditLimit: null, usedAmount: null };
  const customized = finiteOrNull(total.customizedLimitAmount);
  const granted = finiteOrNull(total.limitAmount);
  return {
    creditLimit: customized && customized > 0 ? customized : granted && granted > 0 ? granted : null,
    availableCreditLimit: finiteOrNull(total.availableAmount),
    usedAmount: finiteOrNull(total.usedAmount),
  };
}

export interface ResolvedCreditLimits {
  creditLimit: number;
  availableLimit: number | null;
  usedAmount: number;
}

export function resolveCreditCardLimits(params: {
  balance?: number | null;
  creditLimit?: number | null;
  availableCreditLimit?: number | null;
  usedAmount?: number | null;
  creditData?: AuthorizedAccountSnapshot['creditData'];
}): ResolvedCreditLimits {
  const disaggregated = pickDisaggregatedLimits(params.creditData ?? null);
  const balance = finiteOrNull(params.balance);
  const usedFromBalance = balance === null ? 0 : Math.abs(balance);
  const usedFromParam = finiteOrNull(params.usedAmount);
  let usedAmount = usedFromParam !== null ? Math.abs(usedFromParam) : usedFromBalance;
  if (usedAmount === 0 && disaggregated.usedAmount && disaggregated.usedAmount > 0) {
    usedAmount = Math.abs(disaggregated.usedAmount);
  }

  let creditLimit = finiteOrNull(params.creditLimit ?? params.creditData?.creditLimit);
  if (creditLimit !== null && creditLimit <= 0) creditLimit = null;
  if (creditLimit === null && disaggregated.creditLimit) creditLimit = disaggregated.creditLimit;

  let availableLimit = finiteOrNull(params.availableCreditLimit ?? params.creditData?.availableCreditLimit);
  if (availableLimit === null && disaggregated.availableCreditLimit !== null) {
    availableLimit = disaggregated.availableCreditLimit;
  }

  if ((creditLimit === null || creditLimit <= 0) && availableLimit !== null) {
    creditLimit = Math.max(0, availableLimit) + usedAmount;
  }
  if (availableLimit === null && creditLimit !== null && creditLimit > 0) {
    availableLimit = Math.max(0, creditLimit - usedAmount);
  }

  return {
    creditLimit: creditLimit && creditLimit > 0 ? creditLimit : 0,
    availableLimit: availableLimit === null ? null : Math.max(0, availableLimit),
    usedAmount: Math.max(0, usedAmount),
  };
}

export function resolveCreditLimit(params: {
  creditLimit?: number | null;
  availableCreditLimit?: number | null;
  usedAmount: number;
}): number {
  return resolveCreditCardLimits(params).creditLimit;
}

export function mapPluggyCreditCardToDomain(params: {
  ownerId: string;
  connectorName: string;
  snapshot: AuthorizedAccountSnapshot;
}): CreditCard {
  const { ownerId, connectorName, snapshot } = params;
  const detected = detectInstitutionFromName(`${snapshot.name} ${connectorName}`);
  const creditData = snapshot.creditData ?? null;
  const limits = resolveCreditCardLimits({
    balance: snapshot.balance,
    creditData,
  });
  const syncedDueDate = isoDateOrUndefined(creditData?.balanceDueDate);
  const syncedCloseDate = isoDateOrUndefined(creditData?.balanceCloseDate);
  return {
    id: toSafeFirestoreId('of', snapshot.externalAccountId),
    ownerId,
    institutionId: detected.institutionId,
    ...(detected.customInstitutionName
      ? { customInstitutionName: detected.customInstitutionName }
      : {}),
    nickname: clip(snapshot.name || `${connectorName} Cartão` || 'Cartão Open Finance', 60),
    creditLimit: limits.creditLimit,
    closingDay: dayFromIsoDate(syncedCloseDate, 10),
    dueDay: dayFromIsoDate(syncedDueDate, 17),
    syncedUsedAmount: limits.usedAmount,
    ...(limits.availableLimit !== null ? { syncedAvailableLimit: limits.availableLimit } : {}),
    ...(syncedDueDate ? { syncedDueDate } : {}),
    ...(syncedCloseDate ? { syncedCloseDate } : {}),
    syncSource: 'open_finance',
    lastUpdatedAt: snapshot.lastUpdatedAt || new Date().toISOString(),
    notes: clip(`Cartão sincronizado via Pluggy (${connectorName}).`, 280),
  };
}

export function mapPluggyCreditTransactionToPurchase(params: {
  ownerId: string;
  cardId: string;
  snapshot: AuthorizedTransactionSnapshot;
}): CardPurchase | null {
  const { ownerId, cardId, snapshot } = params;
  const amount = Number(snapshot.amount ?? 0);
  const type = (snapshot.type || '').toUpperCase();
  if (type === 'CREDIT' || amount < 0) return null;
  const absAmount = Math.abs(amount);
  if (!Number.isFinite(absAmount) || absAmount < 0.01) return null;

  const rawDate = (snapshot.date || '').slice(0, 10);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  const installments = Math.min(48, Math.max(1, Math.round(snapshot.installmentCount ?? 1)));

  return {
    id: toSafeFirestoreId('ofbuy', snapshot.externalTransactionId),
    ownerId,
    cardId,
    description: clip(snapshot.description || 'Compra no cartão', 120),
    amount: absAmount,
    installments,
    date: safeDate,
    category: mapPluggyCategory(snapshot.category, false, snapshot.description),
    createdAt: new Date().toISOString(),
  };
}

export function mapPurchaseToInstallment(params: {
  ownerId: string;
  card: CreditCard;
  purchase: CardPurchase;
}): CardInstallment {
  const { ownerId, card, purchase } = params;
  const statementMonth = firstStatementMonth(purchase.date, card.closingDay);
  return {
    id: toSafeFirestoreId('ofinst', purchase.id),
    ownerId,
    purchaseId: purchase.id,
    cardId: card.id,
    installmentNumber: 1,
    installmentCount: purchase.installments,
    amount: purchase.amount,
    statementMonth,
    dueDate: dueDateForStatement(statementMonth, card.closingDay, card.dueDay),
    status: 'pending',
  };
}

export function mapPluggyTransactionToDomain(params: {
  ownerId: string;
  accountId: string;
  snapshot: AuthorizedTransactionSnapshot;
}): Transaction | null {
  const { ownerId, accountId, snapshot } = params;
  const absAmount = Math.abs(Number(snapshot.amount ?? 0));
  if (!Number.isFinite(absAmount) || absAmount < 0.01) return null;

  const isCredit =
    (snapshot.type || '').toUpperCase() === 'CREDIT' ||
    ((snapshot.type || '').toUpperCase() === 'UNKNOWN' && snapshot.amount > 0);

  const rawDate = (snapshot.date || '').slice(0, 10);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  return {
    id: toSafeFirestoreId('oftx', snapshot.externalTransactionId),
    ownerId,
    accountId,
    type: isCredit ? 'income' : 'expense',
    category: mapPluggyCategory(snapshot.category, isCredit, snapshot.description),
    description: clip(snapshot.description || 'Movimentação bancária', 120),
    amount: absAmount,
    date: safeDate,
    createdAt: new Date().toISOString(),
    source: 'open_finance',
  };
}
