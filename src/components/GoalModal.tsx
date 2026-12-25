import { useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import type { BankAccount, SavingsGoal } from '../domain/models.ts';
import { useEscapeKey } from '../hooks/useEscapeKey.ts';
import { formatBRL, parseBRLInput } from '../utils/formatters.ts';
import { ConfirmDeleteActions } from './ConfirmDeleteActions.tsx';

interface GoalModalProps {
  accounts: BankAccount[];
  contributeGoal: SavingsGoal | null;
  onClose: () => void;
  onCreateGoal: (payload: {
    name: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string;
    accountId: string;
    category: string;
  }) => void;
  onContribute: (goalId: string, amount: number) => void;
  onDeleteGoal?: (goalId: string) => void;
}

export function GoalModal({
  accounts,
  contributeGoal,
  onClose,
  onCreateGoal,
  onContribute,
  onDeleteGoal,
}: GoalModalProps) {
  const [name, setName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('0,00');
  const [targetDate, setTargetDate] = useState('2027-12-31');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [category, setCategory] = useState('Segurança');
  const [aporteInput, setAporteInput] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canDelete = Boolean(contributeGoal && onDeleteGoal);

  useEscapeKey(() => {
    if (confirmDelete) {
      setConfirmDelete(false);
      return;
    }
    onClose();
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (confirmDelete) return;
    if (contributeGoal) {
      const value = parseBRLInput(aporteInput);
      if (!Number.isFinite(value) || value <= 0) {
        setError('Informe um valor de aporte válido.');
        return;
      }
      onContribute(contributeGoal.id, value);
      return;
    }

    const trimmedName = name.trim();
    const targetAmount = parseBRLInput(targetInput);
    const currentAmount = parseBRLInput(currentInput);

    if (!trimmedName) {
      setError('Informe o nome da meta.');
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setError('Informe um valor alvo maior que zero.');
      return;
    }
    onCreateGoal({
      name: trimmedName,
      targetAmount,
      currentAmount: Number.isFinite(currentAmount) && currentAmount >= 0 ? currentAmount : 0,
      targetDate,
      accountId,
      category: category.trim() || 'Objetivo',
    });
  };

  const handleConfirmDelete = () => {
    if (!contributeGoal || !onDeleteGoal) return;
    onDeleteGoal(contributeGoal.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[440px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 pt-5 sm:pt-6 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#2A3632] mx-auto mb-4 sm:hidden" aria-hidden="true" />

          <div className="flex items-center justify-between gap-3 mb-5">
            <h2 id="goal-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">
              {contributeGoal ? `Aportar em ${contributeGoal.name}` : 'Nova meta de economia'}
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
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="px-5 sm:px-6 overflow-y-auto flex-1 space-y-4 pb-4">
            {contributeGoal ? (
              <>
                <div className="rounded-xl bg-[#101413] border border-[#202826] p-3.5 text-[13px] space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#8FA19B]">Acumulado atual</span>
                    <span className="text-[#F2F7F5] font-medium">
                      {formatBRL(contributeGoal.currentAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8FA19B]">Valor alvo</span>
                    <span className="text-[#16C784] font-medium">
                      {formatBRL(contributeGoal.targetAmount)}
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="goal-aporte" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                    Valor do aporte (R$)
                  </label>
                  <input
                    id="goal-aporte"
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={aporteInput}
                    onChange={(e) => setAporteInput(e.target.value)}
                    placeholder="500,00"
                    className="w-full rounded-xl bg-[#101413] border border-[#2B3D36] px-4 py-3 text-[18px] font-bold text-[#F2F7F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#16C784]/60"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="goal-name" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                    Nome da meta
                  </label>
                  <input
                    id="goal-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Troca de carro, Fundo de emergência"
                    className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="goal-target" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                      Valor alvo (R$)
                    </label>
                    <input
                      id="goal-target"
                      type="text"
                      inputMode="decimal"
                      value={targetInput}
                      onChange={(e) => setTargetInput(e.target.value)}
                      placeholder="10.000,00"
                      className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
                    />
                  </div>
                  <div>
                    <label htmlFor="goal-current" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                      Já guardado (R$)
                    </label>
                    <input
                      id="goal-current"
                      type="text"
                      inputMode="decimal"
                      value={currentInput}
                      onChange={(e) => setCurrentInput(e.target.value)}
                      className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="goal-category" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                      Categoria
                    </label>
                    <input
                      id="goal-category"
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
                    />
                  </div>
                  <div>
                    <label htmlFor="goal-date" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                      Prazo estimado
                    </label>
                    <input
                      id="goal-date"
                      type="date"
                      value={targetDate}
                      onChange={(e) => setTargetDate(e.target.value)}
                      className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="goal-account" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                    Conta vinculada
                  </label>
                  <select
                    id="goal-account"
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
              </>
            )}

            {error && <p className="text-[12.5px] text-[#E67C7C]">{error}</p>}
          </div>

          <div className="shrink-0 border-t border-[#24302C] bg-[#141918] px-5 sm:px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {confirmDelete && canDelete && contributeGoal ? (
              <ConfirmDeleteActions
                message={`Excluir a meta ${contributeGoal.name}? Essa ação não pode ser desfeita.`}
                onCancel={() => setConfirmDelete(false)}
                onConfirm={handleConfirmDelete}
              />
            ) : (
              <div className="flex items-center justify-between gap-2">
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#442929] bg-[#211515] hover:bg-[#2C1B1B] text-[#E67C7C] text-[13.5px] font-semibold transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Excluir
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2.5">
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
                    {contributeGoal ? 'Registrar aporte' : 'Criar meta'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
