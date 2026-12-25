/**
 * Core domain models for MYBALANCE.
 * Designed to stay completely decoupled from any specific persistence layer
 * (localStorage mock today, PostgreSQL / Cloud SQL / Supabase tomorrow).
 *
 * SECURITY RULE: Never add bank passwords, PINs, tokens, or banking credentials
 * to any account entity.
 */

export type CurrencyCode = 'BRL';

export type AccountType = 'checking' | 'savings' | 'investment' | 'wallet';

export type SyncSource = 'manual' | 'open_finance' | 'statement_import';

export type TransactionType = 'income' | 'expense' | 'saving' | 'transfer';

export type TransactionCategory =
  | 'Salário'
  | 'Freelance'
  | 'Rendimentos'
  | 'Reembolso'
  | 'Moradia'
  | 'Alimentação'
  | 'Transporte'
  | 'Saúde'
  | 'Assinaturas'
  | 'Lazer'
  | 'Educação'
  | 'Compras'
  | 'Reserva de Emergência'
  | 'Investimentos'
  | 'Metas'
  | 'Ajuste de Saldo'
  | 'Outros';

export type NavigationTab =
  | 'overview'
  | 'accounts'
  | 'connections'
  | 'transactions'
  | 'wealth'
  | 'savings'
  | 'evolution'
  | 'settings';

export type BillKind = 'bill' | 'credit_card' | 'debt' | 'expense';

export type PaymentMethod = 'pix' | 'debit' | 'boleto' | 'card' | 'transfer';

export type CardInstallmentStatus = 'pending' | 'paid';

export type BillStatus = 'pending' | 'paid';

export type BillDueStatus = 'paid' | 'overdue' | 'due_today' | 'upcoming';

export type PeriodFilter = '6m' | '12m' | 'year';

export type BankCategory =
  | 'major'
  | 'digital'
  | 'cooperative'
  | 'investment'
  | 'wallet'
  | 'regional'
  | 'other';

export interface BankInstitution {
  id: string;
  code: string;
  name: string;
  shortName: string;
  /** Subtle accent color tuned for dark obsidian backgrounds */
  accentHex: string;
  /** 2-3 character monogram used in clean dark icon badges */
  monogram: string;
  category?: BankCategory;
}

export interface BankAccount {
  id: string;
  ownerId: string;
  institutionId: string;
  customInstitutionName?: string;
  nickname: string;
  type: AccountType;
  balance: number;
  currency: CurrencyCode;
  includeInNetWorth: boolean;
  syncSource: SyncSource;
  lastUpdatedAt: string; // ISO 8601
  notes?: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  accountId: string;
  type: TransactionType;
  category: TransactionCategory;
  description: string;
  amount: number; // Always positive; sign is determined by `type`
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO 8601
  source: SyncSource;
  notes?: string;
}

export interface SavingsGoal {
  id: string;
  ownerId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD
  accountId: string;
  category: string;
}

export interface PayableBill {
  id: string;
  ownerId: string;
  description: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  category: TransactionCategory;
  kind: BillKind;
  status: BillStatus;
  accountId?: string;
  cardId?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string; // ISO 8601
}

/**
 * Credit card product. The credit limit is NEVER an asset and must never be
 * added to available cash or Patrimônio positivo.
 */
export interface CreditCard {
  id: string;
  ownerId: string;
  institutionId: string;
  customInstitutionName?: string;
  nickname: string;
  creditLimit: number;
  closingDay: number; // 1-28
  dueDay: number; // 1-28
  paymentAccountId?: string;
  /** Open Finance used/owed amount when itemized purchases are not available. */
  syncedUsedAmount?: number;
  /** Open Finance remaining limit reported by the bank. Never recomputed from purchases. */
  syncedAvailableLimit?: number;
  /** Exact statement due date from Pluggy creditData or bills (YYYY-MM-DD). */
  syncedDueDate?: string;
  /** Exact statement close date from Pluggy creditData or bills (YYYY-MM-DD). */
  syncedCloseDate?: string;
  /** Latest open bill amount reported by the bank, when available. */
  syncedBillAmount?: number;
  syncSource: SyncSource;
  lastUpdatedAt: string;
  notes?: string;
}

export interface CardPurchase {
  id: string;
  ownerId: string;
  cardId: string;
  description: string;
  amount: number;
  installments: number;
  date: string; // YYYY-MM-DD
  category: TransactionCategory;
  notes?: string;
  createdAt: string;
}

export interface CardInstallment {
  id: string;
  ownerId: string;
  purchaseId: string;
  cardId: string;
  installmentNumber: number;
  installmentCount: number;
  amount: number;
  statementMonth: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
  status: CardInstallmentStatus;
  paidAt?: string;
}

export interface HistoricalSnapshot {
  id: string;
  ownerId: string;
  monthKey: string; // YYYY-MM
  label: string; // e.g., "Jul", "Ago"
  totalNetWorth: number;
  checkingTotal: number;
  savingsTotal: number;
  investmentTotal: number;
  income: number;
  expense: number;
  saved: number;
}

export interface UserPreferences {
  displayName: string;
  hideBalances: boolean;
  currency: CurrencyCode;
  defaultPeriod: PeriodFilter;
}

export interface FinanceDataset {
  ownerId: string;
  accounts: BankAccount[];
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  bills: PayableBill[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  history: HistoricalSnapshot[];
  preferences: UserPreferences;
  schemaVersion: number;
}

/**
 * Architectural port for future official Open Finance integrations.
 * Intentionally unimplemented in Phase 1 (no mock bank connections).
 */
export interface OpenFinanceProviderPort {
  readonly providerName: string;
  getConsentUrl(ownerId: string, institutionCode: string): Promise<string>;
  revokeConsent(ownerId: string, consentId: string): Promise<void>;
  fetchAuthorizedBalances(ownerId: string, consentId: string): Promise<Array<{
    externalAccountRef: string;
    balance: number;
    currency: CurrencyCode;
    asOf: string;
  }>>;
}

/**
 * Architectural port for future OFX / CSV bank statement imports.
 * Intentionally unimplemented in Phase 1.
 */
export interface StatementImportPort {
  readonly supportedFormats: ReadonlyArray<'csv' | 'ofx'>;
  parsePreview(rawContent: string, format: 'csv' | 'ofx'): Promise<Array<{
    date: string;
    description: string;
    amount: number;
    suggestedType: TransactionType;
  }>>;
}
