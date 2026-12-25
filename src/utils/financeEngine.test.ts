import assert from 'node:assert/strict';
import type { BankAccount, CreditCard, FinanceDataset } from '../domain/models.ts';
import {
  applyBillPayment,
  applyCardPurchase,
  applyCashMovement,
  applyStatementPayment,
  applyTransfer,
  booksFromDataset,
  computeFinanceSnapshot,
  splitInstallmentAmounts,
} from './financeEngine.ts';

let seq = 0;
const createId = (prefix: string) => `${prefix}_${++seq}`;

function account(partial: Partial<BankAccount> & Pick<BankAccount, 'id' | 'balance' | 'type'>): BankAccount {
  return {
    ownerId: 'owner',
    institutionId: 'nubank',
    nickname: partial.nickname ?? partial.id,
    currency: 'BRL',
    includeInNetWorth: true,
    syncSource: 'manual',
    lastUpdatedAt: '2026-12-25T12:00:00.000Z',
    ...partial,
  };
}

function card(partial: Partial<CreditCard> = {}): CreditCard {
  return {
    id: 'card_nu',
    ownerId: 'owner',
    institutionId: 'nubank',
    nickname: 'Nubank Roxinho',
    creditLimit: 5000,
    closingDay: 10,
    dueDay: 17,
    paymentAccountId: 'acc_cc',
    syncSource: 'manual',
    lastUpdatedAt: '2026-12-25T12:00:00.000Z',
    ...partial,
  };
}

function emptyBooks(balance = 2000) {
  const dataset: Pick<
    FinanceDataset,
    'ownerId' | 'accounts' | 'transactions' | 'bills' | 'creditCards' | 'cardPurchases' | 'cardInstallments'
  > = {
    ownerId: 'owner',
    accounts: [account({ id: 'acc_cc', type: 'checking', balance, nickname: 'Conta principal' })],
    transactions: [],
    bills: [],
    creditCards: [card()],
    cardPurchases: [],
    cardInstallments: [],
  };
  return booksFromDataset(dataset);
}

function snapshotOf(books: ReturnType<typeof emptyBooks>) {
  return computeFinanceSnapshot(books, '2026-12-25');
}

// Reference example: R$ 2.000 in bank, R$ 500 on the card.
{
  let books = emptyBooks(2000);
  books = applyCardPurchase(books, {
    cardId: 'card_nu',
    description: 'Compra no cartão',
    amount: 500,
    installments: 1,
    date: '2026-12-05',
    category: 'Compras',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(snap.positiveWealth, 2000);
  assert.equal(snap.cardSpendingTotal, 500);
  assert.equal(snap.cardOpenDebt, 500);
  assert.equal(snap.adjustedNetWorth, 1500);
  assert.equal(books.accounts[0]?.balance, 2000);
  assert.equal(snap.cardAvailableLimit, 4500);
  assert.equal(snap.cardLimitTotal, 5000);
  assert.ok(snap.positiveWealth !== snap.positiveWealth + snap.cardLimitTotal);
}

// 1. Cash / Pix / debit purchase
{
  let books = emptyBooks(2000);
  books = applyCashMovement(books, {
    accountId: 'acc_cc',
    type: 'expense',
    amount: 150,
    description: 'Pix mercado',
    category: 'Alimentação',
    date: '2026-12-25',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(books.accounts[0]?.balance, 1850);
  assert.equal(snap.positiveWealth, 1850);
  assert.equal(snap.adjustedNetWorth, 1850);
  assert.equal(books.transactions.length, 1);
}

// 2. Credit card single-payment purchase does not change bank cash
{
  let books = emptyBooks(2000);
  books = applyCardPurchase(books, {
    cardId: 'card_nu',
    description: 'Farmácia',
    amount: 80,
    installments: 1,
    date: '2026-12-05',
    category: 'Saúde',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(snap.positiveWealth, 2000);
  assert.equal(snap.currentCardStatements, 80);
  assert.equal(snap.futureCardInstallments, 0);
  assert.equal(snap.adjustedNetWorth, 1920);
}

// 3. Installment purchase: current + future = total, no double counting
{
  let books = emptyBooks(2000);
  books = applyCardPurchase(books, {
    cardId: 'card_nu',
    description: 'Notebook 3x',
    amount: 900,
    installments: 3,
    date: '2026-12-05',
    category: 'Compras',
    createId,
  });
  const snap = snapshotOf(books);
  const parts = splitInstallmentAmounts(900, 3);
  assert.equal(parts.reduce((sum, value) => sum + value, 0), 900);
  assert.equal(roundish(snap.currentCardStatements + snap.futureCardInstallments), 900);
  assert.equal(snap.cardOpenDebt, 900);
  assert.equal(snap.unpaidInstallmentPurchases, 900);
  assert.equal(snap.adjustedNetWorth, 1100);
  assert.equal(snap.positiveWealth, 2000);
  assert.equal(books.cardInstallments.length, 3);
  const months = new Set(books.cardInstallments.map((item) => item.statementMonth));
  assert.equal(months.size, 3);
}

// 6x variant
{
  let books = emptyBooks(2000);
  books = applyCardPurchase(books, {
    cardId: 'card_nu',
    description: 'Curso 6x',
    amount: 600,
    installments: 6,
    date: '2026-12-12',
    category: 'Educação',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(roundish(snap.currentCardStatements + snap.futureCardInstallments), 600);
  assert.equal(snap.cardOpenDebt, 600);
  assert.equal(snap.futureCardInstallments, 500);
  assert.equal(snap.currentCardStatements, 100);
}

// 4. Statement payment
{
  let books = emptyBooks(2000);
  books = applyCardPurchase(books, {
    cardId: 'card_nu',
    description: 'Mercado',
    amount: 500,
    installments: 1,
    date: '2026-12-05',
    category: 'Alimentação',
    createId,
  });
  const before = snapshotOf(books);
  books = applyStatementPayment(books, {
    cardId: 'card_nu',
    accountId: 'acc_cc',
    date: '2026-12-17',
    createId,
  });
  const after = snapshotOf(books);
  assert.equal(books.accounts[0]?.balance, 1500);
  assert.equal(after.positiveWealth, 1500);
  assert.equal(after.cardOpenDebt, 0);
  assert.equal(after.cardAvailableLimit, 5000);
  assert.equal(after.adjustedNetWorth, before.adjustedNetWorth);
  assert.equal(after.adjustedNetWorth, 1500);
  assert.equal(books.transactions[0]?.type, 'transfer');
}

// 5. Transfer between own accounts
{
  let books = emptyBooks(2000);
  books = {
    ...books,
    accounts: [
      ...books.accounts,
      account({ id: 'acc_wallet', type: 'wallet', balance: 300, nickname: 'Carteira' }),
    ],
  };
  const before = snapshotOf(books);
  books = applyTransfer(books, {
    fromAccountId: 'acc_cc',
    toAccountId: 'acc_wallet',
    amount: 250,
    date: '2026-12-25',
    createId,
  });
  const after = snapshotOf(books);
  assert.equal(after.positiveWealth, before.positiveWealth);
  assert.equal(after.positiveWealth, 2300);
  assert.equal(books.accounts.find((item) => item.id === 'acc_cc')?.balance, 1750);
  assert.equal(books.accounts.find((item) => item.id === 'acc_wallet')?.balance, 550);
}

// 6. Income deposit
{
  let books = emptyBooks(2000);
  books = applyCashMovement(books, {
    accountId: 'acc_cc',
    type: 'income',
    amount: 400,
    description: 'Freelance',
    category: 'Freelance',
    date: '2026-12-25',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(snap.positiveWealth, 2400);
  assert.equal(snap.adjustedNetWorth, 2400);
}

// Credit limit is never patrimônio
{
  const books = emptyBooks(2000);
  const snap = snapshotOf(books);
  assert.equal(snap.positiveWealth, 2000);
  assert.equal(snap.cardAvailableLimit, 5000);
  assert.equal(snap.freeToSpend, 2000);
}

// Bill payment deducts bank and clears the commitment
{
  let books = emptyBooks(2000);
  books = {
    ...books,
    bills: [
      {
        id: 'bill_luz',
        ownerId: 'owner',
        description: 'Conta de luz',
        amount: 200,
        dueDate: '2026-12-28',
        category: 'Moradia',
        kind: 'bill',
        status: 'pending',
        accountId: 'acc_cc',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    ],
  };
  const before = snapshotOf(books);
  assert.equal(before.freeToSpend, 1800);
  assert.equal(before.adjustedNetWorth, 1800);
  books = applyBillPayment(books, { billId: 'bill_luz', createId, date: '2026-12-25' });
  const after = snapshotOf(books);
  assert.equal(after.positiveWealth, 1800);
  assert.equal(after.pendingLoansAndBills, 0);
  assert.equal(after.adjustedNetWorth, 1800);
}

// Savings stay out of Patrimônio positivo
{
  const books = {
    ...emptyBooks(2000),
    accounts: [
      account({ id: 'acc_cc', type: 'checking', balance: 2000 }),
      account({ id: 'acc_poup', type: 'savings', balance: 900 }),
      account({ id: 'acc_inv', type: 'investment', balance: 1500 }),
    ],
  };
  const snap = snapshotOf(books);
  assert.equal(snap.positiveWealth, 2000);
  assert.equal(snap.reservedAssets, 2400);
}

function roundish(value: number): number {
  return Math.round(value * 100) / 100;
}

// Open Finance cards keep real used limit and available credit without manual entry
{
  const books = {
    ...emptyBooks(2000),
    creditCards: [
      card({
        id: 'of_credit_real',
        nickname: 'Mastercard Black',
        creditLimit: 51800,
        syncedUsedAmount: 142.41,
        syncSource: 'open_finance',
      }),
    ],
  };
  const snap = snapshotOf(books);
  assert.equal(snap.cardLimitTotal, 51800);
  assert.equal(snap.cardOpenDebt, 142.41);
  assert.equal(roundish(snap.cardAvailableLimit), 51657.59);
  assert.equal(snap.currentCardStatements, 142.41);
  assert.equal(snap.positiveWealth, 2000);
}

// PicPay-like full creditData: trust the bank available limit
{
  const books = {
    ...emptyBooks(2000),
    creditCards: [
      card({
        id: 'of_picpay',
        nickname: 'PicPay Card',
        institutionId: 'picpay',
        creditLimit: 3200,
        syncedUsedAmount: 1059.5,
        syncedAvailableLimit: 2140.5,
        syncedDueDate: '2027-01-10',
        syncedBillAmount: 1059.5,
        syncSource: 'open_finance',
      }),
    ],
  };
  const snap = snapshotOf(books);
  assert.equal(snap.cards[0]?.availableLimit, 2140.5);
  assert.equal(snap.cards[0]?.currentStatement, 1059.5);
  assert.equal(snap.cards[0]?.dueDate, '2027-01-10');
}

// Bank reports availableCreditLimit only; never clamp a valid remaining limit to 0
{
  const books = {
    ...emptyBooks(2000),
    creditCards: [
      card({
        id: 'of_available_only',
        nickname: 'Cartão com limite disponível',
        creditLimit: 0,
        syncedUsedAmount: 480,
        syncedAvailableLimit: 1520,
        syncSource: 'open_finance',
      }),
    ],
  };
  const snap = snapshotOf(books);
  assert.equal(snap.cards[0]?.availableLimit, 1520);
}

// Synced card with imported purchases must not subtract spending twice from available limit
{
  let books = emptyBooks(2000);
  books = {
    ...books,
    creditCards: [
      card({
        id: 'of_with_txs',
        nickname: 'Cartão sincronizado',
        creditLimit: 5000,
        syncedUsedAmount: 1800,
        syncedAvailableLimit: 3200,
        syncSource: 'open_finance',
      }),
    ],
  };
  books = applyCardPurchase(books, {
    cardId: 'of_with_txs',
    description: 'Compra já refletida no banco',
    amount: 500,
    installments: 1,
    date: '2026-12-05',
    category: 'Compras',
    createId,
  });
  const snap = snapshotOf(books);
  assert.equal(snap.cards[0]?.availableLimit, 3200);
  assert.equal(snap.cards[0]?.openDebt, 1800);
}

console.log('financeEngine tests passed');
