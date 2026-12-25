import type { TransactionType } from '../domain/models.ts';

export function transactionAmountPrefix(type: TransactionType): string {
  if (type === 'income') return '+';
  if (type === 'expense') return '−';
  if (type === 'transfer') return '↔ ';
  return '';
}

export function transactionAmountClass(type: TransactionType): string {
  if (type === 'income') return 'text-[#16C784]';
  if (type === 'saving') return 'text-[#22B8CF]';
  if (type === 'transfer') return 'text-[#5ED4E6]';
  return 'text-[#E67C7C]';
}

export function transactionKindLabel(type: TransactionType): string {
  if (type === 'income') return 'Receita';
  if (type === 'saving') return 'Aporte';
  if (type === 'transfer') return 'Transferência';
  return 'Despesa';
}
