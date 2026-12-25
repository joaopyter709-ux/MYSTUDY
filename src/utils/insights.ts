import type { Transaction, TransactionCategory } from '../domain/models.ts';
import { compareRanges, previousRange, resolveCashflowRange, type CashflowPeriod, type PeriodComparison } from './periodAnalytics.ts';
import { todayISODate } from './formatters.ts';

export interface RecurringExpense {
  merchant: string;
  category: TransactionCategory;
  averageAmount: number;
  occurrences: number;
  lastDate: string;
}

export interface CategorySpend {
  category: TransactionCategory;
  amount: number;
  share: number;
}

export interface FinanceInsights {
  recurring: RecurringExpense[];
  topCategories: CategorySpend[];
  comparison: PeriodComparison;
}

function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export function detectRecurringExpenses(transactions: Transaction[]): RecurringExpense[] {
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const key = merchantKey(tx.description);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(tx);
    groups.set(key, list);
  }

  const recurring: RecurringExpense[] = [];
  for (const [merchant, items] of groups) {
    const months = new Set(items.map((item) => item.date.slice(0, 7)));
    if (months.size < 2 || items.length < 2) continue;
    const amounts = items.map((item) => item.amount);
    const average = amounts.reduce((sum, value) => sum + value, 0) / amounts.length;
    const stable = amounts.every((value) => Math.abs(value - average) <= Math.max(8, average * 0.18));
    if (!stable) continue;
    const last = [...items].sort((a, b) => b.date.localeCompare(a.date))[0];
    recurring.push({
      merchant: last?.description ?? merchant,
      category: last?.category ?? 'Assinaturas',
      averageAmount: Math.round(average * 100) / 100,
      occurrences: items.length,
      lastDate: last?.date ?? '',
    });
  }

  return recurring.sort((a, b) => b.averageAmount - a.averageAmount).slice(0, 8);
}

export function topExpenseCategories(
  transactions: Transaction[],
  from: string,
  to: string
): CategorySpend[] {
  const grouped = new Map<TransactionCategory, number>();
  let total = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.date < from || tx.date > to) continue;
    grouped.set(tx.category, (grouped.get(tx.category) ?? 0) + tx.amount);
    total += tx.amount;
  }
  return Array.from(grouped.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      share: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);
}

export function buildFinanceInsights(
  transactions: Transaction[],
  period: CashflowPeriod = 'month',
  today = todayISODate(),
  customFrom?: string,
  customTo?: string
): FinanceInsights {
  const range = resolveCashflowRange(period, today, customFrom, customTo);
  return {
    recurring: detectRecurringExpenses(transactions),
    topCategories: topExpenseCategories(transactions, range.from, range.to),
    comparison: compareRanges(transactions, range, previousRange(range)),
  };
}
