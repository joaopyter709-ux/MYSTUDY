import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { BankAccount } from '../domain/models.ts';
import { formatBRL, formatNumberForInput, parseBRLInput } from '../utils/formatters.ts';
import { BankBadge } from './BankBadge.tsx';

interface BalanceUpdateModalProps {
  account: BankAccount;
  onClose: () => void;
  onConfirm: (accountId: string, newBalance: number, recordAdjustment: boolean) => void;
}

export function BalanceUpdateModal({ account, onClose, onConfirm }: BalanceUpdateModalProps) {
  const [inputValue, setInputValue] = useState(formatNumberForInput(account.balance));
  const [recordAdjustment, setRecordAdjustment] = useState(true);
  const [error, setError] = useState('');

  const parsed = parseBRLInput(inputValue);
  const delta = Number.isFinite(parsed) ? parsed - account.balance : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsed)) {
      setError('Digite um valor numérico válido.');
      return;
    }
    onConfirm(account.id, parsed, recordAdjustment && Math.abs(delta) >= 0.01);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="balance-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[420px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#2A3632] mx-auto mb-4 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <BankBadge
              institutionId={account.institutionId}
              customName={account.customInstitutionName}
              size="sm"
            />
            <div className="min-w-0">
              <h2 id="balance-modal-title" className="text-[16px] font-semibold text-[#F2F7F5] truncate">
                Atualizar saldo
              </h2>
              <p className="text-[12px] text-[#7B8E88] truncate">{account.nickname}</p>
            </div>
          </div>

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
          <div className="rounded-xl bg-[#101413] border border-[#202826] p-3.5 flex items-center justify-between text-[13px]">
            <span className="text-[#8FA19B]">Saldo anterior</span>
            <span className="font-semibold text-[#D8E5E0] tabular-nums">
              {formatBRL(account.balance)}
            </span>
          </div>

          <div>
            <label htmlFor="new-balance" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Novo saldo (R$)
            </label>
            <input
              id="new-balance"
              type="text"
              inputMode="decimal"
              autoFocus
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                setError('');
              }}
              className="w-full rounded-xl bg-[#101413] border border-[#2B3D36] px-4 py-3 text-[20px] font-bold text-[#F2F7F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#16C784]/60"
            />
          </div>

          {Number.isFinite(parsed) && Math.abs(delta) >= 0.01 && (
            <div className="flex items-center justify-between text-[13px] px-1">
              <span className="text-[#8FA19B]">Diferença</span>
              <span
                className={`font-semibold tabular-nums ${
                  delta > 0 ? 'text-[#16C784]' : 'text-[#E67C7C]'
                }`}
              >
                {delta > 0 ? '+' : ''}
                {formatBRL(delta)}
              </span>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-[13px] text-[#B7C8C2] cursor-pointer">
            <input
              type="checkbox"
              checked={recordAdjustment}
              onChange={(e) => setRecordAdjustment(e.target.checked)}
              className="w-4 h-4 accent-[#16C784] rounded"
            />
            Registrar diferença no extrato como ajuste
          </label>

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
              Confirmar saldo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
