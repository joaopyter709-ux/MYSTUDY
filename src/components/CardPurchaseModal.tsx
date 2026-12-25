import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CreditCard, TransactionCategory } from '../domain/models.ts';
import { CATEGORIES_BY_TYPE } from '../data/institutions.ts';
import { useEscapeKey } from '../hooks/useEscapeKey.ts';
import { parseBRLInput, todayISODate } from '../utils/formatters.ts';
import { DateFieldBR } from './DateFieldBR.tsx';

interface CardPurchaseModalProps {
  cards: CreditCard[];
  onClose: () => void;
  onSave: (payload: {
    cardId: string;
    description: string;
    amount: number;
    installments: number;
    date: string;
    category: TransactionCategory;
    notes?: string;
  }) => void;
}

export function CardPurchaseModal({ cards, onClose, onSave }: CardPurchaseModalProps) {
  const [cardId, setCardId] = useState(cards[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [installments, setInstallments] = useState('1');
  const [date, setDate] = useState(todayISODate());
  const [category, setCategory] = useState<TransactionCategory>('Compras');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEscapeKey(onClose);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!cardId) {
      setError('Cadastre um cartão antes de lançar a compra.');
      return;
    }
    const amount = parseBRLInput(amountInput);
    const n = Number(installments);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > 48) {
      setError('Informe de 1 a 48 parcelas.');
      return;
    }
    if (!description.trim()) {
      setError('Informe a descrição da compra.');
      return;
    }
    onSave({
      cardId,
      description: description.trim(),
      amount,
      installments: n,
      date,
      category,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="purchase-modal-title" onClick={onClose}>
      <div className="w-full sm:max-w-[460px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-slide" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="purchase-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">Compra no cartão</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-2 rounded-lg text-[#7C8F89]"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-[12.5px] text-[#9AADA6]">A compra vira compromisso do cartão. O saldo bancário permanece igual até o pagamento da fatura.</p>
          <div>
            <label htmlFor="buy-card" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Cartão</label>
            <select id="buy-card" value={cardId} onChange={(e) => setCardId(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5]">
              {cards.map((card) => <option key={card.id} value={card.id}>{card.nickname}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="buy-amount" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Valor (R$)</label>
              <input id="buy-amount" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} placeholder="0,00" className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[15px] font-semibold text-[#F2F7F5]" />
            </div>
            <div>
              <label htmlFor="buy-n" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Parcelas</label>
              <input id="buy-n" value={installments} onChange={(e) => setInstallments(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]" />
            </div>
          </div>
          <div>
            <label htmlFor="buy-desc" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Descrição</label>
            <input id="buy-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Notebook 3x" className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="buy-date" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Data</label>
              <DateFieldBR id="buy-date" value={date} onChange={setDate} />
            </div>
            <div>
              <label htmlFor="buy-cat" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Categoria</label>
              <select id="buy-cat" value={category} onChange={(e) => setCategory(e.target.value as TransactionCategory)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5]">
                {CATEGORIES_BY_TYPE.expense.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="buy-notes" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">Observação opcional</label>
            <input id="buy-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5]" />
          </div>
          {error && <p className="text-[12.5px] text-[#E67C7C]">{error}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-[#26322E] text-[13.5px] text-[#B7C8C2]">Cancelar</button>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#16C784] text-[#071510] text-[13.5px] font-semibold">Registrar compra</button>
          </div>
        </form>
      </div>
    </div>
  );
}
