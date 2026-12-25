import type { BankAccount, CardInstallment, CardPurchase, CreditCard, Transaction } from '../../domain/models.ts';
import type { OpenFinanceConnectionRecord } from './types.ts';
import {
  fetchAuthorizedAccounts,
  fetchAuthorizedCreditBills,
  fetchAuthorizedItem,
  fetchAuthorizedTransactions,
} from './openFinanceClient.ts';
import {
  detectInstitutionFromName,
  isPluggyCreditAccount,
  mapPluggyAccountToDomain,
  mapPluggyCreditCardToDomain,
  mapPluggyCreditTransactionToPurchase,
  mapPluggyTransactionToDomain,
  mapPurchaseToInstallment,
} from './syncMapper.ts';
import {
  deleteBankAccountDoc,
  loadOpenFinanceConnections,
  saveOpenFinanceConnectionDoc,
  upsertOpenFinanceAccountDoc,
  upsertOpenFinanceCardInstallmentDoc,
  upsertOpenFinanceCardPurchaseDoc,
  upsertOpenFinanceCreditCardDoc,
  upsertOpenFinanceTransactionDoc,
} from '../../lib/firestoreRepository.ts';

export interface SyncItemResult {
  connection: OpenFinanceConnectionRecord;
  connectorName: string;
  accounts: BankAccount[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  transactions: Transaction[];
}

export interface SyncAllResult {
  connections: OpenFinanceConnectionRecord[];
  accounts: BankAccount[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  transactions: Transaction[];
  syncedItems: number;
  failedItems: number;
  syncedAt: string;
}

/**
 * Fetches authoritative balances and recent transactions for a single authorized Pluggy item
 * and idempotently persists them into Firestore (recreating deleted accounts and restoring real balances).
 */
export async function syncSingleOpenFinanceItem(params: {
  uid: string;
  itemId: string;
  idToken: string;
}): Promise<SyncItemResult> {
  const { uid, itemId, idToken } = params;
  const cleanItemId = itemId.trim();

  const itemInfo = await fetchAuthorizedItem(cleanItemId, idToken);
  const itemStatus = `${itemInfo.status ?? ''} ${itemInfo.executionStatus ?? ''}`.toUpperCase();
  const consentExpired =
    Boolean(itemInfo.consentExpiresAt) && String(itemInfo.consentExpiresAt).slice(0, 10) < new Date().toISOString().slice(0, 10);
  if (
    consentExpired ||
    itemStatus.includes('LOGIN_ERROR') ||
    itemStatus.includes('INVALID_CREDENTIALS') ||
    itemStatus.includes('WAITING_USER')
  ) {
    const failed: OpenFinanceConnectionRecord = {
      itemId: itemInfo.itemId,
      ownerId: uid,
      institutionId: detectInstitutionFromName(itemInfo.connectorName).institutionId,
      provider: 'pluggy',
      status: consentExpired ? 'expired' : 'error',
      consentExpiresAt: itemInfo.consentExpiresAt,
      lastSyncedAt: new Date().toISOString(),
      authorizedAccountIds: [],
    };
    await saveOpenFinanceConnectionDoc(uid, failed);
    throw new Error(
      consentExpired
        ? 'O consentimento desta instituição expirou. Reconecte o banco para continuar.'
        : 'A conexão com esta instituição precisa ser renovada. Use Reconectar.'
    );
  }
  const accountsPayload = await fetchAuthorizedAccounts(cleanItemId, idToken);
  const detected = detectInstitutionFromName(itemInfo.connectorName);

  const mappedAccounts: BankAccount[] = [];
  const mappedCards: CreditCard[] = [];
  const mappedPurchases: CardPurchase[] = [];
  const mappedInstallments: CardInstallment[] = [];
  const creditSnapshots: typeof accountsPayload.accounts = [];
  const cardsByExternalId = new Map<string, CreditCard>();

  for (const snap of accountsPayload.accounts) {
    if (isPluggyCreditAccount(snap.type, snap.subtype)) {
      const card = mapPluggyCreditCardToDomain({
        ownerId: uid,
        connectorName: itemInfo.connectorName,
        snapshot: snap,
      });
      creditSnapshots.push(snap);
      mappedCards.push(card);
      cardsByExternalId.set(snap.externalAccountId, card);
    } else {
      mappedAccounts.push(
        mapPluggyAccountToDomain({
          ownerId: uid,
          connectorName: itemInfo.connectorName,
          snapshot: snap,
        })
      );
    }
  }

  // Upsert accounts first so Firestore referential integrity exists() passes for transactions.
  // If an account was deleted or had its balance cleared/zeroed, this restores its real balance.
  for (const acc of mappedAccounts) {
    await upsertOpenFinanceAccountDoc(uid, acc);
  }

  for (let index = 0; index < mappedCards.length; index += 1) {
    const card = mappedCards[index];
    const snap = creditSnapshots[index];
    if (!card || !snap) continue;

    try {
      const billsPayload = await fetchAuthorizedCreditBills({
        itemId: cleanItemId,
        accountId: snap.externalAccountId,
        idToken,
      });
      const datedBills = [...billsPayload.bills]
        .filter((bill) => bill.dueDate)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const todayIso = new Date().toISOString().slice(0, 10);
      const latestBill =
        datedBills.find((bill) => bill.dueDate >= todayIso) ?? datedBills[datedBills.length - 1];
      if (latestBill) {
        const dueDay = Number(latestBill.dueDate.slice(8, 10));
        const closeDay = latestBill.billClosingDate
          ? Number(latestBill.billClosingDate.slice(8, 10))
          : card.closingDay;
        if (dueDay >= 1 && dueDay <= 28) card.dueDay = dueDay;
        if (closeDay >= 1 && closeDay <= 28) card.closingDay = closeDay;
        if (/^\d{4}-\d{2}-\d{2}$/.test(latestBill.dueDate)) card.syncedDueDate = latestBill.dueDate;
        if (latestBill.billClosingDate && /^\d{4}-\d{2}-\d{2}$/.test(latestBill.billClosingDate)) {
          card.syncedCloseDate = latestBill.billClosingDate;
        }
        if (latestBill.totalAmount > 0) {
          card.syncedBillAmount = latestBill.totalAmount;
          if (!(card.syncedUsedAmount && card.syncedUsedAmount > 0)) {
            card.syncedUsedAmount = latestBill.totalAmount;
          }
        }
      }
    } catch {
      // Bills are optional; creditData and the card balance still populate the Cartões section.
    }

    try {
      await upsertOpenFinanceCreditCardDoc(uid, card);
      // Previously misclassified credit products may still exist as wallet accounts.
      await deleteBankAccountDoc(uid, card.id).catch(() => {});
    } catch {
      // Old deployed rules may deny creditCards. Keep the connected product visible as a card in memory.
    }
  }

  const today = new Date();
  const historyStart = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000);
  const fromDate = historyStart.toISOString().slice(0, 10);
  const toDate = today.toISOString().slice(0, 10);

  const mappedTransactions: Transaction[] = [];
  for (const rawAcc of accountsPayload.accounts) {
    if (isPluggyCreditAccount(rawAcc.type, rawAcc.subtype)) {
      const card = cardsByExternalId.get(rawAcc.externalAccountId);
      if (!card) continue;
      try {
        const txPayload = await fetchAuthorizedTransactions({
          itemId: cleanItemId,
          accountId: rawAcc.externalAccountId,
          from: fromDate,
          to: toDate,
          idToken,
        });
        for (const rawTx of txPayload.transactions) {
          const purchase = mapPluggyCreditTransactionToPurchase({
            ownerId: uid,
            cardId: card.id,
            snapshot: rawTx,
          });
          if (!purchase) continue;
          mappedPurchases.push(purchase);
          mappedInstallments.push(
            mapPurchaseToInstallment({
              ownerId: uid,
              card,
              purchase,
            })
          );
        }
      } catch {
        // Keep syncing remaining cards even if one product's purchases are unavailable.
      }
      continue;
    }

    const domainAcc = mapPluggyAccountToDomain({
      ownerId: uid,
      connectorName: itemInfo.connectorName,
      snapshot: rawAcc,
    });
    try {
      const txPayload = await fetchAuthorizedTransactions({
        itemId: cleanItemId,
        accountId: rawAcc.externalAccountId,
        from: fromDate,
        to: toDate,
        idToken,
      });
      for (const rawTx of txPayload.transactions) {
        const domainTx = mapPluggyTransactionToDomain({
          ownerId: uid,
          accountId: domainAcc.id,
          snapshot: rawTx,
        });
        if (domainTx) mappedTransactions.push(domainTx);
      }
    } catch {
      // Keep syncing remaining accounts even if one product is unavailable
    }
  }

  for (const tx of mappedTransactions) {
    await upsertOpenFinanceTransactionDoc(uid, tx).catch(() => {});
  }
  for (const purchase of mappedPurchases) {
    await upsertOpenFinanceCardPurchaseDoc(uid, purchase).catch(() => {});
  }
  for (const installment of mappedInstallments) {
    await upsertOpenFinanceCardInstallmentDoc(uid, installment).catch(() => {});
  }

  const connRecord: OpenFinanceConnectionRecord = {
    itemId: itemInfo.itemId,
    ownerId: uid,
    institutionId: detected.institutionId,
    provider: 'pluggy',
    status: 'active',
    consentExpiresAt: itemInfo.consentExpiresAt,
    lastSyncedAt: new Date().toISOString(),
    authorizedAccountIds: [...mappedAccounts.map((a) => a.id), ...mappedCards.map((c) => c.id)],
  };

  await saveOpenFinanceConnectionDoc(uid, connRecord);

  return {
    connection: connRecord,
    connectorName: itemInfo.connectorName,
    accounts: mappedAccounts,
    creditCards: mappedCards,
    cardPurchases: mappedPurchases,
    cardInstallments: mappedInstallments,
    transactions: mappedTransactions,
  };
}

/**
 * Loads all active Open Finance connections for the user and re-syncs every connected account
 * against the provider so cleared or deleted balances reappear automatically.
 */
export async function syncAllOpenFinanceConnections(params: {
  uid: string;
  idToken: string;
  knownConnections?: OpenFinanceConnectionRecord[];
}): Promise<SyncAllResult> {
  const { uid, idToken, knownConnections } = params;
  const sourceConnections =
    knownConnections && knownConnections.length > 0
      ? knownConnections
      : await loadOpenFinanceConnections(uid);

  const activeConnections = sourceConnections.filter((c) => c.status === 'active');
  const updatedConnections: OpenFinanceConnectionRecord[] = [];
  const allAccounts: BankAccount[] = [];
  const allCreditCards: CreditCard[] = [];
  const allPurchases: CardPurchase[] = [];
  const allInstallments: CardInstallment[] = [];
  const allTransactions: Transaction[] = [];
  let syncedItems = 0;
  let failedItems = 0;

  for (const conn of activeConnections) {
    try {
      const result = await syncSingleOpenFinanceItem({
        uid,
        itemId: conn.itemId,
        idToken,
      });
      updatedConnections.push(result.connection);
      allAccounts.push(...result.accounts);
      allCreditCards.push(...result.creditCards);
      allPurchases.push(...result.cardPurchases);
      allInstallments.push(...result.cardInstallments);
      allTransactions.push(...result.transactions);
      syncedItems += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const status = message.includes('expirou') ? 'expired' : 'error';
      const failed = { ...conn, status, lastSyncedAt: new Date().toISOString() } as OpenFinanceConnectionRecord;
      updatedConnections.push(failed);
      await saveOpenFinanceConnectionDoc(uid, failed).catch(() => {});
      failedItems += 1;
    }
  }

  return {
    connections: updatedConnections,
    accounts: allAccounts,
    creditCards: allCreditCards,
    cardPurchases: allPurchases,
    cardInstallments: allInstallments,
    transactions: allTransactions,
    syncedItems,
    failedItems,
    syncedAt: new Date().toISOString(),
  };
}
