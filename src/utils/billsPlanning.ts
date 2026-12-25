import type { PayableBill } from '../domain/models.ts';
import { todayISODate } from './formatters.ts';

export type BillGroupMode = 'day' | 'week' | 'month';

export interface BillGroup {
  key: string;
  label: string;
  bills: PayableBill[];
  total: number;
}

function parseIso(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function startOfWeek(isoDate: string): string {
  const date = parseIso(isoDate);
  const weekday = date.getDay();
  date.setDate(date.getDate() + (weekday === 0 ? -6 : 1 - weekday));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function projectedRemainingBalance(availableCash: number, bills: PayableBill[]): number {
  const pending = bills
    .filter((bill) => bill.status === 'pending')
    .reduce((sum, bill) => sum + bill.amount, 0);
  return Math.round((availableCash - pending) * 100) / 100;
}

export function groupBills(bills: PayableBill[], mode: BillGroupMode): BillGroup[] {
  const groups = new Map<string, PayableBill[]>();
  for (const bill of bills) {
    const key =
      mode === 'day' ? bill.dueDate : mode === 'week' ? startOfWeek(bill.dueDate) : bill.dueDate.slice(0, 7);
    const list = groups.get(key) ?? [];
    list.push(bill);
    groups.set(key, list);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({
      key,
      label:
        mode === 'day'
          ? key
          : mode === 'week'
            ? `Semana de ${key.slice(8, 10)}/${key.slice(5, 7)}`
            : key,
      bills: items.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      total: Math.round(items.reduce((sum, bill) => sum + bill.amount, 0) * 100) / 100,
    }));
}

export function overdueBills(bills: PayableBill[], today = todayISODate()): PayableBill[] {
  return bills.filter((bill) => bill.status === 'pending' && bill.dueDate < today);
}

export function billsDueToday(bills: PayableBill[], today = todayISODate()): PayableBill[] {
  return bills.filter((bill) => bill.status === 'pending' && bill.dueDate === today);
}
