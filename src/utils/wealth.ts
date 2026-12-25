import type { BankAccount, BillDueStatus, PayableBill } from '../domain/models.ts';
import { todayISODate } from './formatters.ts';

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
}

export function getBillDueStatus(bill: PayableBill, today = todayISODate()): BillDueStatus {
  if (bill.status === 'paid') return 'paid';
  if (bill.dueDate < today) return 'overdue';
  if (bill.dueDate === today) return 'due_today';
  return 'upcoming';
}

export function billDueStatusLabel(status: BillDueStatus): string {
  if (status === 'paid') return 'Paga';
  if (status === 'overdue') return 'Vencida';
  if (status === 'due_today') return 'Vence hoje';
  return 'A vencer';
}

export function sortBillsByDueDate(bills: PayableBill[]): PayableBill[] {
  return [...bills].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return a.dueDate.localeCompare(b.dueDate) || a.description.localeCompare(b.description);
  });
}

export function computeWealthSummary(accounts: BankAccount[], bills: PayableBill[]): WealthSummary {
  const included = accounts.filter((account) => account.includeInNetWorth);
  const positive = (type: BankAccount['type']) =>
    included
      .filter((account) => account.type === type)
      .reduce((sum, account) => sum + Math.max(0, account.balance), 0);

  const checkingTotal = positive('checking');
  const walletTotal = positive('wallet');
  const savingsTotal = positive('savings');
  const investmentTotal = positive('investment');
  const negativeAccountBalances = included.reduce(
    (sum, account) => sum + Math.max(0, -account.balance),
    0
  );

  const pendingBills = bills.filter((bill) => bill.status === 'pending');
  const pendingBillsTotal = pendingBills.reduce((sum, bill) => sum + bill.amount, 0);
  const liquidGross = checkingTotal + walletTotal;
  const activeAssets = liquidGross + savingsTotal + investmentTotal;
  const liabilitiesTotal = pendingBillsTotal + negativeAccountBalances;

  return {
    checkingTotal,
    walletTotal,
    savingsTotal,
    investmentTotal,
    liquidGross,
    activeAssets,
    negativeAccountBalances,
    pendingBillsTotal,
    liabilitiesTotal,
    liquidFree: liquidGross - pendingBillsTotal,
    netWorth: activeAssets - liabilitiesTotal,
    pendingBillCount: pendingBills.length,
    overdueBillCount: pendingBills.filter((bill) => getBillDueStatus(bill) === 'overdue').length,
  };
}
