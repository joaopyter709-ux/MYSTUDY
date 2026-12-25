import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { BankAccount, CreditCard } from '../domain/models.ts';
import { useEscapeKey } from '../hooks/useEscapeKey.ts';
import { formatBRL } from '../utils/formatters.ts';

interface PayStatementModalProps {
  card: CreditCard;
  accounts: BankAccount[];
  amount: number;
  hideBalances: boolean;
  onClose: () => void;
  onConfirm: (accountId: string) => void;
}

export function PayStatementModal({
  card,
  accounts,
  amount,
  hideBalances,
  onClose,
  onConfirm,
}: PayStatementModalProps) {
  const liquid = accounts.filter((account) => account.type !== 'investment');
  const [accountId, setAccountId] = useState(card.paymentAccountId ?? liquid[0]?.id ?? '');
  const [error, setError] = useState('');
  useEscapeKey(onClose);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!accountId) {
      setError('Escolha a conta que vai pagar a fatura.');
      return;
    }
    onConfirm(accountId);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="pay-statement-title" onClick={onClose}>
      <div className="w-full sm:max-w-[420px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 animate-fade-slide" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id="pay-statement-title" className="text-[17px] font-semibold text-[#F2F7F5]">Pagar fatura</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-2 rounded-lg text-[#7C8F89]"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-[13px] text-[#B7C8C2]">
            {card.nickname} · fatura atual {formatBRL(amount, hideBalances)}
          </p>
          <p className="text-[12.5px] text-[#9AADA6]">O valor sai da conta escolhida, a dívida do cartão diminui e o limite disponível volta a subir.</p>
          <div>
            <label htmlFor="pay-account" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Conta de pagamento</label>
            <select id="pay-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5]">
              {liquid.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.nickname}</option>
              ))}
            </select>
          </div>
          {error && <p className="text-[12.5px] text-[#E67C7C]">{error}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[#26322E] text-[13.5px] text-[#B7C8C2]">Cancelar</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#16C784] text-[#071510] text-[13.5px] font-semibold">Confirmar pagamento</button>
          </div>
        </form>
      </div>
    </div>
  );
}
