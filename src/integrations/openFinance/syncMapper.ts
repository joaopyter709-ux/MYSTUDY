import { BANK_INSTITUTIONS } from '../../data/institutions.ts';
import type { AccountType, BankAccount, CreditCard, Transaction, TransactionCategory } from '../../domain/models.ts';
import type { AuthorizedAccountSnapshot, AuthorizedTransactionSnapshot } from './types.ts';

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

function mapPluggyCategory(rawCategory: string | null, isIncome: boolean): TransactionCategory {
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

export function mapPluggyCreditCardToDomain(params: {
  ownerId: string;
  connectorName: string;
  snapshot: AuthorizedAccountSnapshot;
}): CreditCard {
  const { ownerId, connectorName, snapshot } = params;
  const detected = detectInstitutionFromName(`${snapshot.name} ${connectorName}`);
  const used = Number.isFinite(snapshot.balance) ? Math.max(0, Number(snapshot.balance)) : 0;
  return {
    id: toSafeFirestoreId('of', snapshot.externalAccountId),
    ownerId,
    institutionId: detected.institutionId,
    ...(detected.customInstitutionName
      ? { customInstitutionName: detected.customInstitutionName }
      : {}),
    nickname: clip(snapshot.name || `${connectorName} Cartão` || 'Cartão Open Finance', 60),
    creditLimit: 0,
    closingDay: 10,
    dueDay: 17,
    syncedUsedAmount: used,
    syncSource: 'open_finance',
    lastUpdatedAt: snapshot.lastUpdatedAt || new Date().toISOString(),
    notes: clip(`Cartão sincronizado via Pluggy (${connectorName}). Limite deve ser informado manualmente.`, 280),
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
    category: mapPluggyCategory(snapshot.category, isCredit),
    description: clip(snapshot.description || 'Movimentação bancária', 120),
    amount: absAmount,
    date: safeDate,
    createdAt: new Date().toISOString(),
    source: 'open_finance',
  };
}
