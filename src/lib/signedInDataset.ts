import type {
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  FinanceDataset,
  HistoricalSnapshot,
  PayableBill,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from '../domain/models.ts';
import { buildInitialMockDataset } from '../data/mockRepository.ts';
import { recategorizeOpenFinanceTransactions } from '../utils/categorize.ts';

export const DEMO_OWNER_ID = 'owner_personal_demo';
export const SIGNED_IN_SCHEMA_VERSION = 2;

const DEMO_ACCOUNT_IDS = new Set(buildInitialMockDataset().accounts.map((account) => account.id));
const DEMO_CARD_IDS = new Set((buildInitialMockDataset().creditCards ?? []).map((card) => card.id));

export function emptySignedInPreferences(displayName = 'Titular'): UserPreferences {
  return {
    displayName: displayName.trim() || 'Titular',
    hideBalances: false,
    currency: 'BRL',
    defaultPeriod: '6m',
  };
}

export function emptySignedInDataset(
  ownerId: string,
  displayName = 'Titular',
  preferences?: UserPreferences
): FinanceDataset {
  return {
    ownerId,
    accounts: [],
    transactions: [],
    savingsGoals: [],
    bills: [],
    creditCards: [],
    cardPurchases: [],
    cardInstallments: [],
    history: [],
    preferences: preferences ?? emptySignedInPreferences(displayName),
    schemaVersion: SIGNED_IN_SCHEMA_VERSION,
  };
}

export function isDemoFinanceDataset(dataset: FinanceDataset): boolean {
  if (dataset.ownerId === DEMO_OWNER_ID) return true;
  if (dataset.accounts.some((account) => DEMO_ACCOUNT_IDS.has(account.id))) return true;
  if ((dataset.creditCards ?? []).some((card) => DEMO_CARD_IDS.has(card.id))) return true;
  return false;
}

export function datasetForSignedInUser(dataset: FinanceDataset, ownerId: string): FinanceDataset {
  if (isDemoFinanceDataset(dataset) || dataset.ownerId !== ownerId) {
    return emptySignedInDataset(ownerId, dataset.preferences.displayName, {
      ...dataset.preferences,
      displayName: dataset.preferences.displayName || 'Titular',
    });
  }
  return dataset;
}

export function isLegacyOpenFinanceCreditAccount(account: BankAccount): boolean {
  return account.syncSource === 'open_finance' && account.type === 'wallet';
}

export function legacyAccountToCreditCard(account: BankAccount): CreditCard {
  return {
    id: account.id,
    ownerId: account.ownerId,
    institutionId: account.institutionId,
    ...(account.customInstitutionName ? { customInstitutionName: account.customInstitutionName } : {}),
    nickname: account.nickname,
    creditLimit: 0,
    closingDay: 10,
    dueDay: 17,
    syncedUsedAmount: Math.max(0, Number(account.balance) || 0),
    syncSource: 'open_finance',
    lastUpdatedAt: account.lastUpdatedAt,
    ...(account.notes ? { notes: account.notes } : {}),
  };
}

/**
 * Before the credit-card split, Pluggy CREDIT products were stored as Open Finance
 * wallet accounts. Promote those records so connected cards reappear automatically.
 */
export function promoteLegacyOpenFinanceCreditAccounts(dataset: FinanceDataset): FinanceDataset {
  const cards = [...(dataset.creditCards ?? [])];
  const cardIds = new Set(cards.map((card) => card.id));
  const accounts: BankAccount[] = [];

  for (const account of dataset.accounts) {
    if (cardIds.has(account.id)) {
      continue;
    }
    if (isLegacyOpenFinanceCreditAccount(account)) {
      cards.push(legacyAccountToCreditCard(account));
      cardIds.add(account.id);
      continue;
    }
    accounts.push(account);
  }

  return {
    ...dataset,
    accounts,
    creditCards: cards,
    cardPurchases: dataset.cardPurchases ?? [],
    cardInstallments: dataset.cardInstallments ?? [],
    bills: dataset.bills ?? [],
  };
}

export function preserveAccountAppearance(
  existing: BankAccount | undefined,
  incoming: BankAccount
): BankAccount {
  if (!existing) return incoming;
  return {
    ...incoming,
    nickname: existing.nickname || incoming.nickname,
    institutionId: existing.institutionId || incoming.institutionId,
    ...(existing.customInstitutionName || incoming.customInstitutionName
      ? { customInstitutionName: existing.customInstitutionName ?? incoming.customInstitutionName }
      : {}),
    includeInNetWorth: existing.includeInNetWorth,
    ...(existing.notes || incoming.notes ? { notes: existing.notes ?? incoming.notes } : {}),
    type: existing.syncSource === 'manual' ? existing.type : incoming.type,
  };
}

export function preserveCreditCardAppearance(
  existing: CreditCard | undefined,
  incoming: CreditCard
): CreditCard {
  if (!existing) return incoming;
  return {
    ...existing,
    ...incoming,
    nickname: existing.nickname || incoming.nickname,
    institutionId: existing.institutionId || incoming.institutionId,
    ...(existing.customInstitutionName || incoming.customInstitutionName
      ? { customInstitutionName: existing.customInstitutionName ?? incoming.customInstitutionName }
      : {}),
    creditLimit: incoming.creditLimit > 0 ? incoming.creditLimit : existing.creditLimit,
    closingDay: incoming.syncedCloseDate ? incoming.closingDay : incoming.closingDay || existing.closingDay,
    dueDay: incoming.syncedDueDate ? incoming.dueDay : incoming.dueDay || existing.dueDay,
    paymentAccountId: existing.paymentAccountId ?? incoming.paymentAccountId,
    ...(typeof incoming.syncedAvailableLimit === 'number'
      ? { syncedAvailableLimit: incoming.syncedAvailableLimit }
      : typeof existing.syncedAvailableLimit === 'number'
        ? { syncedAvailableLimit: existing.syncedAvailableLimit }
        : {}),
    ...(incoming.syncedDueDate || existing.syncedDueDate
      ? { syncedDueDate: incoming.syncedDueDate ?? existing.syncedDueDate }
      : {}),
    ...(incoming.syncedCloseDate || existing.syncedCloseDate
      ? { syncedCloseDate: incoming.syncedCloseDate ?? existing.syncedCloseDate }
      : {}),
    ...(typeof incoming.syncedBillAmount === 'number'
      ? { syncedBillAmount: incoming.syncedBillAmount }
      : typeof existing.syncedBillAmount === 'number'
        ? { syncedBillAmount: existing.syncedBillAmount }
        : {}),
    ...(typeof incoming.syncedUsedAmount === 'number'
      ? { syncedUsedAmount: incoming.syncedUsedAmount }
      : typeof existing.syncedUsedAmount === 'number'
        ? { syncedUsedAmount: existing.syncedUsedAmount }
        : {}),
    ...(existing.notes || incoming.notes ? { notes: existing.notes ?? incoming.notes } : {}),
  };
}

export interface SignedInCollectionBundle {
  ownerId: string;
  demoSeeded: boolean;
  preferences: UserPreferences;
  accounts: BankAccount[];
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  bills: PayableBill[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  history: HistoricalSnapshot[];
}

export function assembleSignedInDataset(bundle: SignedInCollectionBundle): {
  dataset: FinanceDataset;
  demoSeeded: boolean;
} {
  const dataset = promoteLegacyOpenFinanceCreditAccounts({
    ownerId: bundle.ownerId,
    accounts: bundle.accounts,
    transactions: recategorizeOpenFinanceTransactions(bundle.transactions),
    savingsGoals: bundle.savingsGoals,
    bills: bundle.bills,
    creditCards: bundle.creditCards,
    cardPurchases: bundle.cardPurchases,
    cardInstallments: bundle.cardInstallments,
    history: bundle.history,
    preferences: bundle.preferences,
    schemaVersion: SIGNED_IN_SCHEMA_VERSION,
  });

  return {
    demoSeeded: bundle.demoSeeded,
    dataset: datasetForSignedInUser(dataset, bundle.ownerId),
  };
}

export async function loadOptionalCollection<T>(
  loader: () => Promise<T[]>,
  fallback: T[] = []
): Promise<T[]> {
  try {
    return await loader();
  } catch {
    return fallback;
  }
}
