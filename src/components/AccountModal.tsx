import { useState, type FormEvent } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { AccountType, BankAccount, BankCategory } from '../domain/models.ts';
import {
  ACCOUNT_TYPE_LABELS,
  BANK_CATEGORY_LABELS,
  BANK_INSTITUTIONS,
} from '../data/institutions.ts';
import { formatNumberForInput, parseBRLInput } from '../utils/formatters.ts';

interface AccountModalProps {
  initialAccount: BankAccount | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    institutionId: string;
    customInstitutionName?: string;
    nickname: string;
    type: AccountType;
    balance: number;
    includeInNetWorth: boolean;
    notes?: string;
  }) => void;
}

export function AccountModal({ initialAccount, onClose, onSave }: AccountModalProps) {
  const [institutionId, setInstitutionId] = useState(initialAccount?.institutionId ?? 'nubank');
  const [customName, setCustomName] = useState(initialAccount?.customInstitutionName ?? '');
  const [nickname, setNickname] = useState(initialAccount?.nickname ?? '');
  const [type, setType] = useState<AccountType>(initialAccount?.type ?? 'checking');
  const [balanceInput, setBalanceInput] = useState(
    initialAccount ? formatNumberForInput(initialAccount.balance) : '0,00'
  );
  const [includeInNetWorth, setIncludeInNetWorth] = useState(
    initialAccount?.includeInNetWorth ?? true
  );
  const [notes, setNotes] = useState(initialAccount?.notes ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedNickname = nickname.trim();
    if (!trimmedNickname) {
      setError('Informe um apelido para identificar a conta.');
      return;
    }
    if (institutionId === 'other' && !customName.trim()) {
      setError('Informe o nome da instituição financeira.');
      return;
    }
    const parsedBalance = parseBRLInput(balanceInput);
    if (!Number.isFinite(parsedBalance)) {
      setError('Informe um saldo válido em reais.');
      return;
    }

    onSave({
      id: initialAccount?.id,
      institutionId,
      customInstitutionName: institutionId === 'other' ? customName.trim() : undefined,
      nickname: trimmedNickname,
      type,
      balance: parsedBalance,
      includeInNetWorth,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[460px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#2A3632] mx-auto mb-4 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="account-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">
            {initialAccount ? 'Editar conta' : 'Nova conta bancária'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-[#7C8F89] hover:text-[#F2F7F5] hover:bg-[#1E2724] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="acc-bank" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Instituição financeira
            </label>
            <select
              id="acc-bank"
              value={institutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            >
              {(Object.keys(BANK_CATEGORY_LABELS) as Array<Exclude<BankCategory, 'other'>>).map(
                (category) => (
                  <optgroup key={category} label={BANK_CATEGORY_LABELS[category]}>
                    {BANK_INSTITUTIONS.filter((bank) => bank.category === category).map((bank) => (
                      <option key={bank.id} value={bank.id}>
                        {bank.code !== '000' ? `${bank.name} (${bank.code})` : bank.name}
                      </option>
                    ))}
                  </optgroup>
                )
              )}
              <optgroup label="Outra instituição">
                <option value="other">Outro banco / instituição</option>
              </optgroup>
            </select>
          </div>

          {institutionId === 'other' && (
            <div>
              <label htmlFor="acc-custom-bank" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Nome do banco
              </label>
              <input
                id="acc-custom-bank"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Ex.: BTG Pactual, C6 Bank"
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>
          )}

          <div>
            <label htmlFor="acc-nickname" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Apelido da conta
            </label>
            <input
              id="acc-nickname"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Ex.: Nubank Principal, Itaú Salário"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="acc-type" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Tipo de conta
              </label>
              <select
                id="acc-type"
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              >
                {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((key) => (
                  <option key={key} value={key}>
                    {ACCOUNT_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="acc-balance" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Saldo atual (R$)
              </label>
              <input
                id="acc-balance"
                type="text"
                inputMode="decimal"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>
          </div>

          <div>
            <label htmlFor="acc-notes" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Observação opcional
            </label>
            <input
              id="acc-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Reserva de emergência ou uso mensal"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#586A64] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          <label className="flex items-center gap-2.5 text-[13px] text-[#B7C8C2] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={includeInNetWorth}
              onChange={(e) => setIncludeInNetWorth(e.target.checked)}
              className="w-4 h-4 accent-[#16C784] rounded"
            />
            Somar este saldo no patrimônio total
          </label>

          <div className="flex items-start gap-2 rounded-xl bg-[#101815] border border-[#1E332B] px-3 py-2.5 text-[12px] text-[#8EA79E]">
            <ShieldCheck className="w-4 h-4 text-[#16C784] shrink-0 mt-0.5" />
            <span>Não informe senhas, números de cartão ou credenciais bancárias.</span>
          </div>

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
              {initialAccount ? 'Salvar alterações' : 'Cadastrar conta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
