import {
  ArrowDownLeft,
  Briefcase,
  Car,
  CreditCard,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  PiggyBank,
  Repeat,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';
import type { TransactionCategory, TransactionType } from '../domain/models.ts';

interface CategoryIconProps {
  category: TransactionCategory;
  type: TransactionType;
  size?: 'sm' | 'md';
}

export function CategoryIcon({ category, type, size = 'md' }: CategoryIconProps) {
  const iconClass = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]';
  const boxClass = size === 'sm' ? 'w-8 h-8 rounded-full' : 'w-10 h-10 rounded-full';

  const renderIcon = () => {
    switch (category) {
      case 'Salário':
        return <Briefcase className={iconClass} />;
      case 'Freelance':
        return <Laptop className={iconClass} />;
      case 'Rendimentos':
        return <TrendingUp className={iconClass} />;
      case 'Reembolso':
        return <ArrowDownLeft className={iconClass} />;
      case 'Moradia':
        return <Home className={iconClass} />;
      case 'Alimentação':
        return <Utensils className={iconClass} />;
      case 'Transporte':
        return <Car className={iconClass} />;
      case 'Saúde':
        return <HeartPulse className={iconClass} />;
      case 'Assinaturas':
        return <Repeat className={iconClass} />;
      case 'Lazer':
        return <Sparkles className={iconClass} />;
      case 'Educação':
        return <GraduationCap className={iconClass} />;
      case 'Compras':
        return <ShoppingBag className={iconClass} />;
      case 'Reserva de Emergência':
      case 'Metas':
        return <PiggyBank className={iconClass} />;
      case 'Investimentos':
        return <TrendingUp className={iconClass} />;
      case 'Ajuste de Saldo':
        return <CreditCard className={iconClass} />;
      default:
        return <Wallet className={iconClass} />;
    }
  };

  const colorClasses =
    type === 'income'
      ? 'bg-[#132922] text-[#16C784] border border-[#1E3F33]'
      : type === 'saving'
        ? 'bg-[#10282E] text-[#5ED4E6] border border-[#1F5560]'
        : 'bg-[#2A1818] text-[#E67C7C] border border-[#4A2929]';

  return (
    <div className={`inline-flex shrink-0 items-center justify-center ${boxClass} ${colorClasses}`} aria-hidden="true">
      {renderIcon()}
    </div>
  );
}
