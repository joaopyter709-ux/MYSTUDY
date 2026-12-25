interface ConfirmDeleteActionsProps {
  message: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteActions({
  message,
  confirmLabel = 'Sim, excluir',
  onCancel,
  onConfirm,
}: ConfirmDeleteActionsProps) {
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-[#E67C7C] leading-snug">{message}</p>
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl border border-[#26322E] text-[13.5px] font-medium text-[#B7C8C2] hover:text-[#F2F7F5] hover:bg-[#1B2421] transition-colors"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-4 py-2.5 rounded-xl bg-[#C94F4F] hover:bg-[#D85C5C] text-white text-[13.5px] font-semibold transition-colors cursor-pointer"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
