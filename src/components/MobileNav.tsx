import {
  ArrowLeftRight,
  Landmark,
  LayoutGrid,
  Link2,
  PiggyBank,
  Scale,
} from 'lucide-react';
import type { NavigationTab } from '../domain/models.ts';

interface MobileNavProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
}

const MOBILE_ITEMS: Array<{ id: NavigationTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'overview', label: 'Início', icon: LayoutGrid },
  { id: 'accounts', label: 'Contas', icon: Landmark },
  { id: 'connections', label: 'Conexões', icon: Link2 },
  { id: 'transactions', label: 'Extrato', icon: ArrowLeftRight },
  { id: 'wealth', label: 'Patrimônio', icon: Scale },
  { id: 'savings', label: 'Economias', icon: PiggyBank },
];

export function MobileNav({ activeTab, onSelectTab }: MobileNavProps) {
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#111514]/95 backdrop-blur-md border-t border-[#1E2523] pb-safe"
      aria-label="Navegação inferior"
    >
      <div className="grid grid-cols-6 h-[58px] items-center">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id ||
            (item.id === 'savings' && activeTab === 'evolution') ||
            (item.id === 'wealth' && activeTab === 'wealth');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors duration-150 focus-visible:outline-none ${
                isActive ? 'text-[#16C784]' : 'text-[#73857F] active:text-[#CFE0DA]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.8} />
              <span className="text-[10.5px] font-medium leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
