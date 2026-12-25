import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  BankAccount,
  FinanceDataset,
  HistoricalSnapshot,
  PayableBill,
  PeriodFilter,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from '../domain/models.ts';
import type { OpenFinanceConnectionRecord } from '../integrations/openFinance/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

// Constraints synchronized verbatim with firebase-blueprint.json & firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_PATTERN = /^\d{4}-\d{2}$/;
const CURRENT_SCHEMA_VERSION = 1;

function clip(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function assertValidId(value: string, maxLen = 128, minLen = 1): string {
  const clean = value.trim();
  if (clean.length < minLen || clean.length > maxLen || !ID_PATTERN.test(clean)) {
    throw new Error('Identificador inválido para persistência.');
  }
  return clean;
}

function safeIsoTimestamp(value?: string): string {
  const raw = (value ?? new Date().toISOString()).trim();
  return clip(raw.length >= 10 ? raw : new Date().toISOString(), 40);
}

function safeIsoDate(value?: string): string {
  const raw = (value ?? '').trim();
  if (ISO_DATE_PATTERN.test(raw)) return raw;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function safeNumber(value: number, min = -1_000_000_000, max = 1_000_000_000): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value));
}

function userRootRef(uid: string) {
  return doc(db, 'users', uid);
}

function profileDocRef(uid: string) {
  return doc(db, 'users', uid, 'private', 'profile');
}

function prefsDocRef(uid: string) {
  return doc(db, 'users', uid, 'settings', 'preferences');
}

/**
 * Ensures root workspace, isolated private profile, and preferences exist for the signed-in user.
 * Never stores banking credentials or secrets.
 */
export async function ensureUserWorkspace(user: User): Promise<{
  demoSeeded: boolean;
  displayName: string;
  preferences: UserPreferences;
}> {
  const uid = assertValidId(user.uid);
  const email = clip(user.email ?? '', 254);
  const rawDisplayName = user.displayName?.trim() || email.split('@')[0] || 'Titular';
  const displayName = clip(rawDisplayName, 80);

  const rootPath = `users/${uid}`;
  let demoSeeded = false;

  try {
    const rootSnap = await getDoc(userRootRef(uid));
    if (!rootSnap.exists()) {
      await setDoc(userRootRef(uid), {
        ownerId: uid,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        demoSeeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      demoSeeded = Boolean(rootSnap.data().demoSeeded);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, rootPath);
  }

  const profilePath = `users/${uid}/private/profile`;
  try {
    const profSnap = await getDoc(profileDocRef(uid));
    if (!profSnap.exists() && email) {
      await setDoc(profileDocRef(uid), {
        ownerId: uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  const prefsPath = `users/${uid}/settings/preferences`;
  let preferences: UserPreferences = {
    displayName,
    hideBalances: false,
    currency: 'BRL',
    defaultPeriod: '6m',
  };

  try {
    const prefSnap = await getDoc(prefsDocRef(uid));
    if (!prefSnap.exists()) {
      await setDoc(prefsDocRef(uid), {
        ownerId: uid,
        hideBalances: false,
        currency: 'BRL',
        defaultPeriod: '6m',
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = prefSnap.data();
      preferences = {
        displayName,
        hideBalances: Boolean(data.hideBalances),
        currency: 'BRL',
        defaultPeriod:
          data.defaultPeriod === '12m' || data.defaultPeriod === 'year'
            ? data.defaultPeriod
            : '6m',
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefsPath);
  }

  return { demoSeeded, displayName, preferences };
}

/**
 * Loads the signed-in owner's complete dataset via bounded one-time queries.
 * Always filters by ownerId to satisfy Pillar 8 rule enforcement.
 */
export async function loadUserFinanceDataset(user: User): Promise<{
  dataset: FinanceDataset;
  demoSeeded: boolean;
}> {
  const uid = assertValidId(user.uid);
  const { demoSeeded, preferences } = await ensureUserWorkspace(user);

  const accountsPath = `users/${uid}/accounts`;
  const txPath = `users/${uid}/transactions`;
  const goalsPath = `users/${uid}/savingsGoals`;
  const billsPath = `users/${uid}/bills`;
  const historyPath = `users/${uid}/history`;

  let accounts: BankAccount[] = [];
  let transactions: Transaction[] = [];
  let savingsGoals: SavingsGoal[] = [];
  let bills: PayableBill[] = [];
  let history: HistoricalSnapshot[] = [];

  try {
    const snap = await getDocs(
      query(collection(db, accountsPath), where('ownerId', '==', uid), limit(50))
    );
    accounts = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        institutionId: String(data.institutionId),
        ...(typeof data.customInstitutionName === 'string'
          ? { customInstitutionName: data.customInstitutionName }
          : {}),
        nickname: String(data.nickname),
        type: data.type as BankAccount['type'],
        balance: Number(data.balance ?? 0),
        currency: 'BRL',
        includeInNetWorth: Boolean(data.includeInNetWorth),
        syncSource:
          data.syncSource === 'open_finance' || data.syncSource === 'statement_import'
            ? data.syncSource
            : 'manual',
        lastUpdatedAt: String(data.lastUpdatedAt ?? new Date().toISOString()),
        ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, accountsPath);
  }

  try {
    const snap = await getDocs(
      query(collection(db, txPath), where('ownerId', '==', uid), limit(200))
    );
    transactions = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          ownerId: String(data.ownerId),
          accountId: String(data.accountId),
          type: data.type as Transaction['type'],
          category: data.category as Transaction['category'],
          description: String(data.description),
          amount: Number(data.amount ?? 0),
          date: String(data.date),
          createdAt:
            typeof data.createdAt?.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : new Date().toISOString(),
          source:
            data.source === 'open_finance' || data.source === 'statement_import'
              ? data.source
              : ('manual' as const),
          ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, txPath);
  }

  try {
    const snap = await getDocs(
      query(collection(db, goalsPath), where('ownerId', '==', uid), limit(40))
    );
    savingsGoals = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        accountId: String(data.accountId),
        name: String(data.name),
        targetAmount: Number(data.targetAmount ?? 0),
        currentAmount: Number(data.currentAmount ?? 0),
        targetDate: String(data.targetDate),
        category: String(data.category),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, goalsPath);
  }

  try {
    const snap = await getDocs(
      query(collection(db, billsPath), where('ownerId', '==', uid), limit(80))
    );
    bills = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          ownerId: String(data.ownerId),
          description: String(data.description),
          amount: Number(data.amount ?? 0),
          dueDate: String(data.dueDate),
          category: data.category as PayableBill['category'],
          kind:
            data.kind === 'credit_card' || data.kind === 'debt' || data.kind === 'expense'
              ? data.kind
              : 'bill',
          status: data.status === 'paid' ? 'paid' : 'pending',
          ...(typeof data.accountId === 'string' ? { accountId: data.accountId } : {}),
          ...(typeof data.paidAt === 'string' ? { paidAt: data.paidAt } : {}),
          ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
          createdAt:
            typeof data.createdAt?.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : new Date().toISOString(),
        } satisfies PayableBill;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, billsPath);
  }

  try {
    const snap = await getDocs(
      query(collection(db, historyPath), where('ownerId', '==', uid), limit(24))
    );
    history = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          ownerId: String(data.ownerId),
          monthKey: String(data.monthKey),
          label: String(data.label),
          totalNetWorth: Number(data.totalNetWorth ?? 0),
          checkingTotal: Number(data.checkingTotal ?? 0),
          savingsTotal: Number(data.savingsTotal ?? 0),
          investmentTotal: Number(data.investmentTotal ?? 0),
          income: Number(data.income ?? 0),
          expense: Number(data.expense ?? 0),
          saved: Number(data.saved ?? 0),
        };
      })
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }

  return {
    demoSeeded,
    dataset: {
      ownerId: uid,
      accounts,
      transactions,
      savingsGoals,
      bills,
      history,
      preferences,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
  };
}

/**
 * Persists user privacy/period preferences.
 */
export async function saveUserPreferences(
  uid: string,
  updates: { hideBalances: boolean; defaultPeriod: PeriodFilter }
): Promise<void> {
  const safeUid = assertValidId(uid);
  const path = `users/${safeUid}/settings/preferences`;
  try {
    await updateDoc(prefsDocRef(safeUid), {
      hideBalances: Boolean(updates.hideBalances),
      defaultPeriod: updates.defaultPeriod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createBankAccountDoc(uid: string, account: BankAccount): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(account.id);
  const path = `users/${safeUid}/accounts/${safeId}`;
  const payload: Record<string, unknown> = {
    id: safeId,
    ownerId: safeUid,
    institutionId: assertValidId(account.institutionId, 40),
    nickname: clip(account.nickname || 'Conta', 60),
    type: account.type,
    balance: safeNumber(account.balance),
    currency: 'BRL',
    includeInNetWorth: Boolean(account.includeInNetWorth),
    syncSource: account.syncSource,
    lastUpdatedAt: safeIsoTimestamp(account.lastUpdatedAt),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (account.customInstitutionName?.trim()) {
    payload.customInstitutionName = clip(account.customInstitutionName, 60);
  }
  if (account.notes?.trim()) {
    payload.notes = clip(account.notes, 280);
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'accounts', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBankAccountDoc(
  uid: string,
  account: BankAccount
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(account.id);
  const path = `users/${safeUid}/accounts/${safeId}`;
  const payload: Record<string, unknown> = {
    institutionId: assertValidId(account.institutionId, 40),
    nickname: clip(account.nickname || 'Conta', 60),
    type: account.type,
    balance: safeNumber(account.balance),
    includeInNetWorth: Boolean(account.includeInNetWorth),
    lastUpdatedAt: safeIsoTimestamp(account.lastUpdatedAt),
    updatedAt: serverTimestamp(),
  };
  if (account.customInstitutionName?.trim()) {
    payload.customInstitutionName = clip(account.customInstitutionName, 60);
  }
  if (account.notes?.trim()) {
    payload.notes = clip(account.notes, 280);
  }

  try {
    await updateDoc(doc(db, 'users', safeUid, 'accounts', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAccountBalanceDoc(
  uid: string,
  accountId: string,
  newBalance: number,
  lastUpdatedAt: string
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(accountId);
  const path = `users/${safeUid}/accounts/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'accounts', safeId), {
      balance: safeNumber(newBalance),
      lastUpdatedAt: safeIsoTimestamp(lastUpdatedAt),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAccountIncludeDoc(
  uid: string,
  accountId: string,
  includeInNetWorth: boolean
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(accountId);
  const path = `users/${safeUid}/accounts/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'accounts', safeId), {
      includeInNetWorth: Boolean(includeInNetWorth),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBankAccountDoc(uid: string, accountId: string): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(accountId);
  const path = `users/${safeUid}/accounts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'accounts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTransactionDoc(uid: string, tx: Transaction): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(tx.id);
  const path = `users/${safeUid}/transactions/${safeId}`;
  const payload: Record<string, unknown> = {
    id: safeId,
    ownerId: safeUid,
    accountId: assertValidId(tx.accountId),
    type: tx.type,
    category: clip(tx.category || 'Outros', 40),
    description: clip(tx.description || 'Movimentação', 120),
    amount: safeNumber(Math.abs(tx.amount), 0.01),
    date: safeIsoDate(tx.date),
    source: tx.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (tx.notes?.trim()) {
    payload.notes = clip(tx.notes, 280);
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'transactions', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransactionDoc(uid: string, tx: Transaction): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(tx.id);
  const path = `users/${safeUid}/transactions/${safeId}`;
  const payload: Record<string, unknown> = {
    accountId: assertValidId(tx.accountId),
    type: tx.type,
    category: clip(tx.category || 'Outros', 40),
    description: clip(tx.description || 'Movimentação', 120),
    amount: safeNumber(Math.abs(tx.amount), 0.01),
    date: safeIsoDate(tx.date),
    updatedAt: serverTimestamp(),
  };
  if (tx.notes?.trim()) {
    payload.notes = clip(tx.notes, 280);
  }

  try {
    await updateDoc(doc(db, 'users', safeUid, 'transactions', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionDoc(uid: string, txId: string): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(txId);
  const path = `users/${safeUid}/transactions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'transactions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createGoalDoc(uid: string, goal: SavingsGoal): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(goal.id);
  const path = `users/${safeUid}/savingsGoals/${safeId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'savingsGoals', safeId), {
      id: safeId,
      ownerId: safeUid,
      accountId: assertValidId(goal.accountId),
      name: clip(goal.name || 'Meta', 80),
      targetAmount: safeNumber(Math.abs(goal.targetAmount), 0.01),
      currentAmount: safeNumber(Math.max(0, goal.currentAmount), 0),
      targetDate: safeIsoDate(goal.targetDate),
      category: clip(goal.category || 'Patrimônio', 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGoalContributionDoc(
  uid: string,
  goalId: string,
  nextCurrentAmount: number
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(goalId);
  const path = `users/${safeUid}/savingsGoals/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'savingsGoals', safeId), {
      currentAmount: safeNumber(Math.max(0, nextCurrentAmount), 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function billPayload(uid: string, bill: PayableBill, forUpdate: boolean): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: assertValidId(bill.id),
    ownerId: uid,
    description: clip(bill.description || 'Conta a pagar', 120),
    amount: safeNumber(Math.abs(bill.amount), 0.01),
    dueDate: safeIsoDate(bill.dueDate),
    category: clip(bill.category || 'Outros', 40),
    kind: bill.kind,
    status: bill.status === 'paid' ? 'paid' : 'pending',
    updatedAt: serverTimestamp(),
  };
  if (bill.accountId) payload.accountId = assertValidId(bill.accountId);
  else if (forUpdate) payload.accountId = deleteField();
  if (bill.paidAt) payload.paidAt = safeIsoDate(bill.paidAt);
  else if (forUpdate) payload.paidAt = deleteField();
  if (bill.notes?.trim()) payload.notes = clip(bill.notes, 280);
  else if (forUpdate) payload.notes = deleteField();
  return payload;
}

export async function createBillDoc(uid: string, bill: PayableBill): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(bill.id);
  const path = `users/${safeUid}/bills/${safeId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'bills', safeId), {
      ...billPayload(safeUid, bill, false),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBillDoc(uid: string, bill: PayableBill): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(bill.id);
  const path = `users/${safeUid}/bills/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'bills', safeId), billPayload(safeUid, bill, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBillDoc(uid: string, billId: string): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(billId);
  const path = `users/${safeUid}/bills/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'bills', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteGoalDoc(uid: string, goalId: string): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(goalId);
  const path = `users/${safeUid}/savingsGoals/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'savingsGoals', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Loads non-secret Open Finance consent metadata scoped to the owner.
 */
export async function loadOpenFinanceConnections(
  uid: string
): Promise<OpenFinanceConnectionRecord[]> {
  const safeUid = assertValidId(uid);
  const path = `users/${safeUid}/openFinanceConnections`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', safeUid), limit(25))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        itemId: String(data.itemId),
        ownerId: String(data.ownerId),
        institutionId: String(data.institutionId),
        provider: data.provider as OpenFinanceConnectionRecord['provider'],
        status: data.status as OpenFinanceConnectionRecord['status'],
        consentExpiresAt:
          typeof data.consentExpiresAt === 'string' ? data.consentExpiresAt : null,
        lastSyncedAt: typeof data.lastSyncedAt === 'string' ? data.lastSyncedAt : null,
        authorizedAccountIds: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOpenFinanceConnectionDoc(
  uid: string,
  conn: OpenFinanceConnectionRecord
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeItemId = assertValidId(conn.itemId, 100, 4);
  const path = `users/${safeUid}/openFinanceConnections/${safeItemId}`;
  const payload: Record<string, unknown> = {
    itemId: safeItemId,
    ownerId: safeUid,
    institutionId: assertValidId(conn.institutionId, 40),
    provider: conn.provider,
    status: conn.status === 'not_connected' ? 'pending_authorization' : conn.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (conn.consentExpiresAt) payload.consentExpiresAt = safeIsoTimestamp(conn.consentExpiresAt);
  if (conn.lastSyncedAt) payload.lastSyncedAt = safeIsoTimestamp(conn.lastSyncedAt);

  try {
    const connRef = doc(db, 'users', safeUid, 'openFinanceConnections', safeItemId);
    const snap = await getDoc(connRef);
    if (!snap.exists()) {
      await setDoc(connRef, payload);
    } else if (snap.data().status !== 'revoked') {
      const updatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (conn.lastSyncedAt) updatePayload.lastSyncedAt = safeIsoTimestamp(conn.lastSyncedAt);
      if (conn.consentExpiresAt) {
        updatePayload.consentExpiresAt = safeIsoTimestamp(conn.consentExpiresAt);
      }
      await updateDoc(connRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Idempotently creates or updates an Open Finance account without mutating immutable fields.
 */
export async function upsertOpenFinanceAccountDoc(
  uid: string,
  account: BankAccount
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(account.id);
  const path = `users/${safeUid}/accounts/${safeId}`;
  const ref = doc(db, 'users', safeUid, 'accounts', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await createBankAccountDoc(safeUid, account);
    } else {
      await updateAccountBalanceDoc(safeUid, safeId, account.balance, account.lastUpdatedAt);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Idempotently stores an imported Open Finance transaction (skips if already saved).
 */
export async function upsertOpenFinanceTransactionDoc(
  uid: string,
  tx: Transaction
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeId = assertValidId(tx.id);
  const path = `users/${safeUid}/transactions/${safeId}`;
  const ref = doc(db, 'users', safeUid, 'transactions', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await createTransactionDoc(safeUid, tx);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteOpenFinanceConnectionDoc(
  uid: string,
  itemId: string
): Promise<void> {
  const safeUid = assertValidId(uid);
  const safeItemId = assertValidId(itemId, 100, 4);
  const path = `users/${safeUid}/openFinanceConnections/${safeItemId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'openFinanceConnections', safeItemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Guarded, explicit-action demo seeding (<= 10 docs total) protected by demoSeeded flag on workspace root.
 * Never runs automatically on mount.
 */
export async function seedStarterDemoData(
  uid: string,
  template: FinanceDataset
): Promise<void> {
  const safeUid = assertValidId(uid);
  const rootPath = `users/${safeUid}`;
  try {
    const rootSnap = await getDoc(userRootRef(safeUid));
    if (rootSnap.exists() && rootSnap.data().demoSeeded === true) {
      return;
    }

    // Batch 1: accounts first so referential integrity exists() passes in rules
    const accountsToSeed = template.accounts.slice(0, 4);
    const accBatch = writeBatch(db);
    for (const acc of accountsToSeed) {
      const safeAccId = assertValidId(acc.id);
      accBatch.set(doc(db, 'users', safeUid, 'accounts', safeAccId), {
        id: safeAccId,
        ownerId: safeUid,
        institutionId: assertValidId(acc.institutionId, 40),
        nickname: clip(acc.nickname, 60),
        type: acc.type,
        balance: safeNumber(acc.balance),
        currency: 'BRL',
        includeInNetWorth: Boolean(acc.includeInNetWorth),
        syncSource: 'manual',
        lastUpdatedAt: safeIsoTimestamp(acc.lastUpdatedAt),
        ...(acc.notes ? { notes: clip(acc.notes, 280) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await accBatch.commit();

    // Batch 2: compact transactions + goal + history (total <= 10 docs across both batches) + sentinel flag
    const seededAccountIds = new Set(accountsToSeed.map((a) => a.id));
    const txToSeed = template.transactions
      .filter((t) => seededAccountIds.has(t.accountId))
      .slice(0, 3);
    const goalToSeed = template.savingsGoals.find((g) => seededAccountIds.has(g.accountId));
    const latestSnap = template.history[template.history.length - 1];

    const detailBatch = writeBatch(db);
    for (const tx of txToSeed) {
      const safeTxId = assertValidId(tx.id);
      detailBatch.set(doc(db, 'users', safeUid, 'transactions', safeTxId), {
        id: safeTxId,
        ownerId: safeUid,
        accountId: assertValidId(tx.accountId),
        type: tx.type,
        category: clip(tx.category, 40),
        description: clip(tx.description, 120),
        amount: safeNumber(Math.abs(tx.amount), 0.01),
        date: safeIsoDate(tx.date),
        source: 'manual',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (goalToSeed) {
      const safeGoalId = assertValidId(goalToSeed.id);
      detailBatch.set(doc(db, 'users', safeUid, 'savingsGoals', safeGoalId), {
        id: safeGoalId,
        ownerId: safeUid,
        accountId: assertValidId(goalToSeed.accountId),
        name: clip(goalToSeed.name, 80),
        targetAmount: safeNumber(goalToSeed.targetAmount, 0.01),
        currentAmount: safeNumber(goalToSeed.currentAmount, 0),
        targetDate: safeIsoDate(goalToSeed.targetDate),
        category: clip(goalToSeed.category, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (latestSnap && MONTH_KEY_PATTERN.test(latestSnap.monthKey)) {
      const safeSnapId = assertValidId(latestSnap.id);
      detailBatch.set(doc(db, 'users', safeUid, 'history', safeSnapId), {
        id: safeSnapId,
        ownerId: safeUid,
        monthKey: latestSnap.monthKey,
        label: clip(latestSnap.label, 16),
        totalNetWorth: safeNumber(latestSnap.totalNetWorth),
        checkingTotal: safeNumber(latestSnap.checkingTotal),
        savingsTotal: safeNumber(latestSnap.savingsTotal),
        investmentTotal: safeNumber(latestSnap.investmentTotal),
        income: safeNumber(Math.max(0, latestSnap.income), 0),
        expense: safeNumber(Math.max(0, latestSnap.expense), 0),
        saved: safeNumber(latestSnap.saved),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    detailBatch.update(userRootRef(safeUid), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await detailBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, rootPath);
  }
}

/**
 * Deletes all user-owned financial documents in Firestore (bounded deletes).
 */
export async function wipeUserFirestoreData(uid: string): Promise<void> {
  const safeUid = assertValidId(uid);
  const subcollections = [
    'transactions',
    'savingsGoals',
    'bills',
    'history',
    'openFinanceConnections',
    'accounts',
  ];

  for (const colName of subcollections) {
    const colPath = `users/${safeUid}/${colName}`;
    try {
      const snap = await getDocs(
        query(collection(db, colPath), where('ownerId', '==', safeUid), limit(200))
      );
      if (snap.empty) continue;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }
}
