import {
  ArrowLeftRight,
  Landmark,
  LayoutGrid,
  Link2,
  PiggyBank,
  Scale,
  Settings,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { NavigationTab } from '../domain/models.ts';

interface SidebarProps {
  activeTab: NavigationTab;
  settingsSection?: 'general' | 'privacy';
  onSelectTab: (tab: NavigationTab) => void;
  onSelectPrivacy: () => void;
}

const PRIMARY_ITEMS: Array<{ id: NavigationTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'overview', label: 'Visão Geral', icon: LayoutGrid },
  { id: 'accounts', label: 'Contas', icon: Landmark },
  { id: 'connections', label: 'Conexões', icon: Link2 },
  { id: 'transactions', label: 'Movimentações', icon: ArrowLeftRight },
];

const WEALTH_ITEMS: Array<{ id: NavigationTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'wealth', label: 'Patrimônio', icon: Scale },
  { id: 'savings', label: 'Economias', icon: PiggyBank },
  { id: 'evolution', label: 'Evolução', icon: TrendingUp },
];

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="24" height="24" rx="7" fill="#0F2C22" stroke="#1F5642" strokeWidth="1.2" />
        <path
          d="M7.5 18.5L11.8 13.5L15.2 16L20.5 9.5"
          stroke="#16C784"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17.2 9.5H20.5V12.8"
          stroke="#22B8CF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[15px] font-bold tracking-[0.06em] text-[#F2F7F5]">
        MY<span className="text-[#16C784]">BALANCE</span>
      </span>
    </div>
  );
}

export function Sidebar({
  activeTab,
  settingsSection = 'general',
  onSelectTab,
  onSelectPrivacy,
}: SidebarProps) {
  const renderNavButton = (item: { id: NavigationTab; label: string; icon: typeof LayoutGrid }) => {
    const Icon = item.icon;
    const isActive =
      item.id === 'settings'
        ? activeTab === 'settings' && settingsSection === 'general'
        : activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C784]/60 ${
          isActive
            ? 'bg-[#202927] text-[#F2F7F5]'
            : 'text-[#8FA19B] hover:text-[#E2EDE9] hover:bg-[#18201E]'
        }`}
      >
        <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#16C784]' : 'text-[#6D807A]'}`} />
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="hidden lg:flex flex-col w-[252px] shrink-0 bg-[#111514] border-r border-[#1E2523] min-h-screen sticky top-0 h-screen">
      <div className="h-[68px] flex items-center px-5 border-b border-[#1E2523]">
        <BrandMark />
      </div>

      <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto" aria-label="Navegação principal">
        <div className="space-y-1">
          <div className="px-3 mb-2 text-[11px] font-medium text-[#5D6E68]">Principal</div>
          {PRIMARY_ITEMS.map(renderNavButton)}
        </div>

        <div className="space-y-1">
          <div className="px-3 mb-2 text-[11px] font-medium text-[#5D6E68]">Patrimônio</div>
          {WEALTH_ITEMS.map(renderNavButton)}
        </div>

        <div className="space-y-1">
          <div className="px-3 mb-2 text-[11px] font-medium text-[#5D6E68]">Sistema</div>
          {renderNavButton({ id: 'settings', label: 'Ajustes', icon: Settings })}
        </div>
      </nav>

      <div className="px-3 py-4 border-t border-[#1E2523]">
        <button
          type="button"
          onClick={onSelectPrivacy}
          aria-current={activeTab === 'settings' && settingsSection === 'privacy' ? 'page' : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
            activeTab === 'settings' && settingsSection === 'privacy'
              ? 'bg-[#202927] text-[#F2F7F5]'
              : 'text-[#7C8F89] hover:text-[#E2EDE9] hover:bg-[#18201E]'
          }`}
        >
          <ShieldCheck
            className={`w-[17px] h-[17px] shrink-0 ${
              activeTab === 'settings' && settingsSection === 'privacy' ? 'text-[#16C784]' : 'text-[#5D6E68]'
            }`}
          />
          <span>Privacidade & Arquitetura</span>
        </button>
      </div>
    </aside>
  );
}
