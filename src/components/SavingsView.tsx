import { useMemo, useState } from 'react';
import { Plus, Trash2, TrendingUp } from 'lucide-react';
import type { BankAccount, SavingsGoal } from '../domain/models.ts';
import { formatBRL, formatDateBR, formatPercent } from '../utils/formatters.ts';
import { BankBadge } from './BankBadge.tsx';
import { ConfirmDeleteActions } from './ConfirmDeleteActions.tsx';

interface SavingsViewProps {
  goals: SavingsGoal[];
  accounts: BankAccount[];
  hideBalances: boolean;
  onAddGoal: () => void;
  onContributeGoal: (goal: SavingsGoal) => void;
  onDeleteGoal: (goalId: string) => void;
}

export function SavingsView({
  goals,
  accounts,
  hideBalances,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
}: SavingsViewProps) {
  const [confirmingGoalId, setConfirmingGoalId] = useState<string | null>(null);

  const accountMap = useMemo(() => {
    const map = new Map<string, BankAccount>();
    for (const acc of accounts) map.set(acc.id, acc);
    return map;
  }, [accounts]);

  const totals = useMemo(() => {
    const current = goals.reduce((s, g) => s + g.currentAmount, 0);
    const target = goals.reduce((s, g) => s + g.targetAmount, 0);
    return {
      current,
      target,
      remaining: Math.max(0, target - current),
      pct: target > 0 ? (current / target) * 100 : 0,
    };
  }, [goals]);

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Top Summary Banner */}
      <section className="balance-card-gradient rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[12.5px] text-[#9BB3AA]">Total direcionado às metas</p>
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-[30px] font-bold text-[#F2F7F5] tabular-nums tracking-tight leading-none">
              {formatBRL(totals.current, hideBalances)}
            </h2>
            <span className="text-[13px] text-[#16C784] font-medium tabular-nums">
              {formatPercent(totals.pct)} de {formatBRL(totals.target, hideBalances)}
            </span>
          </div>
          <p className="text-[12.5px] text-[#83A197]">
            Faltam {formatBRL(totals.remaining, hideBalances)} para concluir todos os objetivos
          </p>
        </div>

        <button
          type="button"
          onClick={onAddGoal}
          className="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Nova meta
        </button>
      </section>

      {goals.length === 0 ? (
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-10 text-center">
          <p className="text-[15px] font-medium text-[#D8E5E0]">Nenhuma meta cadastrada ainda.</p>
          <p className="text-[13px] text-[#7B8E88] mt-1">
            Organize suas economias por objetivo e acompanhe a evolução vinculada às suas contas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {goals.map((goal) => {
            const pct =
              goal.targetAmount > 0 ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100) : 0;
            const linkedAccount = accountMap.get(goal.accountId);
            const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
            const confirming = confirmingGoalId === goal.id;

            return (
              <article
                key={goal.id}
                className="bg-[#141918] border border-[#202826] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#2C3A36] transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] text-[#7B8E88]">
                      {goal.category}
                      <span aria-hidden="true"> · </span>
                      Prazo {formatDateBR(goal.targetDate)}
                    </p>
                    <h3 className="text-[16px] font-semibold text-[#F2F7F5] mt-1 truncate">
                      {goal.name}
                    </h3>
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-[22px] font-bold text-[#F2F7F5]">
                      {formatBRL(goal.currentAmount, hideBalances)}
                    </span>
                    <span className="text-[12.5px] font-semibold text-[#16C784]">
                      {formatPercent(pct)}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#1D2624] rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0E8A63] to-[#16C784] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-[#7B8E88] mt-2 tabular-nums">
                    <span>Meta: {formatBRL(goal.targetAmount, hideBalances)}</span>
                    <span>
                      {remaining === 0
                        ? 'Concluída'
                        : `Falta ${formatBRL(remaining, hideBalances)}`}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1E2624] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {linkedAccount ? (
                        <>
                          <BankBadge
                            institutionId={linkedAccount.institutionId}
                            customName={linkedAccount.customInstitutionName}
                            size="sm"
                          />
                          <span className="text-[12.5px] text-[#9EB0AA] truncate">
                            {linkedAccount.nickname}
                          </span>
                        </>
                      ) : (
                        <span className="text-[12px] text-[#6D807A]">Sem conta vinculada</span>
                      )}
                    </div>

                    {!confirming && (
                      <button
                        type="button"
                        onClick={() => onContributeGoal(goal)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#172822] hover:bg-[#1E362D] border border-[#234337] text-[#16C784] text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        Aportar
                      </button>
                    )}
                  </div>

                  {confirming ? (
                    <ConfirmDeleteActions
                      message={`Excluir a meta ${goal.name}? Essa ação não pode ser desfeita.`}
                      onCancel={() => setConfirmingGoalId(null)}
                      onConfirm={() => {
                        onDeleteGoal(goal.id);
                        setConfirmingGoalId(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingGoalId(goal.id)}
                      aria-label={`Excluir meta ${goal.name}`}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#442929] bg-[#211515] hover:bg-[#2C1B1B] text-[#E67C7C] text-[13px] font-semibold transition-colors cursor-pointer min-h-[44px]"
                    >
                      <Trash2 className="w-4 h-4" />
                      Excluir
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
