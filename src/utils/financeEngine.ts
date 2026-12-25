import type {
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  PayableBill,
  Transaction,
  TransactionCategory,
} from '../domain/models.ts';
import { todayISODate } from './formatters.ts';

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function isLiquidAccount(account: BankAccount): boolean {
  return account.type === 'checking' || account.type === 'wallet';
}

export function isReserveAccount(account: BankAccount): boolean {
  return account.type === 'savings' || account.type === 'investment';
}

export function clampDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(28, Math.max(1, Math.round(day)));
}

export function addMonths(monthKey: string, delta: number): string {
  const [yearRaw, monthRaw] = monthKey.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthKeyFromISODate(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function isoDateWithDay(monthKey: string, day: number): string {
  const safeDay = clampDay(day);
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

export function splitInstallmentAmounts(total: number, count: number): number[] {
  const n = Math.max(1, Math.round(count));
  const cents = Math.round(roundMoney(total) * 100);
  const base = Math.floor(cents / n);
  const amounts = Array.from({ length: n }, () => base);
  amounts[n - 1] += cents - base * n;
  return amounts.map((value) => value / 100);
}

export function firstStatementMonth(purchaseDate: string, closingDay: number): string {
  const day = Number(purchaseDate.slice(8, 10));
  const month = monthKeyFromISODate(purchaseDate);
  return day <= clampDay(closingDay) ? month : addMonths(month, 1);
}

export function dueDateForStatement(statementMonth: string, closingDay: number, dueDay: number): string {
  const close = clampDay(closingDay);
  const due = clampDay(dueDay);
  const dueMonth = due > close ? statementMonth : addMonths(statementMonth, 1);
  return isoDateWithDay(dueMonth, due);
}

export function currentStatementMonth(today: string, closingDay: number): string {
  const day = Number(today.slice(8, 10));
  const month = monthKeyFromISODate(today);
  return day <= clampDay(closingDay) ? month : addMonths(month, 1);
}

export interface FinanceBooks {
  ownerId: string;
  accounts: BankAccount[];
  transactions: Transaction[];
  bills: PayableBill[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
}

export interface CardStatementGroup {
  cardId: string;
  statementMonth: string;
  dueDate: string;
  amount: number;
  status: 'open' | 'paid';
  installmentIds: string[];
}

export interface CardSummary {
  cardId: string;
  nickname: string;
  creditLimit: number;
  availableLimit: number;
  totalSpending: number;
  currentStatement: number;
  futureInstallments: number;
  unpaidInstallmentPurchases: number;
  openDebt: number;
  dueDate: string;
  closeDate: string | null;
  openStatements: CardStatementGroup[];
  paidStatements: CardStatementGroup[];
}

export interface FinanceSnapshot {
  checkingTotal: number;
  walletTotal: number;
  savingsTotal: number;
  investmentTotal: number;
  positiveWealth: number;
  reservedAssets: number;
  totalAssets: number;
  negativeAccountBalances: number;
  currentCardStatements: number;
  futureCardInstallments: number;
  unpaidInstallmentPurchases: number;
  cardSpendingTotal: number;
  cardOpenDebt: number;
  cardLimitTotal: number;
  cardAvailableLimit: number;
  pendingBillsTotal: number;
  pendingLoansAndBills: number;
  legacyCardBillsTotal: number;
  pendingCommitments: number;
  upcomingObligations: number;
  reservedForBills: number;
  adjustedNetWorth: number;
  freeToSpend: number;
  committedCash: number;
  pendingBillCount: number;
  overdueBillCount: number;
  cards: CardSummary[];
}

function includedAccounts(accounts: BankAccount[]): BankAccount[] {
  return accounts.filter((account) => account.includeInNetWorth);
}

function sumPositive(accounts: BankAccount[], predicate: (account: BankAccount) => boolean): number {
  return roundMoney(
    accounts.filter(predicate).reduce((sum, account) => sum + Math.max(0, account.balance), 0)
  );
}

function pendingBills(bills: PayableBill[]): PayableBill[] {
  return bills.filter((bill) => bill.status === 'pending');
}

function cardsWithInstallments(installments: CardInstallment[]): Set<string> {
  return new Set(installments.map((item) => item.cardId));
}

/**
 * Legacy credit-card bills stay in the books. If a card already has itemized
 * installments, a bill linked to that card is ignored so the same debt is not
 * counted twice.
 */
export function countableLegacyCardBills(
  bills: PayableBill[],
  installments: CardInstallment[]
): PayableBill[] {
  const itemized = cardsWithInstallments(installments);
  return pendingBills(bills).filter((bill) => {
    if (bill.kind !== 'credit_card') return false;
    if (bill.cardId && itemized.has(bill.cardId)) return false;
    return true;
  });
}

export function pendingNonCardBills(bills: PayableBill[]): PayableBill[] {
  return pendingBills(bills).filter((bill) => bill.kind !== 'credit_card');
}

function groupStatements(
  card: CreditCard,
  installments: CardInstallment[],
  status: 'pending' | 'paid'
): CardStatementGroup[] {
  const grouped = new Map<string, CardInstallment[]>();
  for (const item of installments) {
    if (item.cardId !== card.id || item.status !== status) continue;
    const list = grouped.get(item.statementMonth) ?? [];
    list.push(item);
    grouped.set(item.statementMonth, list);
  }
  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([statementMonth, items]) => ({
      cardId: card.id,
      statementMonth,
      dueDate: items[0]?.dueDate ?? dueDateForStatement(statementMonth, card.closingDay, card.dueDay),
      amount: roundMoney(items.reduce((sum, item) => sum + item.amount, 0)),
      status: status === 'paid' ? 'paid' : 'open',
      installmentIds: items.map((item) => item.id),
    }));
}

export function computeCardSummary(
  card: CreditCard,
  purchases: CardPurchase[],
  installments: CardInstallment[],
  today = todayISODate()
): CardSummary {
  const cardPurchases = purchases.filter((purchase) => purchase.cardId === card.id);
  const cardInstallments = installments.filter((item) => item.cardId === card.id);
  const unpaid = cardInstallments.filter((item) => item.status === 'pending');
  const cycleMonth = currentStatementMonth(today, card.closingDay);
  const installmentDebt = roundMoney(unpaid.reduce((sum, item) => sum + item.amount, 0));
  const syncedUsed =
    card.syncSource === 'open_finance' ? Math.max(0, roundMoney(card.syncedUsedAmount ?? 0)) : 0;
  const installmentCurrent = roundMoney(
    unpaid
      .filter((item) => item.statementMonth <= cycleMonth)
      .reduce((sum, item) => sum + item.amount, 0)
  );
  const currentStatement = roundMoney(
    installmentCurrent > 0 ? installmentCurrent : syncedUsed
  );
  const futureInstallments = roundMoney(
    unpaid
      .filter((item) => item.statementMonth > cycleMonth)
      .reduce((sum, item) => sum + item.amount, 0)
  );
  const unpaidInstallmentPurchases = roundMoney(
    cardPurchases
      .filter((purchase) => purchase.installments > 1)
      .reduce((sum, purchase) => {
        const remaining = unpaid
          .filter((item) => item.purchaseId === purchase.id)
          .reduce((inner, item) => inner + item.amount, 0);
        return sum + remaining;
      }, 0)
  );
  const bankUsed = card.syncSource === 'open_finance' ? syncedUsed : 0;
  const openDebt = roundMoney(
    card.syncSource === 'open_finance' && bankUsed > 0
      ? bankUsed
      : syncedUsed > 0
        ? Math.max(installmentDebt, syncedUsed)
        : installmentDebt
  );
  const creditLimit = Math.max(0, roundMoney(card.creditLimit));
  const bankAvailable =
    card.syncSource === 'open_finance' &&
    typeof card.syncedAvailableLimit === 'number' &&
    Number.isFinite(card.syncedAvailableLimit)
      ? roundMoney(Math.max(0, card.syncedAvailableLimit))
      : null;
  const availableLimit =
    bankAvailable !== null
      ? bankAvailable
      : roundMoney(Math.max(0, creditLimit - (card.syncSource === 'open_finance' ? bankUsed || openDebt : openDebt)));
  const billAmount =
    card.syncSource === 'open_finance' &&
    typeof card.syncedBillAmount === 'number' &&
    Number.isFinite(card.syncedBillAmount) &&
    card.syncedBillAmount > 0
      ? roundMoney(card.syncedBillAmount)
      : null;
  return {
    cardId: card.id,
    nickname: card.nickname,
    creditLimit,
    availableLimit,
    totalSpending: roundMoney(
      Math.max(
        cardPurchases.reduce((sum, purchase) => sum + purchase.amount, 0),
        syncedUsed
      )
    ),
    currentStatement: billAmount ?? currentStatement,
    futureInstallments,
    unpaidInstallmentPurchases,
    openDebt,
    dueDate: resolveCardDueDate(card, today),
    closeDate: resolveCardCloseDate(card, today),
    openStatements: groupStatements(card, cardInstallments, 'pending'),
    paidStatements: groupStatements(card, cardInstallments, 'paid'),
  };
}

function isIsoDate(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function resolveCardDueDate(card: CreditCard, today = todayISODate()): string {
  if (isIsoDate(card.syncedDueDate)) return card.syncedDueDate;
  const cycleMonth = currentStatementMonth(today, card.closingDay);
  return dueDateForStatement(cycleMonth, card.closingDay, card.dueDay);
}

export function resolveCardCloseDate(card: CreditCard, today = todayISODate()): string | null {
  if (isIsoDate(card.syncedCloseDate)) return card.syncedCloseDate;
  if (!Number.isFinite(card.closingDay)) return null;
  const cycleMonth = currentStatementMonth(today, card.closingDay);
  return isoDateWithDay(cycleMonth, card.closingDay);
}

export function computeFinanceSnapshot(
  books: Pick<FinanceBooks, 'accounts' | 'bills' | 'creditCards' | 'cardPurchases' | 'cardInstallments'>,
  today = todayISODate()
): FinanceSnapshot {
  const included = includedAccounts(books.accounts);
  const checkingTotal = sumPositive(included, (account) => account.type === 'checking');
  const walletTotal = sumPositive(included, (account) => account.type === 'wallet');
  const savingsTotal = sumPositive(included, (account) => account.type === 'savings');
  const investmentTotal = sumPositive(included, (account) => account.type === 'investment');
  const positiveWealth = roundMoney(checkingTotal + walletTotal);
  const reservedAssets = roundMoney(savingsTotal + investmentTotal);
  const negativeAccountBalances = roundMoney(
    included.reduce((sum, account) => sum + Math.max(0, -account.balance), 0)
  );

  const cards = books.creditCards.map((card) =>
    computeCardSummary(card, books.cardPurchases, books.cardInstallments, today)
  );
  const currentCardStatements = roundMoney(cards.reduce((sum, card) => sum + card.currentStatement, 0));
  const futureCardInstallments = roundMoney(cards.reduce((sum, card) => sum + card.futureInstallments, 0));
  const unpaidInstallmentPurchases = roundMoney(
    cards.reduce((sum, card) => sum + card.unpaidInstallmentPurchases, 0)
  );
  const cardSpendingTotal = roundMoney(cards.reduce((sum, card) => sum + card.totalSpending, 0));
  const cardOpenDebt = roundMoney(cards.reduce((sum, card) => sum + card.openDebt, 0));
  const cardLimitTotal = roundMoney(cards.reduce((sum, card) => sum + card.creditLimit, 0));
  const cardAvailableLimit = roundMoney(cards.reduce((sum, card) => sum + card.availableLimit, 0));

  const legacyCardBills = countableLegacyCardBills(books.bills, books.cardInstallments);
  const legacyCardBillsTotal = roundMoney(legacyCardBills.reduce((sum, bill) => sum + bill.amount, 0));
  const otherPending = pendingNonCardBills(books.bills);
  const pendingLoansAndBills = roundMoney(otherPending.reduce((sum, bill) => sum + bill.amount, 0));
  const reservedForBills = pendingLoansAndBills;
  const pendingBillsTotal = roundMoney(pendingLoansAndBills + legacyCardBillsTotal);

  const pendingCommitments = roundMoney(
    cardOpenDebt + legacyCardBillsTotal + pendingLoansAndBills + negativeAccountBalances
  );
  const displayedCardDebt = roundMoney(cardOpenDebt + legacyCardBillsTotal);
  const upcomingObligations = roundMoney(
    currentCardStatements + legacyCardBillsTotal + pendingLoansAndBills
  );

  return {
    checkingTotal,
    walletTotal,
    savingsTotal,
    investmentTotal,
    positiveWealth,
    reservedAssets,
    totalAssets: roundMoney(positiveWealth + reservedAssets),
    negativeAccountBalances,
    currentCardStatements,
    futureCardInstallments,
    unpaidInstallmentPurchases,
    cardSpendingTotal,
    cardOpenDebt: displayedCardDebt,
    cardLimitTotal,
    cardAvailableLimit,
    pendingBillsTotal,
    pendingLoansAndBills,
    legacyCardBillsTotal,
    pendingCommitments,
    upcomingObligations,
    reservedForBills,
    adjustedNetWorth: roundMoney(positiveWealth - pendingCommitments),
    freeToSpend: roundMoney(positiveWealth - upcomingObligations),
    committedCash: upcomingObligations,
    pendingBillCount: pendingBills(books.bills).length + cards.filter((card) => card.openDebt > 0).length,
    overdueBillCount: pendingBills(books.bills).filter((bill) => bill.dueDate < today).length,
    cards,
  };
}

export function buildInstallmentsForPurchase(params: {
  ownerId: string;
  purchase: CardPurchase;
  card: CreditCard;
  createId: (prefix: string) => string;
}): CardInstallment[] {
  const { ownerId, purchase, card, createId } = params;
  const amounts = splitInstallmentAmounts(purchase.amount, purchase.installments);
  const firstMonth = firstStatementMonth(purchase.date, card.closingDay);
  return amounts.map((amount, index) => {
    const statementMonth = addMonths(firstMonth, index);
    return {
      id: createId('parc'),
      ownerId,
      purchaseId: purchase.id,
      cardId: card.id,
      installmentNumber: index + 1,
      installmentCount: amounts.length,
      amount,
      statementMonth,
      dueDate: dueDateForStatement(statementMonth, card.closingDay, card.dueDay),
      status: 'pending',
    };
  });
}

function replaceAccountBalance(
  accounts: BankAccount[],
  accountId: string,
  nextBalance: number,
  lastUpdatedAt: string
): BankAccount[] {
  return accounts.map((account) =>
    account.id === accountId
      ? { ...account, balance: roundMoney(nextBalance), lastUpdatedAt }
      : account
  );
}

export function applyCashMovement(
  books: FinanceBooks,
  params: {
    accountId: string;
    type: 'income' | 'expense';
    amount: number;
    description: string;
    category: TransactionCategory;
    date: string;
    notes?: string;
    createId: (prefix: string) => string;
    now?: string;
  }
): FinanceBooks {
  const account = books.accounts.find((item) => item.id === params.accountId);
  if (!account) throw new Error('Conta não encontrada.');
  const amount = roundMoney(params.amount);
  if (amount <= 0) throw new Error('Informe um valor maior que zero.');
  const now = params.now ?? new Date().toISOString();
  const delta = params.type === 'expense' ? -amount : amount;
  const tx: Transaction = {
    id: params.createId('tx'),
    ownerId: books.ownerId,
    accountId: params.accountId,
    type: params.type,
    category: params.category,
    description: params.description,
    amount,
    date: params.date,
    createdAt: now,
    source: 'manual',
    notes: params.notes,
  };
  return {
    ...books,
    accounts: replaceAccountBalance(books.accounts, params.accountId, account.balance + delta, now),
    transactions: [tx, ...books.transactions],
  };
}

export function applyTransfer(
  books: FinanceBooks,
  params: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    description?: string;
    createId: (prefix: string) => string;
    now?: string;
  }
): FinanceBooks {
  if (params.fromAccountId === params.toAccountId) {
    throw new Error('Escolha contas diferentes para a transferência.');
  }
  const from = books.accounts.find((item) => item.id === params.fromAccountId);
  const to = books.accounts.find((item) => item.id === params.toAccountId);
  if (!from || !to) throw new Error('Conta de origem ou destino não encontrada.');
  const amount = roundMoney(params.amount);
  if (amount <= 0) throw new Error('Informe um valor maior que zero.');
  const now = params.now ?? new Date().toISOString();
  const description = params.description?.trim() || `Transferência · ${from.nickname} → ${to.nickname}`;
  const outTx: Transaction = {
    id: params.createId('tx'),
    ownerId: books.ownerId,
    accountId: from.id,
    type: 'transfer',
    category: 'Outros',
    description,
    amount,
    date: params.date,
    createdAt: now,
    source: 'manual',
    notes: `saida:${to.id}`,
  };
  const inTx: Transaction = {
    id: params.createId('tx'),
    ownerId: books.ownerId,
    accountId: to.id,
    type: 'transfer',
    category: 'Outros',
    description,
    amount,
    date: params.date,
    createdAt: now,
    source: 'manual',
    notes: `entrada:${from.id}`,
  };
  return {
    ...books,
    accounts: books.accounts.map((account) => {
      if (account.id === from.id) {
        return { ...account, balance: roundMoney(account.balance - amount), lastUpdatedAt: now };
      }
      if (account.id === to.id) {
        return { ...account, balance: roundMoney(account.balance + amount), lastUpdatedAt: now };
      }
      return account;
    }),
    transactions: [inTx, outTx, ...books.transactions],
  };
}

export function applyCardPurchase(
  books: FinanceBooks,
  params: {
    cardId: string;
    description: string;
    amount: number;
    installments: number;
    date: string;
    category: TransactionCategory;
    notes?: string;
    createId: (prefix: string) => string;
    now?: string;
  }
): FinanceBooks {
  const card = books.creditCards.find((item) => item.id === params.cardId);
  if (!card) throw new Error('Cartão não encontrado.');
  const amount = roundMoney(params.amount);
  const installments = Math.max(1, Math.round(params.installments));
  if (amount <= 0) throw new Error('Informe um valor maior que zero.');
  if (installments > 48) throw new Error('O parcelamento máximo é 48 vezes.');
  const summary = computeCardSummary(card, books.cardPurchases, books.cardInstallments, params.date);
  if (card.creditLimit > 0 && amount - summary.availableLimit > 0.001) {
    throw new Error('Limite disponível insuficiente para esta compra.');
  }
  const now = params.now ?? new Date().toISOString();
  const purchase: CardPurchase = {
    id: params.createId('buy'),
    ownerId: books.ownerId,
    cardId: card.id,
    description: params.description,
    amount,
    installments,
    date: params.date,
    category: params.category,
    notes: params.notes,
    createdAt: now,
  };
  const createdInstallments = buildInstallmentsForPurchase({
    ownerId: books.ownerId,
    purchase,
    card,
    createId: params.createId,
  });
  return {
    ...books,
    cardPurchases: [purchase, ...books.cardPurchases],
    cardInstallments: [...createdInstallments, ...books.cardInstallments],
    creditCards: books.creditCards.map((item) =>
      item.id === card.id ? { ...item, lastUpdatedAt: now } : item
    ),
  };
}

export function applyStatementPayment(
  books: FinanceBooks,
  params: {
    cardId: string;
    accountId: string;
    statementMonth?: string;
    date?: string;
    createId: (prefix: string) => string;
    now?: string;
  }
): FinanceBooks {
  const card = books.creditCards.find((item) => item.id === params.cardId);
  const account = books.accounts.find((item) => item.id === params.accountId);
  if (!card) throw new Error('Cartão não encontrado.');
  if (!account) throw new Error('Conta de pagamento não encontrada.');
  if (!isLiquidAccount(account) && account.type !== 'savings') {
    throw new Error('Pague a fatura com uma conta corrente, poupança ou carteira.');
  }
  const today = params.date ?? todayISODate();
  const summary = computeCardSummary(card, books.cardPurchases, books.cardInstallments, today);
  const targetMonth =
    params.statementMonth ??
    summary.openStatements[0]?.statementMonth ??
    currentStatementMonth(today, card.closingDay);
  const payable = books.cardInstallments.filter(
    (item) => item.cardId === card.id && item.status === 'pending' && item.statementMonth === targetMonth
  );
  let amount = roundMoney(payable.reduce((sum, item) => sum + item.amount, 0));
  let nextCards = books.creditCards;
  if (amount <= 0 && (card.syncedUsedAmount ?? 0) > 0 && payable.length === 0) {
    amount = roundMoney(card.syncedUsedAmount ?? 0);
    nextCards = books.creditCards.map((item) =>
      item.id === card.id ? { ...item, syncedUsedAmount: 0, lastUpdatedAt: params.now ?? new Date().toISOString() } : item
    );
  }
  if (amount <= 0) throw new Error('Não há fatura em aberto para pagar.');
  const now = params.now ?? new Date().toISOString();
  const paidIds = new Set(payable.map((item) => item.id));
  const tx: Transaction = {
    id: params.createId('tx'),
    ownerId: books.ownerId,
    accountId: account.id,
    type: 'transfer',
    category: 'Outros',
    description: `Pagamento fatura · ${card.nickname}`,
    amount,
    date: today,
    createdAt: now,
    source: 'manual',
  };
  const nextBills = books.bills.map((bill) => {
    if (bill.status !== 'pending' || bill.kind !== 'credit_card') return bill;
    if (bill.cardId && bill.cardId !== card.id) return bill;
    if (!bill.cardId && bill.accountId && bill.accountId !== account.id) return bill;
    if (bill.cardId === card.id) {
      return { ...bill, status: 'paid' as const, paidAt: today, accountId: account.id, cardId: card.id };
    }
    return bill;
  });
  return {
    ...books,
    accounts: replaceAccountBalance(books.accounts, account.id, account.balance - amount, now),
    transactions: [tx, ...books.transactions],
    cardInstallments: books.cardInstallments.map((item) =>
      paidIds.has(item.id) ? { ...item, status: 'paid', paidAt: today } : item
    ),
    creditCards: nextCards.map((item) =>
      item.id === card.id ? { ...item, lastUpdatedAt: now } : item
    ),
    bills: nextBills,
  };
}

export function applyBillPayment(
  books: FinanceBooks,
  params: {
    billId: string;
    accountId?: string;
    date?: string;
    createId: (prefix: string) => string;
    now?: string;
  }
): FinanceBooks {
  const bill = books.bills.find((item) => item.id === params.billId);
  if (!bill || bill.status === 'paid') return books;
  const today = params.date ?? todayISODate();
  const accountId = params.accountId ?? bill.accountId;
  const now = params.now ?? new Date().toISOString();
  let next = books;
  if (accountId) {
    const account = books.accounts.find((item) => item.id === accountId);
    if (!account) throw new Error('Conta de pagamento não encontrada.');
    next = applyCashMovement(books, {
      accountId,
      type: 'expense',
      amount: bill.amount,
      description: `Pagamento · ${bill.description}`,
      category: bill.category,
      date: today,
      createId: params.createId,
      now,
    });
  }
  return {
    ...next,
    bills: next.bills.map((item) =>
      item.id === bill.id
        ? { ...item, status: 'paid', paidAt: today, accountId: accountId ?? item.accountId }
        : item
    ),
  };
}

export function booksFromDataset(dataset: {
  ownerId: string;
  accounts: BankAccount[];
  transactions: Transaction[];
  bills?: PayableBill[];
  creditCards?: CreditCard[];
  cardPurchases?: CardPurchase[];
  cardInstallments?: CardInstallment[];
}): FinanceBooks {
  return {
    ownerId: dataset.ownerId,
    accounts: dataset.accounts,
    transactions: dataset.transactions,
    bills: dataset.bills ?? [],
    creditCards: dataset.creditCards ?? [],
    cardPurchases: dataset.cardPurchases ?? [],
    cardInstallments: dataset.cardInstallments ?? [],
  };
}
