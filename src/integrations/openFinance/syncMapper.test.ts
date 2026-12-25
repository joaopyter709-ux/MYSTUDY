import assert from 'node:assert/strict';
import {
  isPluggyCreditAccount,
  mapPluggyCreditCardToDomain,
  mapPluggyCreditTransactionToPurchase,
  resolveCreditLimit,
} from './syncMapper.ts';

assert.equal(isPluggyCreditAccount('CREDIT', 'CREDIT_CARD'), true);
assert.equal(isPluggyCreditAccount('BANK', 'CHECKING_ACCOUNT'), false);

assert.equal(
  resolveCreditLimit({
    creditLimit: 51800,
    availableCreditLimit: 51300,
    usedAmount: 142.41,
  }),
  51800
);
assert.equal(
  resolveCreditLimit({
    creditLimit: null,
    availableCreditLimit: 3500,
    usedAmount: 1500,
  }),
  5000
);

{
  const card = mapPluggyCreditCardToDomain({
    ownerId: 'user_real_owner_1',
    connectorName: 'Itaú',
    snapshot: {
      externalAccountId: 'acc-credit-1',
      itemId: 'item-1',
      name: 'Itau Uniclass Mastercard Platinum',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      balance: 142.41,
      currency: 'BRL',
      lastUpdatedAt: '2026-12-25T12:00:00.000Z',
      creditData: {
        creditLimit: 51800,
        availableCreditLimit: 51300,
        balanceCloseDate: '2026-12-08',
        balanceDueDate: '2026-12-17',
        brand: 'MASTERCARD',
      },
    },
  });
  assert.equal(card.institutionId, 'itau');
  assert.equal(card.creditLimit, 51800);
  assert.equal(card.syncedUsedAmount, 142.41);
  assert.equal(card.closingDay, 8);
  assert.equal(card.dueDay, 17);
  assert.equal(card.syncSource, 'open_finance');
}

{
  const purchase = mapPluggyCreditTransactionToPurchase({
    ownerId: 'user_real_owner_1',
    cardId: 'of_acccredit1',
    snapshot: {
      externalTransactionId: 'tx-card-1',
      externalAccountId: 'acc-credit-1',
      description: 'Padaria',
      amount: 32.5,
      date: '2026-12-20T00:00:00.000Z',
      type: 'DEBIT',
      category: 'Food',
      installmentCount: 1,
    },
  });
  assert.ok(purchase);
  assert.equal(purchase?.amount, 32.5);
  assert.equal(purchase?.cardId, 'of_acccredit1');
}

{
  const payment = mapPluggyCreditTransactionToPurchase({
    ownerId: 'user_real_owner_1',
    cardId: 'of_acccredit1',
    snapshot: {
      externalTransactionId: 'tx-card-pay',
      externalAccountId: 'acc-credit-1',
      description: 'Pagamento recebido',
      amount: -142.41,
      date: '2026-12-21T00:00:00.000Z',
      type: 'CREDIT',
      category: null,
    },
  });
  assert.equal(payment, null);
}

console.log('syncMapper tests passed');
