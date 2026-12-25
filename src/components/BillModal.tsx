import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  BankAccount,
  BillKind,
  PayableBill,
  PaymentMethod,
  TransactionCategory,
} from '../domain/models.ts';
import { CATEGORIES_BY_TYPE } from '../data/institutions.ts';
import { useEscapeKey } from '../hooks/useEscapeKey.ts';
import { formatNumberForInput, parseBRLInput, todayISODate } from '../utils/formatters.ts';
import { DateFieldBR } from './DateFieldBR.tsx';

const BILL_KIND_LABELS: Record<BillKind, string> = {
  bill: 'Conta / boleto',
  credit_card: 'Fatura de cartão',
  debt: 'Dívida / parcela',
  expense: 'Gasto previsto',
};

interface BillModalProps {
  accounts: BankAccount[];
  initialBill: PayableBill | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    description: string;
    amount: number;
    dueDate: string;
    category: TransactionCategory;
    kind: BillKind;
    accountId?: string;
    paymentMethod?: PaymentMethod;
    notes?: string;
  }) => void;
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  debit: 'Débito',
  boleto: 'Boleto',
  card: 'Cartão',
  transfer: 'Transferência',
};

export function BillModal({ accounts, initialBill, onClose, onSave }: BillModalProps) {
  const [description, setDescription] = useState(initialBill?.description ?? '');
  const [amountInput, setAmountInput] = useState(
    initialBill ? formatNumberForInput(initialBill.amount) : ''
  );
  const [dueDate, setDueDate] = useState(initialBill?.dueDate ?? todayISODate());
  const [category, setCategory] = useState<TransactionCategory>(
    initialBill?.category ?? 'Moradia'
  );
  const [kind, setKind] = useState<BillKind>(initialBill?.kind ?? 'bill');
  const [accountId, setAccountId] = useState(initialBill?.accountId ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>(initialBill?.paymentMethod ?? '');
  const [notes, setNotes] = useState(initialBill?.notes ?? '');
  const [error, setError] = useState('');

  useEscapeKey(onClose);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseBRLInput(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }
    const trimmed = description.trim();
    if (!trimmed) {
      setError('Informe uma descrição para a conta a pagar.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      setError('Informe o vencimento no formato DD/MM/AAAA.');
      return;
    }

    onSave({
      id: initialBill?.id,
      description: trimmed,
      amount: parsedAmount,
      dueDate,
      category,
      kind,
      accountId: accountId || undefined,
      paymentMethod: paymentMethod || undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[460px] bg-[#141918] border border-[#24302C] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="bill-modal-title" className="text-[17px] font-semibold text-[#F2F7F5]">
            {initialBill ? 'Editar conta a pagar' : 'Nova conta a pagar'}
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
          <div>
            <label htmlFor="bill-desc" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Descrição
            </label>
            <input
              id="bill-desc"
              type="text"
              autoFocus
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Aluguel, fatura do cartão, IPVA"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#7A8C86] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="bill-amount" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Valor (R$)
              </label>
              <input
                id="bill-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[15px] font-semibold text-[#F2F7F5] tabular-nums placeholder:text-[#7A8C86] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>
            <div>
              <label htmlFor="bill-due" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Vencimento
              </label>
              <DateFieldBR id="bill-due" value={dueDate} onChange={setDueDate} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="bill-kind" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Tipo
              </label>
              <select
                id="bill-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as BillKind)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              >
                {(Object.keys(BILL_KIND_LABELS) as BillKind[]).map((item) => (
                  <option key={item} value={item}>
                    {BILL_KIND_LABELS[item]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bill-category" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
                Categoria
              </label>
              <select
                id="bill-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              >
                {CATEGORIES_BY_TYPE.expense.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="bill-account" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Conta vinculada (opcional)
            </label>
            <select
              id="bill-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            >
              <option value="">Sem conta vinculada</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.nickname}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bill-method" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Forma de pagamento
            </label>
            <select
              id="bill-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            >
              <option value="">Não informada</option>
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bill-notes" className="block text-[12.5px] text-[#9BB0A9] mb-1.5">
              Observação opcional
            </label>
            <input
              id="bill-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalhes adicionais"
              className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 text-[14px] text-[#F2F7F5] placeholder:text-[#7A8C86] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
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
              {initialBill ? 'Salvar' : 'Adicionar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
