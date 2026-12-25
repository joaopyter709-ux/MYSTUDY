import type { BankAccount, BillDueStatus, CardInstallment, CardPurchase, CreditCard, PayableBill } from '../domain/models.ts';
import { todayISODate } from './formatters.ts';
import { computeFinanceSnapshot, type FinanceSnapshot } from './financeEngine.ts';

export interface WealthSummary {
  checkingTotal: number;
  walletTotal: number;
  savingsTotal: number;
  investmentTotal: number;
  liquidGross: number;
  activeAssets: number;
  negativeAccountBalances: number;
  pendingBillsTotal: number;
  liabilitiesTotal: number;
  liquidFree: number;
  netWorth: number;
  pendingBillCount: number;
  overdueBillCount: number;
  positiveWealth: number;
  adjustedNetWorth: number;
  freeToSpend: number;
  committedCash: number;
  reservedAssets: number;
  cardOpenDebt: number;
  cardAvailableLimit: number;
  snapshot: FinanceSnapshot;
}

export function getBillDueStatus(bill: PayableBill, today = todayISODate()): BillDueStatus {
  if (bill.status === 'paid') return 'paid';
  if (bill.dueDate < today) return 'overdue';
  if (bill.dueDate === today) return 'due_today';
  return 'upcoming';
}

export function billDueStatusLabel(status: BillDueStatus): string {
  if (status === 'paid') return 'Paga';
  if (status === 'overdue') return 'Atrasada';
  if (status === 'due_today') return 'Vence hoje';
  return 'A vencer';
}

export function sortBillsByDueDate(bills: PayableBill[]): PayableBill[] {
  return [...bills].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return a.dueDate.localeCompare(b.dueDate) || a.description.localeCompare(b.description);
  });
}

export function computeWealthSummary(
  accounts: BankAccount[],
  bills: PayableBill[],
  creditCards: CreditCard[] = [],
  cardPurchases: CardPurchase[] = [],
  cardInstallments: CardInstallment[] = []
): WealthSummary {
  const snapshot = computeFinanceSnapshot({
    accounts,
    bills,
    creditCards,
    cardPurchases,
    cardInstallments,
  });

  return {
    checkingTotal: snapshot.checkingTotal,
    walletTotal: snapshot.walletTotal,
    savingsTotal: snapshot.savingsTotal,
    investmentTotal: snapshot.investmentTotal,
    liquidGross: snapshot.positiveWealth,
    activeAssets: snapshot.totalAssets,
    negativeAccountBalances: snapshot.negativeAccountBalances,
    pendingBillsTotal: snapshot.pendingBillsTotal,
    liabilitiesTotal: snapshot.pendingCommitments,
    liquidFree: snapshot.freeToSpend,
    netWorth: snapshot.adjustedNetWorth,
    pendingBillCount: snapshot.pendingBillCount,
    overdueBillCount: snapshot.overdueBillCount,
    positiveWealth: snapshot.positiveWealth,
    adjustedNetWorth: snapshot.adjustedNetWorth,
    freeToSpend: snapshot.freeToSpend,
    committedCash: snapshot.committedCash,
    reservedAssets: snapshot.reservedAssets,
    cardOpenDebt: snapshot.cardOpenDebt,
    cardAvailableLimit: snapshot.cardAvailableLimit,
    snapshot,
  };
}
