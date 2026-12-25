import type { BankAccount, Transaction } from '../domain/models.ts';
import { TRANSACTION_TYPE_LABELS, getInstitutionById } from '../data/institutions.ts';

function csvEscape(value: string): string {
  if (/[;"\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function formatAmountBR(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

function formatDateBR(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function buildTransactionsCsv(
  transactions: Transaction[],
  accounts: BankAccount[]
): string {
  const accountMap = new Map(accounts.map((account) => [account.id, account]));
  const header = ['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Instituição', 'Valor', 'Origem'];
  const rows = transactions.map((tx) => {
    const account = accountMap.get(tx.accountId);
    return [
      formatDateBR(tx.date),
      tx.description,
      TRANSACTION_TYPE_LABELS[tx.type],
      tx.category,
      account?.nickname ?? tx.accountId,
      account?.customInstitutionName || (account ? getInstitutionById(account.institutionId).shortName : ''),
      formatAmountBR(tx.amount),
      tx.source === 'open_finance' ? 'Open Finance' : tx.source === 'statement_import' ? 'Extrato' : 'Manual',
    ].map((cell) => csvEscape(String(cell)));
  });
  return `\uFEFF${[header.join(';'), ...rows.map((row) => row.join(';'))].join('\n')}`;
}

export function downloadTransactionsCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
