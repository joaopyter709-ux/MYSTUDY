import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { BankAccount, CreditCard } from '../domain/models.ts';
import { BANK_INSTITUTIONS } from '../data/institutions.ts';
import { useEscapeKey } from '../hooks/useEscapeKey.ts';
import { formatNumberForInput, parseBRLInput } from '../utils/formatters.ts';

interface CreditCardModalProps {
  accounts: BankAccount[];
  initialCard: CreditCard | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    institutionId: string;
    nickname: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    paymentAccountId?: string;
    notes?: string;
  }) => void;
}

export function CreditCardModal({ accounts, initialCard, onClose, onSave }: CreditCardModalProps) {
  const [institutionId, setInstitutionId] = useState(initialCard?.institutionId ?? 'nubank');
  const [nickname, setNickname] = useState(initialCard?.nickname ?? '');
  const [limitInput, setLimitInput] = useState(
    initialCard ? formatNumberForInput(initialCard.creditLimit) : ''
  );
  const [closingDay, setClosingDay] = useState(String(initialCard?.closingDay ?? 10));
  const [dueDay, setDueDay] = useState(String(initialCard?.dueDay ?? 17));
  const [paymentAccountId, setPaymentAccountId] = useState(initialCard?.paymentAccountId ?? accounts[0]?.id ?? '');
  const [notes, setNotes] = useState(initialCard?.notes ?? '');
  const [error, setError] = useState('');

  useEscapeKey(onClose);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nickname.trim();
    if (!trimmed) {
      setError('Informe um apelido para o cartão.');
      return;
    }
    const creditLimit = parseBRLInput(limitInput);
    if (!Number.isFinite(creditLimit) || creditLimit < 0) {
      setError('Informe o limite total do cartão.');
      return;
    }
    const close = Number(closingDay);
    const due = Number(dueDay);
    if (!Number.isInteger(close) || close < 1 || close > 28 || !Number.isInteger(due) || due < 1 || due > 28) {
      setError('Os dias de fechamento e vencimento devem estar entre 1 e 28.');
      return;
    }
    onSave({
      id: initialCard?.id,
      institutionId,
      nickname: trimmed,
      creditLimit,
      closingDay: close,
      dueDay: due,
      paymentAccountId: paymentAccountId || undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="card-modal-title" onClick={onClose}>
      <div className="w-full sm:max-w-[460px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-slide" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="card-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">
            {initialCard ? 'Editar cartão' : 'Novo cartão de crédito'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-2 rounded-lg text-[#7C8F89] hover:text-[#F2F7F5] hover:bg-[#1E2724]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-[12.5px] text-[#9AADA6]">O limite do cartão não é dinheiro disponível e não entra no patrimônio positivo.</p>
          <div>
            <label htmlFor="card-bank" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Instituição</label>
            <select id="card-bank" value={institutionId} onChange={(e) => setInstitutionId(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]">
              {BANK_INSTITUTIONS.filter((bank) => bank.id !== 'other').map((bank) => (
                <option key={bank.id} value={bank.id}>{bank.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="card-nick" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Apelido</label>
            <input id="card-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Ex.: Nubank Roxinho" className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="card-limit" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Limite total</label>
              <input id="card-limit" value={limitInput} onChange={(e) => setLimitInput(e.target.value)} placeholder="0,00" className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3 py-2.5 text-[14px] text-[#F2F7F5]" />
            </div>
            <div>
              <label htmlFor="card-close" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Fecha dia</label>
              <input id="card-close" value={closingDay} onChange={(e) => setClosingDay(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3 py-2.5 text-[14px] text-[#F2F7F5]" />
            </div>
            <div>
              <label htmlFor="card-due" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Vence dia</label>
              <input id="card-due" value={dueDay} onChange={(e) => setDueDay(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3 py-2.5 text-[14px] text-[#F2F7F5]" />
            </div>
          </div>
          <div>
            <label htmlFor="card-pay-acc" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Conta para pagar a fatura</label>
            <select id="card-pay-acc" value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5]">
              <option value="">Sem conta padrão</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.nickname}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="card-notes" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Observação opcional</label>
            <input id="card-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]" />
          </div>
          {error && <p className="text-[12.5px] text-[#E67C7C]">{error}</p>}
          <div className="flex justify-end gap-2.5 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[#26322E] text-[13.5px] text-[#B7C8C2]">Cancelar</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#16C784] text-[#071510] text-[13.5px] font-semibold">{initialCard ? 'Salvar' : 'Cadastrar cartão'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
