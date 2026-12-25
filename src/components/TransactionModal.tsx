import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  BankAccount,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '../domain/models.ts';
import { CATEGORIES_BY_TYPE, TRANSACTION_TYPE_LABELS } from '../data/institutions.ts';
import { formatNumberForInput, parseBRLInput, todayISODate } from '../utils/formatters.ts';

interface TransactionModalProps {
  accounts: BankAccount[];
  initialTransaction: Transaction | null;
  defaultType: TransactionType;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    accountId: string;
    type: TransactionType;
    category: TransactionCategory;
    description: string;
    amount: number;
    date: string;
    notes?: string;
    applyToBalance: boolean;
  }) => void;
}

export function TransactionModal({
  accounts,
  initialTransaction,
  defaultType,
  onClose,
  onSave,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(initialTransaction?.type ?? defaultType);
  const [accountId, setAccountId] = useState(
    initialTransaction?.accountId ?? accounts[0]?.id ?? ''
  );
  const [category, setCategory] = useState<TransactionCategory>(
    initialTransaction?.category ?? CATEGORIES_BY_TYPE[initialTransaction?.type ?? defaultType][0]
  );
  const [description, setDescription] = useState(initialTransaction?.description ?? '');
  const [amountInput, setAmountInput] = useState(
    initialTransaction ? formatNumberForInput(initialTransaction.amount) : ''
  );
  const [date, setDate] = useState(initialTransaction?.date ?? todayISODate());
  const [notes, setNotes] = useState(initialTransaction?.notes ?? '');
  const [applyToBalance, setApplyToBalance] = useState(!initialTransaction);
  const [error, setError] = useState('');

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const available = CATEGORIES_BY_TYPE[nextType];
    if (!available.includes(category)) {
      setCategory(available[0]);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!accountId) {
      setError('Selecione uma conta bancária.');
      return;
    }
    const parsedAmount = parseBRLInput(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('Informe uma descrição curta para o lançamento.');
      return;
    }

    onSave({
      id: initialTransaction?.id,
      accountId,
      type,
      category,
      description: trimmedDesc,
      amount: parsedAmount,
      date,
      notes: notes.trim() || undefined,
      applyToBalance,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[460px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#2A3632] mx-auto mb-4 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="tx-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">
            {initialTransaction ? 'Editar movimentação' : 'Nova movimentação'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-2 rounded-lg text-[#7C8F89] hover:text-[#F2F7F5] hover:bg-[#1E2724] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type segmented tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#101413] border border-[#202826]">
            {(['income', 'expense', 'saving'] as TransactionType[]).map((item) => {
              const active = type === item;
              const activeClass =
                item === 'income'
                  ? 'bg-[#16C784] text-[#071510]'
                  : item === 'expense'
                    ? 'bg-[#E67C7C] text-[#1C0B0B]'
                    : 'bg-[#22B8CF] text-[#06181B]';
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleTypeChange(item)}
                  className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
                    active ? activeClass : 'text-[#8FA19B] hover:text-[#F2F7F5]'
                  }`}
                >
                  {TRANSACTION_TYPE_LABELS[item]}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="tx-amount" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Valor (R$)
              </label>
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                autoFocus
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[15px] font-semibold text-[#F2F7F5] tabular-nums placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Data
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tx-desc" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Descrição
            </label>
            <input
              id="tx-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Supermercado, Salário, Aporte mensal"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="tx-account" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Conta bancária
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nickname}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-category" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Categoria
              </label>
              <select
                id="tx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              >
                {CATEGORIES_BY_TYPE[type].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tx-notes" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Observação opcional
            </label>
            <input
              id="tx-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalhes adicionais"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          {!initialTransaction && (
            <label className="flex items-center gap-2.5 text-[13px] text-[#B7C8C2] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={applyToBalance}
                onChange={(e) => setApplyToBalance(e.target.checked)}
                className="w-4 h-4 accent-[#16C784] rounded"
              />
              Atualizar automaticamente o saldo da conta selecionada
            </label>
          )}

          {error && <p className="text-[12.5px] text-[#E67C7C]">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#26322E] text-[13.5px] font-medium text-[#B7C8C2] hover:text-[#F2F7F5] hover:bg-[#1B2421] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13.5px] font-semibold transition-colors cursor-pointer"
            >
              {initialTransaction ? 'Salvar' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
