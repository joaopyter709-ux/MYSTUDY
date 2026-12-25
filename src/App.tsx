import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Eye, EyeOff, Lock, LogIn, Moon, Sun, TrendingUp } from 'lucide-react';
import type {
  AccountType,
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  FinanceDataset,
  BillKind,
  NavigationTab,
  PayableBill,
  PeriodFilter,
  SavingsGoal,
  Transaction,
  TransactionCategory,
  TransactionType,
} from './domain/models.ts';
import {
  applyBillPayment,
  applyCardPurchase,
  applyStatementPayment,
  applyTransfer,
  booksFromDataset,
  computeCardSummary,
} from './utils/financeEngine.ts';
import {
  buildInitialMockDataset,
  clearFinanceDataset,
  loadFinanceDataset,
  wipeAllFinancialState,
} from './data/mockRepository.ts';
import {
  datasetForSignedInUser,
  emptySignedInDataset,
  preserveAccountAppearance,
  preserveCreditCardAppearance,
} from './lib/signedInDataset.ts';
import { useFirebaseAuth } from './lib/firebaseAuthContext.tsx';
import {
  createBankAccountDoc,
  createBillDoc,
  createCardInstallmentDoc,
  createCardPurchaseDoc,
  createCreditCardDoc,
  createGoalDoc,
  createTransactionDoc,
  deleteBankAccountDoc,
  deleteBillDoc,
  deleteGoalDoc,
  deleteTransactionDoc,
  updateCardInstallmentDoc,
  updateCreditCardDoc,
  loadOpenFinanceConnections,
  loadUserFinanceDataset,
  saveUserPreferences,
  seedStarterDemoData,
  toggleAccountIncludeDoc,
  updateAccountBalanceDoc,
  updateBankAccountDoc,
  updateBillDoc,
  updateGoalContributionDoc,
  updateTransactionDoc,
  wipeUserFirestoreData,
} from './lib/firestoreRepository.ts';
import type { OpenFinanceConnectionRecord } from './integrations/openFinance/types.ts';
import { syncAllOpenFinanceConnections } from './integrations/openFinance/syncAllConnections.ts';
import { applyTheme, persistTheme, readStoredTheme, type ThemeMode } from './lib/theme.ts';
import { createId, todayISODate } from './utils/formatters.ts';
import { BrandMark, Sidebar } from './components/Sidebar.tsx';
import { MobileNav } from './components/MobileNav.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { AccountsView } from './components/AccountsView.tsx';
import { ConnectionsView } from './components/ConnectionsView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { SavingsView } from './components/SavingsView.tsx';
import { EvolutionView } from './components/EvolutionView.tsx';
import { SettingsArchitectureView } from './components/SettingsArchitectureView.tsx';
import { AccountModal } from './components/AccountModal.tsx';
import { BalanceUpdateModal } from './components/BalanceUpdateModal.tsx';
import { TransactionModal } from './components/TransactionModal.tsx';
import { GoalModal } from './components/GoalModal.tsx';
import { BillModal } from './components/BillModal.tsx';
import { WealthView } from './components/WealthView.tsx';
import { CreditCardModal } from './components/CreditCardModal.tsx';
import { CardPurchaseModal } from './components/CardPurchaseModal.tsx';
import { PayStatementModal } from './components/PayStatementModal.tsx';

const PAGE_TITLES: Record<NavigationTab, string> = {
  overview: 'Visão Geral',
  accounts: 'Contas Bancárias',
  connections: 'Conexões Open Finance',
  transactions: 'Movimentações',
  wealth: 'Patrimônio',
  savings: 'Economias e Metas',
  evolution: 'Evolução Financeira',
  settings: 'Ajustes e Arquitetura',
};

export default function App() {
  const { authReady, user, authBusy, signInWithGoogle, getIdToken } = useFirebaseAuth();

  const [dataset, setDataset] = useState<FinanceDataset>(() => emptySignedInDataset('pending_auth'));
  const [connections, setConnections] = useState<OpenFinanceConnectionRecord[]>([]);
  const [isSyncingBalances, setIsSyncingBalances] = useState(false);
  const [lastAutoSyncAt, setLastAutoSyncAt] = useState<string | null>(null);
  const syncInFlightRef = useRef(false);
  const lastSyncTimestampRef = useRef(0);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [demoSeeded, setDemoSeeded] = useState(true);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [activeTab, setActiveTab] = useState<NavigationTab>('overview');
  const [settingsSection, setSettingsSection] = useState<'general' | 'privacy'>('general');
  const [accountFilter, setAccountFilter] = useState<AccountType | 'all'>('all');
  const [theme, setTheme] = useState<ThemeMode>(() => readStoredTheme());

  // Modals state
  const [accountModalState, setAccountModalState] = useState<{
    open: boolean;
    editing: BankAccount | null;
  }>({ open: false, editing: null });

  const [balanceModalAccount, setBalanceModalAccount] = useState<BankAccount | null>(null);

  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    editing: Transaction | null;
    defaultType: TransactionType;
  }>({ open: false, editing: null, defaultType: 'expense' });

  const [goalModalState, setGoalModalState] = useState<{
    open: boolean;
    contributeGoal: SavingsGoal | null;
  }>({ open: false, contributeGoal: null });

  const [billModalState, setBillModalState] = useState<{
    open: boolean;
    editing: PayableBill | null;
  }>({ open: false, editing: null });

  const [cardModalState, setCardModalState] = useState<{
    open: boolean;
    editing: CreditCard | null;
  }>({ open: false, editing: null });
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [payStatementCard, setPayStatementCard] = useState<CreditCard | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [inactivityMinutes, setInactivityMinutes] = useState<number>(15);
  const [isScreenLocked, setIsScreenLocked] = useState<boolean>(false);

  // Automatic inactivity privacy lock (clears balances from screen after idle timeout)
  useEffect(() => {
    if (isScreenLocked) return;
    let timeoutId = window.setTimeout(
      () => setIsScreenLocked(true),
      inactivityMinutes * 60_000
    );

    const resetTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(
        () => setIsScreenLocked(true),
        inactivityMinutes * 60_000
      );
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll'];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }

    return () => {
      window.clearTimeout(timeoutId);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [inactivityMinutes, isScreenLocked]);

  const mergeSyncedData = useCallback(
    ({
      accounts: syncedAccounts,
      creditCards: syncedCards = [],
      cardPurchases: syncedPurchases = [],
      cardInstallments: syncedInstallments = [],
      transactions: syncedTransactions,
    }: {
      accounts: BankAccount[];
      creditCards?: CreditCard[];
      cardPurchases?: CardPurchase[];
      cardInstallments?: CardInstallment[];
      transactions: Transaction[];
    }) => {
      setDataset((prev) => {
        const safePrev = user?.uid ? datasetForSignedInUser(prev, user.uid) : prev;
        const accountMap = new Map(safePrev.accounts.map((a) => [a.id, a]));
        for (const acc of syncedAccounts) {
          accountMap.set(acc.id, preserveAccountAppearance(accountMap.get(acc.id), acc));
        }
        for (const card of syncedCards) accountMap.delete(card.id);

        const cardMap = new Map((safePrev.creditCards ?? []).map((card) => [card.id, card]));
        for (const card of syncedCards) {
          cardMap.set(card.id, preserveCreditCardAppearance(cardMap.get(card.id), card));
        }

        const txMap = new Map(safePrev.transactions.map((t) => [t.id, t]));
        for (const tx of syncedTransactions) {
          if (!txMap.has(tx.id)) txMap.set(tx.id, tx);
        }

        const purchaseMap = new Map((safePrev.cardPurchases ?? []).map((item) => [item.id, item]));
        for (const purchase of syncedPurchases) {
          if (!purchaseMap.has(purchase.id)) purchaseMap.set(purchase.id, purchase);
        }
        const installmentMap = new Map((safePrev.cardInstallments ?? []).map((item) => [item.id, item]));
        for (const installment of syncedInstallments) {
          if (!installmentMap.has(installment.id)) installmentMap.set(installment.id, installment);
        }

        return {
          ...safePrev,
          accounts: Array.from(accountMap.values()),
          creditCards: Array.from(cardMap.values()),
          cardPurchases: Array.from(purchaseMap.values()),
          cardInstallments: Array.from(installmentMap.values()),
          transactions: Array.from(txMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
        };
      });
    },
    [user?.uid]
  );

  const handleConnectionsChanged = useCallback(
    (nextConnections: OpenFinanceConnectionRecord[]) => {
      setConnections(nextConnections);
      const latestSync = nextConnections
        .map((c) => c.lastSyncedAt)
        .filter((v): v is string => Boolean(v))
        .sort()
        .pop();
      if (latestSync) setLastAutoSyncAt(latestSync);
    },
    []
  );

  const handleRefreshConnectedBalances = useCallback(
    async (options?: {
      silent?: boolean;
      overrideConnections?: OpenFinanceConnectionRecord[];
    }) => {
      if (!user?.uid || syncInFlightRef.current) return;
      const targetConnections = options?.overrideConnections ?? connections;
      const activeList = targetConnections.filter((c) => c.status === 'active');
      if (activeList.length === 0) return;

      syncInFlightRef.current = true;
      setIsSyncingBalances(true);
      try {
        const idToken = await getIdToken();
        if (!idToken) return;

        const result = await syncAllOpenFinanceConnections({
          uid: user.uid,
          idToken,
          knownConnections: activeList,
        });

        setConnections(result.connections);
        if (
          result.accounts.length > 0 ||
          result.transactions.length > 0 ||
          result.creditCards.length > 0 ||
          result.cardPurchases.length > 0
        ) {
          mergeSyncedData({
            accounts: result.accounts,
            creditCards: result.creditCards,
            cardPurchases: result.cardPurchases,
            cardInstallments: result.cardInstallments,
            transactions: result.transactions,
          });
        }
        if (result.syncedItems > 0) {
          setLastAutoSyncAt(result.syncedAt);
          lastSyncTimestampRef.current = Date.now();
        }
        if (!options?.silent) {
          if (result.syncedItems > 0) {
            setToastMessage(
              `Saldos atualizados: ${result.accounts.length} conta(s) sincronizada(s).`
            );
          } else {
            setToastMessage('Não foi possível atualizar os saldos conectados agora.');
          }
        }
      } catch {
        if (!options?.silent) {
          setToastMessage('Não foi possível atualizar os saldos conectados agora.');
        }
      } finally {
        syncInFlightRef.current = false;
        setIsSyncingBalances(false);
      }
    },
    [connections, getIdToken, mergeSyncedData, user?.uid]
  );

  // Load user-scoped Firestore data on sign-in, then immediately auto-sync connected Open Finance balances.
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setDataset(loadFinanceDataset());
      setConnections([]);
      setLastAutoSyncAt(null);
      setDemoSeeded(true);
      setCloudLoading(false);
      return;
    }

    let cancelled = false;
    setCloudLoading(true);
    setDataset(emptySignedInDataset(user.uid, user.displayName ?? 'Titular'));
    void Promise.allSettled([
      loadUserFinanceDataset(user),
      loadOpenFinanceConnections(user.uid).catch(() => [] as OpenFinanceConnectionRecord[]),
    ]).then(([datasetResult, connectionsResult]) => {
      if (cancelled) return;
      const loadedConns =
        connectionsResult.status === 'fulfilled' ? connectionsResult.value : [];
      setConnections(loadedConns);

      if (datasetResult.status === 'fulfilled') {
        setDataset(datasetForSignedInUser(datasetResult.value.dataset, user.uid));
        setDemoSeeded(datasetResult.value.demoSeeded);
      } else {
        setDataset(emptySignedInDataset(user.uid, user.displayName ?? 'Titular'));
        setDemoSeeded(true);
        setToastMessage('Não foi possível carregar os dados da nuvem.');
      }

      const latestSync = loadedConns
        .map((c) => c.lastSyncedAt)
        .filter((v): v is string => Boolean(v))
        .sort()
        .pop();
      if (latestSync) setLastAutoSyncAt(latestSync);
      if (loadedConns.some((c) => c.status === 'active')) {
        void handleRefreshConnectedBalances({
          silent: true,
          overrideConnections: loadedConns,
        });
      }
      setCloudLoading(false);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  // Keep connected balances fresh whenever the user returns to the tab or every 5 minutes.
  useEffect(() => {
    if (!user?.uid || !connections.some((c) => c.status === 'active')) return;

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastSyncTimestampRef.current < 60_000) return;
      void handleRefreshConnectedBalances({ silent: true });
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleRefreshConnectedBalances({ silent: true });
      }
    }, 5 * 60_000);

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [connections, handleRefreshConnectedBalances, user?.uid]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => setToastMessage(msg);

  useEffect(() => {
    applyTheme(theme);
    persistTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleNavigate = (tab: NavigationTab, nextAccountFilter?: AccountType | 'all') => {
    if (nextAccountFilter) setAccountFilter(nextAccountFilter);
    setActiveTab(tab);
    if (tab === 'settings') setSettingsSection('general');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPrivacy = () => {
    setActiveTab('settings');
    setSettingsSection('privacy');
    window.setTimeout(() => {
      document.getElementById('privacy-security')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleToggleHideBalances = () => {
    const nextHide = !dataset.preferences.hideBalances;
    setDataset((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        hideBalances: nextHide,
      },
    }));
    if (user?.uid) {
      void saveUserPreferences(user.uid, {
        hideBalances: nextHide,
        defaultPeriod: dataset.preferences.defaultPeriod,
      }).catch(() => {});
    }
  };

  const handlePeriodChange = (period: PeriodFilter) => {
    setDataset((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        defaultPeriod: period,
      },
    }));
    if (user?.uid) {
      void saveUserPreferences(user.uid, {
        hideBalances: dataset.preferences.hideBalances,
        defaultPeriod: period,
      }).catch(() => {});
    }
  };

  // Account CRUD
  const handleSaveAccount = (payload: {
    id?: string;
    institutionId: string;
    customInstitutionName?: string;
    nickname: string;
    type: AccountType;
    balance: number;
    includeInNetWorth: boolean;
    notes?: string;
  }) => {
    const now = new Date().toISOString();
    const ownerId = user?.uid ?? dataset.ownerId;
    if (payload.id) {
      const existing = dataset.accounts.find((a) => a.id === payload.id);
      if (existing) {
        const updated: BankAccount = {
          ...existing,
          institutionId: payload.institutionId,
          customInstitutionName: payload.customInstitutionName,
          nickname: payload.nickname,
          type: payload.type,
          balance: payload.balance,
          includeInNetWorth: payload.includeInNetWorth,
          notes: payload.notes,
          lastUpdatedAt: now,
        };
        setDataset((prev) => ({
          ...prev,
          accounts: prev.accounts.map((acc) => (acc.id === payload.id ? updated : acc)),
        }));
        if (user?.uid) {
          void updateBankAccountDoc(user.uid, updated).catch(() =>
            showToast('Não foi possível salvar alteração no banco de dados.')
          );
        }
      }
    } else {
      const created: BankAccount = {
        id: createId('acc'),
        ownerId,
        institutionId: payload.institutionId,
        customInstitutionName: payload.customInstitutionName,
        nickname: payload.nickname,
        type: payload.type,
        balance: payload.balance,
        currency: 'BRL',
        includeInNetWorth: payload.includeInNetWorth,
        syncSource: 'manual',
        lastUpdatedAt: now,
        notes: payload.notes,
      };
      setDataset((prev) => ({ ...prev, accounts: [created, ...prev.accounts] }));
      if (user?.uid) {
        void createBankAccountDoc(user.uid, created).catch(() =>
          showToast('Não foi possível salvar conta no banco de dados.')
        );
      }
    }

    setAccountModalState({ open: false, editing: null });
    showToast(payload.id ? 'Conta atualizada com sucesso.' : 'Nova conta cadastrada.');
  };

  const handleToggleIncludeAccount = (accountId: string) => {
    const target = dataset.accounts.find((acc) => acc.id === accountId);
    if (!target) return;
    const nextValue = !target.includeInNetWorth;
    setDataset((prev) => ({
      ...prev,
      accounts: prev.accounts.map((acc) =>
        acc.id === accountId ? { ...acc, includeInNetWorth: nextValue } : acc
      ),
    }));
    if (user?.uid) {
      void toggleAccountIncludeDoc(user.uid, accountId, nextValue).catch(() => {});
    }
  };

  const handleDeleteAccount = (accountId: string) => {
    const relatedTxIds = dataset.transactions
      .filter((tx) => tx.accountId === accountId)
      .map((tx) => tx.id);
    setDataset((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((acc) => acc.id !== accountId),
      transactions: prev.transactions.filter((tx) => tx.accountId !== accountId),
    }));
    if (user?.uid) {
      for (const txId of relatedTxIds) {
        void deleteTransactionDoc(user.uid, txId).catch(() => {});
      }
      void deleteBankAccountDoc(user.uid, accountId).catch(() => {});
    }
    showToast('Conta removida.');
  };

  const handleConfirmBalanceUpdate = (
    accountId: string,
    newBalance: number,
    recordAdjustment: boolean
  ) => {
    const now = new Date().toISOString();
    const target = dataset.accounts.find((a) => a.id === accountId);
    if (!target) return;
    const delta = newBalance - target.balance;

    const adjustmentTx: Transaction | null =
      recordAdjustment && Math.abs(delta) >= 0.01
        ? {
            id: createId('tx'),
            ownerId: user?.uid ?? dataset.ownerId,
            accountId,
            type: delta > 0 ? 'income' : 'expense',
            category: 'Ajuste de Saldo',
            description: `Ajuste manual · ${target.nickname}`,
            amount: Math.abs(delta),
            date: todayISODate(),
            createdAt: now,
            source: 'manual',
          }
        : null;

    setDataset((prev) => ({
      ...prev,
      accounts: prev.accounts.map((acc) =>
        acc.id === accountId ? { ...acc, balance: newBalance, lastUpdatedAt: now } : acc
      ),
      transactions: adjustmentTx ? [adjustmentTx, ...prev.transactions] : prev.transactions,
    }));

    if (user?.uid) {
      void updateAccountBalanceDoc(user.uid, accountId, newBalance, now).catch(() => {});
      if (adjustmentTx) {
        void createTransactionDoc(user.uid, adjustmentTx).catch(() => {});
      }
    }

    setBalanceModalAccount(null);
    showToast('Saldo atualizado com sucesso.');
  };

  // Transaction CRUD
  const handleSaveTransaction = (payload: {
    id?: string;
    accountId: string;
    type: TransactionType;
    category: TransactionCategory;
    description: string;
    amount: number;
    date: string;
    notes?: string;
    applyToBalance: boolean;
    transferToAccountId?: string;
  }) => {
    const now = new Date().toISOString();
    const ownerId = user?.uid ?? dataset.ownerId;
    if (payload.id) {
      const existing = dataset.transactions.find((t) => t.id === payload.id);
      if (existing) {
        const updated: Transaction = {
          ...existing,
          accountId: payload.accountId,
          type: payload.type,
          category: payload.category,
          description: payload.description,
          amount: payload.amount,
          date: payload.date,
          notes: payload.notes,
        };
        setDataset((prev) => ({
          ...prev,
          transactions: prev.transactions.map((tx) => (tx.id === payload.id ? updated : tx)),
        }));
        if (user?.uid) {
          void updateTransactionDoc(user.uid, updated).catch(() => {});
        }
      }
    } else if (payload.type === 'transfer' && payload.transferToAccountId) {
      try {
        const next = applyTransfer(booksFromDataset(dataset), {
          fromAccountId: payload.accountId,
          toAccountId: payload.transferToAccountId,
          amount: payload.amount,
          date: payload.date,
          description: payload.description,
          createId,
        });
        setDataset((prev) => ({
          ...prev,
          accounts: next.accounts,
          transactions: next.transactions,
        }));
        if (user?.uid) {
          const created = next.transactions.slice(0, 2);
          for (const tx of created) void createTransactionDoc(user.uid, tx).catch(() => {});
          const from = next.accounts.find((acc) => acc.id === payload.accountId);
          const to = next.accounts.find((acc) => acc.id === payload.transferToAccountId);
          if (from) void updateAccountBalanceDoc(user.uid, from.id, from.balance, from.lastUpdatedAt).catch(() => {});
          if (to) void updateAccountBalanceDoc(user.uid, to.id, to.balance, to.lastUpdatedAt).catch(() => {});
        }
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Não foi possível transferir.');
        return;
      }
    } else {
      const newTx: Transaction = {
        id: createId('tx'),
        ownerId,
        accountId: payload.accountId,
        type: payload.type,
        category: payload.category,
        description: payload.description,
        amount: payload.amount,
        date: payload.date,
        createdAt: now,
        source: 'manual',
        notes: payload.notes,
      };
      const targetAccount = dataset.accounts.find((a) => a.id === payload.accountId);
      const delta = payload.type === 'expense' ? -payload.amount : payload.amount;
      const nextBalance = targetAccount ? targetAccount.balance + delta : null;

      setDataset((prev) => ({
        ...prev,
        accounts:
          payload.applyToBalance && nextBalance !== null
            ? prev.accounts.map((acc) =>
                acc.id === payload.accountId
                  ? { ...acc, balance: nextBalance, lastUpdatedAt: now }
                  : acc
              )
            : prev.accounts,
        transactions: [newTx, ...prev.transactions],
      }));

      if (user?.uid) {
        void createTransactionDoc(user.uid, newTx).catch(() => {});
        if (payload.applyToBalance && nextBalance !== null) {
          void updateAccountBalanceDoc(user.uid, payload.accountId, nextBalance, now).catch(
            () => {}
          );
        }
      }
    }

    setTxModalState({ open: false, editing: null, defaultType: 'expense' });
    showToast(payload.id ? 'Movimentação atualizada.' : 'Movimentação registrada.');
  };

  const handleDeleteTransaction = (txId: string) => {
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((tx) => tx.id !== txId),
    }));
    if (user?.uid) {
      void deleteTransactionDoc(user.uid, txId).catch(() => {});
    }
    setTxModalState({ open: false, editing: null, defaultType: 'expense' });
    showToast('Movimentação removida.');
  };

  // Savings Goals CRUD
  const handleCreateGoal = (payload: {
    name: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string;
    accountId: string;
    category: string;
  }) => {
    const newGoal: SavingsGoal = {
      id: createId('goal'),
      ownerId: user?.uid ?? dataset.ownerId,
      ...payload,
    };
    setDataset((prev) => ({
      ...prev,
      savingsGoals: [newGoal, ...prev.savingsGoals],
    }));
    if (user?.uid) {
      void createGoalDoc(user.uid, newGoal).catch(() => {});
    }
    setGoalModalState({ open: false, contributeGoal: null });
    showToast('Meta criada com sucesso.');
  };

  const handleContributeGoal = (goalId: string, amount: number) => {
    const now = new Date().toISOString();
    const targetGoal = dataset.savingsGoals.find((g) => g.id === goalId);
    if (!targetGoal) return;
    const nextCurrentAmount = targetGoal.currentAmount + amount;

    const newTx: Transaction = {
      id: createId('tx'),
      ownerId: user?.uid ?? dataset.ownerId,
      accountId: targetGoal.accountId,
      type: 'saving',
      category: 'Metas',
      description: `Aporte · ${targetGoal.name}`,
      amount,
      date: todayISODate(),
      createdAt: now,
      source: 'manual',
    };

    setDataset((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.map((g) =>
        g.id === goalId ? { ...g, currentAmount: nextCurrentAmount } : g
      ),
      transactions: [newTx, ...prev.transactions],
    }));

    if (user?.uid) {
      void updateGoalContributionDoc(user.uid, goalId, nextCurrentAmount).catch(() => {});
      void createTransactionDoc(user.uid, newTx).catch(() => {});
    }

    setGoalModalState({ open: false, contributeGoal: null });
    showToast('Aporte registrado com sucesso.');
  };

  const handleSaveBill = (payload: {
    id?: string;
    description: string;
    amount: number;
    dueDate: string;
    category: TransactionCategory;
    kind: BillKind;
    accountId?: string;
    notes?: string;
  }) => {
    const now = new Date().toISOString();
    const ownerId = user?.uid ?? dataset.ownerId;
    if (payload.id) {
      const existing = dataset.bills.find((bill) => bill.id === payload.id);
      if (existing) {
        const updated: PayableBill = {
          ...existing,
          description: payload.description,
          amount: payload.amount,
          dueDate: payload.dueDate,
          category: payload.category,
          kind: payload.kind,
          accountId: payload.accountId,
          notes: payload.notes,
        };
        setDataset((prev) => ({
          ...prev,
          bills: prev.bills.map((bill) => (bill.id === payload.id ? updated : bill)),
        }));
        if (user?.uid) {
          void updateBillDoc(user.uid, updated).catch(() =>
            showToast('Não foi possível salvar a conta a pagar.')
          );
        }
      }
    } else {
      const created: PayableBill = {
        id: createId('bill'),
        ownerId,
        description: payload.description,
        amount: payload.amount,
        dueDate: payload.dueDate,
        category: payload.category,
        kind: payload.kind,
        status: 'pending',
        accountId: payload.accountId,
        notes: payload.notes,
        createdAt: now,
      };
      setDataset((prev) => ({ ...prev, bills: [created, ...prev.bills] }));
      if (user?.uid) {
        void createBillDoc(user.uid, created).catch(() =>
          showToast('Não foi possível salvar a conta a pagar.')
        );
      }
    }
    setBillModalState({ open: false, editing: null });
    showToast(payload.id ? 'Conta a pagar atualizada.' : 'Conta a pagar adicionada.');
  };

  const handleMarkBillPaid = (billId: string) => {
    const existing = dataset.bills.find((bill) => bill.id === billId);
    if (!existing || existing.status === 'paid') return;
    try {
      const next = applyBillPayment(booksFromDataset(dataset), {
        billId,
        createId,
      });
      setDataset((prev) => ({
        ...prev,
        accounts: next.accounts,
        transactions: next.transactions,
        bills: next.bills,
      }));
      if (user?.uid) {
        const paid = next.bills.find((bill) => bill.id === billId);
        if (paid) void updateBillDoc(user.uid, paid).catch(() => {});
        const newTx = next.transactions[0];
        if (newTx && newTx.id !== dataset.transactions[0]?.id) {
          void createTransactionDoc(user.uid, newTx).catch(() => {});
        }
        if (existing.accountId) {
          const acc = next.accounts.find((item) => item.id === existing.accountId);
          if (acc) void updateAccountBalanceDoc(user.uid, acc.id, acc.balance, acc.lastUpdatedAt).catch(() => {});
        }
      }
      showToast('Conta paga e saldos atualizados.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível pagar a conta.');
    }
  };

  const handleSaveCard = (payload: {
    id?: string;
    institutionId: string;
    nickname: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    paymentAccountId?: string;
    notes?: string;
  }) => {
    const now = new Date().toISOString();
    const ownerId = user?.uid ?? dataset.ownerId;
    if (payload.id) {
      const existing = (dataset.creditCards ?? []).find((card) => card.id === payload.id);
      if (!existing) return;
      const updated: CreditCard = { ...existing, ...payload, lastUpdatedAt: now };
      setDataset((prev) => ({
        ...prev,
        creditCards: (prev.creditCards ?? []).map((card) => (card.id === payload.id ? updated : card)),
      }));
      if (user?.uid) void updateCreditCardDoc(user.uid, updated).catch(() => {});
    } else {
      const created: CreditCard = {
        id: createId('card'),
        ownerId,
        institutionId: payload.institutionId,
        nickname: payload.nickname,
        creditLimit: payload.creditLimit,
        closingDay: payload.closingDay,
        dueDay: payload.dueDay,
        paymentAccountId: payload.paymentAccountId,
        syncSource: 'manual',
        lastUpdatedAt: now,
        notes: payload.notes,
      };
      setDataset((prev) => ({ ...prev, creditCards: [created, ...(prev.creditCards ?? [])] }));
      if (user?.uid) void createCreditCardDoc(user.uid, created).catch(() => {});
    }
    setCardModalState({ open: false, editing: null });
    showToast(payload.id ? 'Cartão atualizado.' : 'Cartão cadastrado.');
  };

  const handleSaveCardPurchase = (payload: {
    cardId: string;
    description: string;
    amount: number;
    installments: number;
    date: string;
    category: TransactionCategory;
    notes?: string;
  }) => {
    try {
      const next = applyCardPurchase(booksFromDataset(dataset), { ...payload, createId });
      const purchase = next.cardPurchases[0];
      const createdInstallments = next.cardInstallments.filter((item) => item.purchaseId === purchase?.id);
      setDataset((prev) => ({
        ...prev,
        cardPurchases: next.cardPurchases,
        cardInstallments: next.cardInstallments,
        creditCards: next.creditCards,
      }));
      if (user?.uid && purchase) {
        void createCardPurchaseDoc(user.uid, purchase).catch(() => {});
        for (const installment of createdInstallments) {
          void createCardInstallmentDoc(user.uid, installment).catch(() => {});
        }
      }
      setPurchaseModalOpen(false);
      showToast('Compra no cartão registrada.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível registrar a compra.');
    }
  };

  const handlePayStatement = (accountId: string) => {
    if (!payStatementCard) return;
    try {
      const next = applyStatementPayment(booksFromDataset(dataset), {
        cardId: payStatementCard.id,
        accountId,
        createId,
      });
      setDataset((prev) => ({
        ...prev,
        accounts: next.accounts,
        transactions: next.transactions,
        cardInstallments: next.cardInstallments,
        creditCards: next.creditCards,
        bills: next.bills,
      }));
      if (user?.uid) {
        const acc = next.accounts.find((item) => item.id === accountId);
        if (acc) void updateAccountBalanceDoc(user.uid, acc.id, acc.balance, acc.lastUpdatedAt).catch(() => {});
        const tx = next.transactions[0];
        if (tx) void createTransactionDoc(user.uid, tx).catch(() => {});
        for (const installment of next.cardInstallments) {
          const previous = (dataset.cardInstallments ?? []).find((item) => item.id === installment.id);
          if (previous && previous.status !== installment.status) {
            void updateCardInstallmentDoc(user.uid, installment).catch(() => {});
          }
        }
        const card = next.creditCards.find((item) => item.id === payStatementCard.id);
        if (card) void updateCreditCardDoc(user.uid, card).catch(() => {});
        for (const bill of next.bills) {
          const previous = dataset.bills.find((item) => item.id === bill.id);
          if (previous && previous.status !== bill.status) void updateBillDoc(user.uid, bill).catch(() => {});
        }
      }
      setPayStatementCard(null);
      showToast('Fatura paga e indicadores atualizados.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível pagar a fatura.');
    }
  };

  const handleDeleteBill = (billId: string) => {
    setDataset((prev) => ({
      ...prev,
      bills: prev.bills.filter((bill) => bill.id !== billId),
    }));
    if (user?.uid) {
      void deleteBillDoc(user.uid, billId).catch(() => {});
    }
    showToast('Conta a pagar removida.');
  };

  const handleDeleteGoal = (goalId: string) => {
    setDataset((prev) => ({
      ...prev,
      savingsGoals: prev.savingsGoals.filter((g) => g.id !== goalId),
    }));
    if (user?.uid) {
      void deleteGoalDoc(user.uid, goalId).catch(() => {});
    }
    setGoalModalState({ open: false, contributeGoal: null });
    showToast('Meta removida.');
  };

  const handleSeedDemoIntoCloud = async () => {
    if (!user || seedingDemo) return;
    setSeedingDemo(true);
    try {
      await seedStarterDemoData(user.uid, buildInitialMockDataset());
      const reloaded = await loadUserFinanceDataset(user);
      setDataset(reloaded.dataset);
      setDemoSeeded(reloaded.demoSeeded);
      showToast('Dados de demonstração carregados.');
    } catch {
      showToast('Não foi possível carregar dados de demonstração.');
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleResetDemoData = () => {
    if (user) {
      void handleSeedDemoIntoCloud();
      return;
    }
    const fresh = clearFinanceDataset();
    setDataset(fresh);
    showToast('Dados fictícios restaurados.');
  };

  const handleWipeAllData = () => {
    if (user?.uid) {
      void wipeUserFirestoreData(user.uid)
        .then(() => {
          setDataset((prev) => ({
            ...prev,
            accounts: [],
            transactions: [],
            savingsGoals: [],
            bills: [],
            creditCards: [],
            cardPurchases: [],
            cardInstallments: [],
            history: [],
          }));
          showToast('Dados removidos do banco de dados.');
        })
        .catch(() => showToast('Não foi possível excluir todos os dados.'));
      return;
    }
    const wiped = wipeAllFinancialState();
    setDataset(wiped);
    showToast('Todos os dados da sessão foram excluídos.');
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(dataset, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mybalance-backup-${todayISODate()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado.');
  };

  return (
    <div className="min-h-screen bg-[#0A0D0C] text-[#F2F7F5] flex">
      {/* Desktop Sidebar */}
      <Sidebar
        activeTab={activeTab}
        settingsSection={settingsSection}
        onSelectTab={(tab) => handleNavigate(tab)}
        onSelectPrivacy={handleOpenPrivacy}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Clean 1-row contract */}
        <header className="sticky top-0 z-30 h-[56px] lg:h-[68px] bg-[#0A0D0C]/92 backdrop-blur-md border-b border-[#1A211F] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <BrandMark />
            </div>
            <h1 className="hidden lg:block text-[20px] font-semibold tracking-tight text-[#F2F7F5] truncate">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {activeTab === 'savings' && (
              <button
                type="button"
                onClick={() => handleNavigate('evolution')}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-[12px] font-medium text-[#92A49E] hover:text-[#F2F7F5]"
              >
                <TrendingUp className="w-4 h-4 text-[#16C784]" />
                <span>Evolução</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#202826] bg-[#141918] hover:border-[#2C3A36] text-[#B8CAC3] hover:text-[#F2F7F5] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleToggleHideBalances}
              aria-label={dataset.preferences.hideBalances ? 'Mostrar valores' : 'Ocultar valores'}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#202826] bg-[#141918] hover:border-[#2C3A36] text-[12.5px] font-medium text-[#B8CAC3] hover:text-[#F2F7F5] transition-colors whitespace-nowrap cursor-pointer"
            >
              {dataset.preferences.hideBalances ? (
                <EyeOff className="w-4 h-4 text-[#16C784]" />
              ) : (
                <Eye className="w-4 h-4 text-[#8FA19B]" />
              )}
              <span className="hidden sm:inline">
                {dataset.preferences.hideBalances ? 'Mostrar' : 'Ocultar'}
              </span>
            </button>

            {!user && authReady && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{authBusy ? 'Entrando...' : 'Entrar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              aria-label="Abrir ajustes"
              title={user?.email ?? 'Ajustes e Segurança'}
              className="w-9 h-9 rounded-full bg-[#152822] border border-[#244337] text-[#16C784] text-[13px] font-semibold inline-flex items-center justify-center shrink-0 hover:bg-[#1B352C] transition-colors cursor-pointer"
            >
              {(user?.displayName ?? dataset.preferences.displayName).slice(0, 1).toUpperCase()}
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
          {/* Mobile Page Heading */}
          <div className="lg:hidden mb-4">
            <h1 className="text-[20px] font-semibold tracking-tight text-[#F2F7F5]">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          {/* Explicit one-time demo seed bar for brand-new authenticated workspaces */}
          {user && !cloudLoading && dataset.accounts.length === 0 && !demoSeeded && activeTab === 'overview' && (
            <div className="mb-4 rounded-2xl bg-[#121D1A] border border-[#213B32] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Database className="w-4 h-4 text-[#16C784] shrink-0 mt-0.5" />
                <p className="text-[13px] text-[#CFE0DA] leading-snug">
                  Sua conta privada está pronta e vazia. Você pode cadastrar suas contas, conectar
                  seu banco em <strong className="text-[#F2F7F5]">Conexões</strong> ou carregar
                  exemplos fictícios.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSeedDemoIntoCloud()}
                disabled={seedingDemo}
                className="self-start sm:self-center shrink-0 px-3.5 py-2 rounded-xl bg-[#172822] hover:bg-[#1E362D] border border-[#234337] text-[#16C784] text-[12.5px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {seedingDemo ? 'Carregando...' : 'Carregar demonstração'}
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              accounts={dataset.accounts}
              transactions={dataset.transactions}
              bills={dataset.bills ?? []}
              creditCards={dataset.creditCards ?? []}
              cardPurchases={dataset.cardPurchases ?? []}
              cardInstallments={dataset.cardInstallments ?? []}
              history={dataset.history}
              period={dataset.preferences.defaultPeriod}
              hideBalances={dataset.preferences.hideBalances}
              connectedCount={connections.filter((c) => c.status === 'active').length}
              isSyncingBalances={isSyncingBalances}
              lastSyncedAt={lastAutoSyncAt}
              onSyncConnectedBalances={() => void handleRefreshConnectedBalances({ silent: false })}
              onPeriodChange={handlePeriodChange}
              onNavigate={handleNavigate}
              onOpenNewTransaction={(defaultType = 'expense') =>
                setTxModalState({ open: true, editing: null, defaultType })
              }
              onOpenEditTransaction={(tx) =>
                setTxModalState({ open: true, editing: tx, defaultType: tx.type })
              }
              onQuickUpdateBalance={(account) => setBalanceModalAccount(account)}
              onAddCard={() => setCardModalState({ open: true, editing: null })}
              onAddCardPurchase={() => setPurchaseModalOpen(true)}
              onPayStatement={(card) => setPayStatementCard(card)}
              onEditCard={(card) => setCardModalState({ open: true, editing: card })}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsView
              accounts={dataset.accounts}
              initialFilter={accountFilter}
              hideBalances={dataset.preferences.hideBalances}
              connectedCount={connections.filter((c) => c.status === 'active').length}
              isSyncingBalances={isSyncingBalances}
              lastSyncedAt={lastAutoSyncAt}
              onSyncConnectedBalances={() => void handleRefreshConnectedBalances({ silent: false })}
              onAddAccount={() => setAccountModalState({ open: true, editing: null })}
              onEditAccount={(account) => setAccountModalState({ open: true, editing: account })}
              onUpdateBalance={(account) => setBalanceModalAccount(account)}
              onToggleInclude={handleToggleIncludeAccount}
              onDeleteAccount={handleDeleteAccount}
            />
          )}

          {activeTab === 'connections' && (
            <ConnectionsView
              ownerId={dataset.ownerId}
              onNotify={showToast}
              onConnectionsChanged={handleConnectionsChanged}
              onSyncData={mergeSyncedData}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={dataset.transactions}
              accounts={dataset.accounts}
              hideBalances={dataset.preferences.hideBalances}
              onAddTransaction={(defaultType = 'expense') =>
                setTxModalState({ open: true, editing: null, defaultType })
              }
              onEditTransaction={(tx) =>
                setTxModalState({ open: true, editing: tx, defaultType: tx.type })
              }
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {activeTab === 'wealth' && (
            <WealthView
              accounts={dataset.accounts}
              bills={dataset.bills ?? []}
              creditCards={dataset.creditCards ?? []}
              cardPurchases={dataset.cardPurchases ?? []}
              cardInstallments={dataset.cardInstallments ?? []}
              hideBalances={dataset.preferences.hideBalances}
              onAddBill={() => setBillModalState({ open: true, editing: null })}
              onEditBill={(bill) => setBillModalState({ open: true, editing: bill })}
              onMarkBillPaid={handleMarkBillPaid}
              onDeleteBill={handleDeleteBill}
              onAddCard={() => setCardModalState({ open: true, editing: null })}
              onAddCardPurchase={() => setPurchaseModalOpen(true)}
              onPayStatement={(card) => setPayStatementCard(card)}
              onEditCard={(card) => setCardModalState({ open: true, editing: card })}
            />
          )}

          {activeTab === 'savings' && (
            <SavingsView
              goals={dataset.savingsGoals}
              accounts={dataset.accounts}
              hideBalances={dataset.preferences.hideBalances}
              onAddGoal={() => setGoalModalState({ open: true, contributeGoal: null })}
              onContributeGoal={(goal) => setGoalModalState({ open: true, contributeGoal: goal })}
              onDeleteGoal={handleDeleteGoal}
            />
          )}

          {activeTab === 'evolution' && (
            <EvolutionView
              accounts={dataset.accounts}
              history={dataset.history}
              hideBalances={dataset.preferences.hideBalances}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsArchitectureView
              dataset={dataset}
              inactivityMinutes={inactivityMinutes}
              focusPrivacy={settingsSection === 'privacy'}
              onInactivityMinutesChange={setInactivityMinutes}
              onLockScreenNow={() => setIsScreenLocked(true)}
              onToggleHideBalances={handleToggleHideBalances}
              onResetDemoData={handleResetDemoData}
              onWipeAllData={handleWipeAllData}
              onExportBackup={handleExportBackup}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <MobileNav activeTab={activeTab} onSelectTab={(tab) => handleNavigate(tab)} />

      {/* Modals & Bottom Sheets */}
      {accountModalState.open && (
        <AccountModal
          initialAccount={accountModalState.editing}
          onClose={() => setAccountModalState({ open: false, editing: null })}
          onSave={handleSaveAccount}
        />
      )}

      {balanceModalAccount && (
        <BalanceUpdateModal
          account={balanceModalAccount}
          onClose={() => setBalanceModalAccount(null)}
          onConfirm={handleConfirmBalanceUpdate}
        />
      )}

      {txModalState.open && (
        <TransactionModal
          accounts={dataset.accounts}
          initialTransaction={txModalState.editing}
          defaultType={txModalState.defaultType}
          onClose={() => setTxModalState({ open: false, editing: null, defaultType: 'expense' })}
          onSave={handleSaveTransaction}
          onDelete={handleDeleteTransaction}
        />
      )}

      {billModalState.open && (
        <BillModal
          accounts={dataset.accounts}
          initialBill={billModalState.editing}
          onClose={() => setBillModalState({ open: false, editing: null })}
          onSave={handleSaveBill}
        />
      )}

      {cardModalState.open && (
        <CreditCardModal
          accounts={dataset.accounts}
          initialCard={cardModalState.editing}
          onClose={() => setCardModalState({ open: false, editing: null })}
          onSave={handleSaveCard}
        />
      )}

      {purchaseModalOpen && (
        <CardPurchaseModal
          cards={dataset.creditCards ?? []}
          onClose={() => setPurchaseModalOpen(false)}
          onSave={handleSaveCardPurchase}
        />
      )}

      {payStatementCard && (
        <PayStatementModal
          card={payStatementCard}
          accounts={dataset.accounts}
          amount={
            computeCardSummary(payStatementCard, dataset.cardPurchases ?? [], dataset.cardInstallments ?? []).openStatements[0]?.amount
            ?? computeCardSummary(payStatementCard, dataset.cardPurchases ?? [], dataset.cardInstallments ?? []).currentStatement
          }
          hideBalances={dataset.preferences.hideBalances}
          onClose={() => setPayStatementCard(null)}
          onConfirm={handlePayStatement}
        />
      )}

      {goalModalState.open && (
        <GoalModal
          accounts={dataset.accounts}
          contributeGoal={goalModalState.contributeGoal}
          onClose={() => setGoalModalState({ open: false, contributeGoal: null })}
          onCreateGoal={handleCreateGoal}
          onContribute={handleContributeGoal}
          onDeleteGoal={handleDeleteGoal}
        />
      )}

      {/* Inactivity Screen Privacy Lock Overlay */}
      {isScreenLocked && (
        <div
          className="fixed inset-0 z-[70] bg-[#070A09]/98 backdrop-blur-md flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="screen-lock-title"
        >
          <div className="w-full max-w-[380px] rounded-2xl bg-[#141918] border border-[#24302C] p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#132922] border border-[#204538] text-[#16C784] mx-auto flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 id="screen-lock-title" className="text-[18px] font-semibold text-[#F2F7F5]">
                Tela bloqueada por inatividade
              </h2>
              <p className="text-[13px] text-[#8FA19B] mt-1 leading-relaxed">
                Os valores financeiros foram ocultados automaticamente após {inactivityMinutes} min
                sem atividade. Em produção, este desbloqueio exigirá autenticação individual e MFA.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsScreenLocked(false)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13.5px] font-semibold transition-colors cursor-pointer"
            >
              Retomar visualização
            </button>
          </div>
        </div>
      )}

      {/* Discrete Toast Feedback (never displays currency amounts) */}
      {toastMessage && !isScreenLocked && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#132620] border border-[#224A3B] text-[#E6F5EF] text-[13px] font-medium shadow-xl animate-fade-slide"
        >
          <CheckCircle2 className="w-4 h-4 text-[#16C784] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
