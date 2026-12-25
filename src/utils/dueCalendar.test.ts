import assert from 'node:assert/strict';
import {
  buildDueAgenda,
  buildMonthGrid,
  formatDueAgendaLabel,
  relativeDueLabel,
} from './dueCalendar.ts';
import type { CreditCard, PayableBill } from '../domain/models.ts';
import { computeCardSummary } from './financeEngine.ts';

assert.equal(formatDueAgendaLabel('2027-01-10'), 'Dia 10 · Dom, 10/01/2027');
assert.equal(relativeDueLabel('2026-12-25', '2026-12-25'), 'Vence hoje');
assert.equal(relativeDueLabel('2026-12-28', '2026-12-25'), 'Vence em 3 dias');
assert.equal(relativeDueLabel('2026-12-22', '2026-12-25'), 'Vencida há 3 dias');

{
  const grid = buildMonthGrid('2027-01');
  assert.equal(grid[0]?.isoDate, null);
  assert.equal(grid.find((cell) => cell.day === 10)?.isoDate, '2027-01-10');
}

{
  const card: CreditCard = {
    id: 'of_picpay',
    ownerId: 'owner',
    institutionId: 'picpay',
    nickname: 'PicPay Card',
    creditLimit: 3200,
    closingDay: 3,
    dueDay: 10,
    syncedUsedAmount: 1059.5,
    syncedAvailableLimit: 2140.5,
    syncedDueDate: '2027-01-10',
    syncedCloseDate: '2027-01-03',
    syncedBillAmount: 1059.5,
    syncSource: 'open_finance',
    lastUpdatedAt: '2026-12-25T12:00:00.000Z',
  };
  const bill: PayableBill = {
    id: 'bill_luz',
    ownerId: 'owner',
    description: 'Conta de luz',
    amount: 186.4,
    dueDate: '2026-12-22',
    category: 'Moradia',
    kind: 'bill',
    status: 'pending',
    createdAt: '2026-12-01T12:00:00.000Z',
  };
  const summary = computeCardSummary(card, [], [], '2026-12-25');
  const agenda = buildDueAgenda({
    cards: [card],
    summaries: [summary],
    bills: [bill],
    today: '2026-12-25',
  });
  assert.equal(agenda.length, 2);
  assert.equal(agenda[0]?.title, 'Conta de luz');
  assert.equal(agenda[0]?.relativeLabel, 'Vencida há 3 dias');
  assert.equal(agenda[1]?.agendaLabel, 'Dia 10 · Dom, 10/01/2027');
  assert.equal(agenda[1]?.amount, 1059.5);
  assert.equal(agenda[1]?.closeDate, '2027-01-03');
}

console.log('dueCalendar tests passed');
