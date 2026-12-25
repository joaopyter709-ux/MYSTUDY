import type { BankAccount, CreditCard, Transaction } from '../../domain/models.ts';
import type { OpenFinanceConnectionRecord } from './types.ts';
import {
  fetchAuthorizedAccounts,
  fetchAuthorizedItem,
  fetchAuthorizedTransactions,
} from './openFinanceClient.ts';
import {
  detectInstitutionFromName,
  isPluggyCreditAccount,
  mapPluggyAccountToDomain,
  mapPluggyCreditCardToDomain,
  mapPluggyTransactionToDomain,
} from './syncMapper.ts';
import {
  deleteBankAccountDoc,
  loadOpenFinanceConnections,
  saveOpenFinanceConnectionDoc,
  upsertOpenFinanceAccountDoc,
  upsertOpenFinanceCreditCardDoc,
  upsertOpenFinanceTransactionDoc,
} from '../../lib/firestoreRepository.ts';

export interface SyncItemResult {
  connection: OpenFinanceConnectionRecord;
  connectorName: string;
  accounts: BankAccount[];
  creditCards: CreditCard[];
  transactions: Transaction[];
}

export interface SyncAllResult {
  connections: OpenFinanceConnectionRecord[];
  accounts: BankAccount[];
  creditCards: CreditCard[];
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
  const accountsPayload = await fetchAuthorizedAccounts(cleanItemId, idToken);
  const detected = detectInstitutionFromName(itemInfo.connectorName);

  const mappedAccounts: BankAccount[] = [];
  const mappedCards: CreditCard[] = [];
  for (const snap of accountsPayload.accounts) {
    if (isPluggyCreditAccount(snap.type, snap.subtype)) {
      mappedCards.push(
        mapPluggyCreditCardToDomain({
          ownerId: uid,
          connectorName: itemInfo.connectorName,
          snapshot: snap,
        })
      );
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
  for (const card of mappedCards) {
    await upsertOpenFinanceCreditCardDoc(uid, card);
    // Previously misclassified credit products may still exist as wallet accounts.
    await deleteBankAccountDoc(uid, card.id).catch(() => {});
  }

  const today = new Date();
  const ninetyDaysAgo = new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000);
  const fromDate = ninetyDaysAgo.toISOString().slice(0, 10);
  const toDate = today.toISOString().slice(0, 10);

  const mappedTransactions: Transaction[] = [];
  for (const rawAcc of accountsPayload.accounts) {
    if (isPluggyCreditAccount(rawAcc.type, rawAcc.subtype)) continue;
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
      for (const rawTx of txPayload.transactions.slice(0, 40)) {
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
      allTransactions.push(...result.transactions);
      syncedItems += 1;
    } catch {
      updatedConnections.push(conn);
      failedItems += 1;
    }
  }

  return {
    connections: updatedConnections,
    accounts: allAccounts,
    creditCards: allCreditCards,
    transactions: allTransactions,
    syncedItems,
    failedItems,
    syncedAt: new Date().toISOString(),
  };
}
