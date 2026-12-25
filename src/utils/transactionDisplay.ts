import type { TransactionType } from '../domain/models.ts';

export function transactionAmountPrefix(type: TransactionType): string {
  if (type === 'income') return '+';
  if (type === 'expense') return '−';
  return '';
}

export function transactionAmountClass(type: TransactionType): string {
  if (type === 'income') return 'text-[#16C784]';
  if (type === 'saving') return 'text-[#22B8CF]';
  return 'text-[#E67C7C]';
}

export function transactionKindLabel(type: TransactionType): string {
  if (type === 'income') return 'Receita';
  if (type === 'saving') return 'Aporte';
  return 'Despesa';
}
