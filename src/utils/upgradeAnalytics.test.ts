import assert from 'node:assert/strict';
import type { BankAccount, PayableBill, Transaction } from '../domain/models.ts';
import { projectedRemainingBalance, groupBills, overdueBills } from './billsPlanning.ts';
import { suggestTransactionCategory, recategorizeOpenFinanceTransactions } from './categorize.ts';
import { buildTransactionsCsv } from './csvExport.ts';
import { detectRecurringExpenses, buildFinanceInsights } from './insights.ts';
import { buildCashflowSummary, resolveCashflowRange } from './periodAnalytics.ts';

function tx(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amount' | 'date' | 'description'>): Transaction {
  return {
    ownerId: 'owner',
    accountId: 'acc_1',
    category: 'Outros',
    createdAt: '2026-12-25T12:00:00.000Z',
    source: 'open_finance',
    ...partial,
  };
}

assert.equal(suggestTransactionCategory('IFOOD *RESTAURANTE', null, false), 'Alimentação');
assert.equal(suggestTransactionCategory('NETFLIX.COM', null, false), 'Assinaturas');
assert.equal(suggestTransactionCategory('UBER TRIP', null, false), 'Transporte');
assert.equal(suggestTransactionCategory('PAGAMENTO SALARIO', null, true), 'Salário');

{
  const recategorized = recategorizeOpenFinanceTransactions([
    tx({ id: '1', type: 'expense', amount: 32, date: '2026-12-20', description: 'Drogasil Centro', category: 'Outros' }),
    tx({ id: '2', type: 'expense', amount: 10, date: '2026-12-20', description: 'Drogasil Centro', category: 'Lazer', source: 'manual' }),
  ]);
  assert.equal(recategorized[0]?.category, 'Saúde');
  assert.equal(recategorized[1]?.category, 'Lazer');
}

{
  const range = resolveCashflowRange('month', '2026-12-25');
  assert.equal(range.from, '2026-12-01');
  assert.equal(range.to, '2026-12-31');
  const summary = buildCashflowSummary(
    [
      tx({ id: 'in', type: 'income', amount: 2000, date: '2026-12-05', description: 'Salario' }),
      tx({ id: 'out', type: 'expense', amount: 350, date: '2026-12-10', description: 'Mercado' }),
      tx({ id: 'old', type: 'expense', amount: 90, date: '2026-11-10', description: 'Mercado' }),
    ],
    'month',
    '2026-12-25'
  );
  assert.equal(summary.totalIncome, 2000);
  assert.equal(summary.totalExpense, 350);
  assert.equal(summary.net, 1650);
  assert.equal(summary.series.find((point) => point.key === '2026-12-10')?.expense, 350);
}

{
  const recurring = detectRecurringExpenses([
    tx({ id: 'n1', type: 'expense', amount: 55.9, date: '2026-10-08', description: 'NETFLIX.COM', category: 'Assinaturas' }),
    tx({ id: 'n2', type: 'expense', amount: 55.9, date: '2026-11-08', description: 'NETFLIX.COM', category: 'Assinaturas' }),
    tx({ id: 'n3', type: 'expense', amount: 55.9, date: '2026-12-08', description: 'NETFLIX.COM', category: 'Assinaturas' }),
    tx({ id: 'x1', type: 'expense', amount: 20, date: '2026-12-01', description: 'Padaria' }),
  ]);
  assert.equal(recurring.length, 1);
  assert.equal(recurring[0]?.averageAmount, 55.9);
}

{
  const insights = buildFinanceInsights(
    [
      tx({ id: 'a', type: 'expense', amount: 200, date: '2026-12-04', description: 'Mercado', category: 'Alimentação' }),
      tx({ id: 'b', type: 'expense', amount: 80, date: '2026-12-06', description: 'Uber', category: 'Transporte' }),
      tx({ id: 'c', type: 'expense', amount: 50, date: '2026-11-06', description: 'Uber', category: 'Transporte' }),
    ],
    'month',
    '2026-12-25'
  );
  assert.equal(insights.topCategories[0]?.category, 'Alimentação');
  assert.equal(insights.comparison.currentExpense, 280);
  assert.equal(insights.comparison.previousExpense, 50);
}

{
  const bills: PayableBill[] = [
    {
      id: 'bill_luz',
      ownerId: 'owner',
      description: 'Luz',
      amount: 180,
      dueDate: '2026-12-22',
      category: 'Moradia',
      kind: 'bill',
      status: 'pending',
      createdAt: '2026-12-01T12:00:00.000Z',
    },
    {
      id: 'bill_net',
      ownerId: 'owner',
      description: 'Internet',
      amount: 120,
      dueDate: '2026-12-28',
      category: 'Assinaturas',
      kind: 'bill',
      status: 'pending',
      createdAt: '2026-12-01T12:00:00.000Z',
    },
  ];
  assert.equal(projectedRemainingBalance(2000, bills), 1700);
  assert.equal(overdueBills(bills, '2026-12-25').length, 1);
  assert.equal(groupBills(bills, 'month')[0]?.total, 300);
}

{
  const accounts: BankAccount[] = [
    {
      id: 'acc_1',
      ownerId: 'owner',
      institutionId: 'nubank',
      nickname: 'Conta principal',
      type: 'checking',
      balance: 1000,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: '2026-12-25T12:00:00.000Z',
    },
  ];
  const csv = buildTransactionsCsv(
    [tx({ id: 'csv1', type: 'expense', amount: 12.5, date: '2026-12-25', description: 'Padaria; centro', category: 'Alimentação' })],
    accounts
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Data;Descrição;Tipo;Categoria;Conta;Instituição;Valor;Origem'));
  assert.ok(csv.includes('Nubank'));
  assert.ok(csv.includes('25/12/2026'));
  assert.ok(csv.includes('12,50'));
  assert.ok(csv.includes('"Padaria; centro"'));
}

console.log('upgradeAnalytics tests passed');
