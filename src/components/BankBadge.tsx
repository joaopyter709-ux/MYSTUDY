import { getInstitutionById } from '../data/institutions.ts';

interface BankBadgeProps {
  institutionId: string;
  customName?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-[11px] rounded-lg',
  md: 'w-10 h-10 text-xs rounded-xl',
  lg: 'w-11 h-11 text-sm rounded-xl',
};

export function BankBadge({ institutionId, customName, size = 'md' }: BankBadgeProps) {
  const institution = getInstitutionById(institutionId);
  const label =
    institutionId === 'other' && customName
      ? customName
          .trim()
          .split(/\s+/)
          .map((part) => part[0] ?? '')
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : institution.monogram;

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center font-semibold tracking-tight border border-[#24322E] bg-[#161F1C] ${SIZE_CLASSES[size]}`}
      style={{ color: institution.accentHex }}
      aria-hidden="true"
    >
      {label || 'MB'}
    </div>
  );
}
