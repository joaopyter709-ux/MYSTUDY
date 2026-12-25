import assert from 'node:assert/strict';
import type { BankAccount, FinanceDataset } from '../domain/models.ts';
import { buildInitialMockDataset } from '../data/mockRepository.ts';
import {
  assembleSignedInDataset,
  datasetForSignedInUser,
  emptySignedInDataset,
  isDemoFinanceDataset,
  loadOptionalCollection,
  preserveAccountAppearance,
  promoteLegacyOpenFinanceCreditAccounts,
} from './signedInDataset.ts';

const REAL_OWNER = 'user_real_owner_1';

function realAccount(partial: Partial<BankAccount> & Pick<BankAccount, 'id'>): BankAccount {
  return {
    ownerId: REAL_OWNER,
    institutionId: 'nubank',
    nickname: 'Conta real conectada',
    type: 'checking',
    balance: 3210.45,
    currency: 'BRL',
    includeInNetWorth: true,
    syncSource: 'open_finance',
    lastUpdatedAt: '2026-12-25T12:00:00.000Z',
    notes: 'Sincronizado via Pluggy (Nubank).',
    ...partial,
  };
}

function realDataset(accounts: BankAccount[]): FinanceDataset {
  return {
    ownerId: REAL_OWNER,
    accounts,
    transactions: [],
    savingsGoals: [],
    bills: [],
    creditCards: [],
    cardPurchases: [],
    cardInstallments: [],
    history: [],
    preferences: {
      displayName: 'Titular',
      hideBalances: false,
      currency: 'BRL',
      defaultPeriod: '6m',
    },
    schemaVersion: 2,
  };
}

// Signed-in users must never keep the fictitious demo catalog.
{
  const demo = buildInitialMockDataset();
  assert.equal(isDemoFinanceDataset(demo), true);
  const sanitized = datasetForSignedInUser(demo, REAL_OWNER);
  assert.equal(sanitized.ownerId, REAL_OWNER);
  assert.equal(sanitized.accounts.length, 0);
  assert.equal(sanitized.creditCards.length, 0);
  assert.equal(isDemoFinanceDataset(sanitized), false);
}

// permission-denied on new collections must keep real accounts and never inject demo data.
{
  const realAccounts = [
    realAccount({ id: 'of_checking_real', nickname: 'Nubank Roxinho real', balance: 1876.2 }),
  ];
  const assembled = assembleSignedInDataset({
    ownerId: REAL_OWNER,
    demoSeeded: false,
    preferences: realDataset(realAccounts).preferences,
    accounts: realAccounts,
    transactions: [],
    savingsGoals: [],
    bills: [],
    creditCards: [],
    cardPurchases: [],
    cardInstallments: [],
    history: [],
  });

  assert.equal(assembled.dataset.accounts.length, 1);
  assert.equal(assembled.dataset.accounts[0]?.id, 'of_checking_real');
  assert.equal(assembled.dataset.accounts[0]?.nickname, 'Nubank Roxinho real');
  assert.equal(assembled.dataset.accounts[0]?.balance, 1876.2);
  assert.equal(isDemoFinanceDataset(assembled.dataset), false);
  assert.equal(
    assembled.dataset.accounts.some((account) => account.nickname === 'Nubank Principal'),
    false
  );
}

{
  const denied = await loadOptionalCollection(async () => {
    throw new Error('permission-denied');
  });
  assert.deepEqual(denied, []);
}

// Legacy Open Finance wallet accounts were CREDIT cards and must move to Cartões automatically.
{
  const legacyCard = realAccount({
    id: 'of_credit_legacy',
    nickname: 'Mastercard Black',
    type: 'wallet',
    balance: 1420.5,
    institutionId: 'itau',
  });
  const checking = realAccount({ id: 'of_checking_real', type: 'checking', balance: 900 });
  const promoted = promoteLegacyOpenFinanceCreditAccounts(realDataset([legacyCard, checking]));
  assert.equal(promoted.accounts.length, 1);
  assert.equal(promoted.accounts[0]?.id, 'of_checking_real');
  assert.equal(promoted.creditCards.length, 1);
  assert.equal(promoted.creditCards[0]?.id, 'of_credit_legacy');
  assert.equal(promoted.creditCards[0]?.nickname, 'Mastercard Black');
  assert.equal(promoted.creditCards[0]?.institutionId, 'itau');
  assert.equal(promoted.creditCards[0]?.syncedUsedAmount, 1420.5);
}

// Custom appearances from the connected account survive a later Open Finance refresh.
{
  const existing = realAccount({
    id: 'of_checking_real',
    nickname: 'Minha conta salário',
    institutionId: 'itau',
    includeInNetWorth: false,
    notes: 'Apelido escolhido pelo titular',
  });
  const incoming = realAccount({
    id: 'of_checking_real',
    nickname: 'Conta Corrente',
    institutionId: 'nubank',
    includeInNetWorth: true,
    notes: 'Sincronizado via Pluggy (Nubank).',
    balance: 2500,
  });
  const preserved = preserveAccountAppearance(existing, incoming);
  assert.equal(preserved.nickname, 'Minha conta salário');
  assert.equal(preserved.institutionId, 'itau');
  assert.equal(preserved.includeInNetWorth, false);
  assert.equal(preserved.notes, 'Apelido escolhido pelo titular');
  assert.equal(preserved.balance, 2500);
}

{
  const empty = emptySignedInDataset(REAL_OWNER, 'João');
  assert.equal(empty.ownerId, REAL_OWNER);
  assert.equal(empty.accounts.length, 0);
  assert.equal(isDemoFinanceDataset(empty), false);
}

console.log('signedInDataset tests passed');
