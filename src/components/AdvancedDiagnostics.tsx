import { useState, type ReactNode } from 'react';
import { ChevronDown, Wrench } from 'lucide-react';

interface AdvancedDiagnosticsProps {
  title?: string;
  description?: string;
  children: ReactNode;
}

export function AdvancedDiagnostics({
  title = 'Avançado / Diagnóstico',
  description = 'Detalhes técnicos para configuração e suporte. O uso diário do app não depende desta seção.',
  children,
}: AdvancedDiagnosticsProps) {
  const [open, setOpen] = useState(false);

  return (
    <section className="bg-[#141918] border border-[#202826] rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-5 sm:px-6 py-4 text-left hover:bg-[#18201E] transition-colors cursor-pointer"
      >
        <span className="flex items-start gap-2.5 min-w-0">
          <Wrench className="w-4 h-4 text-[#16C784] shrink-0 mt-0.5" />
          <span>
            <span className="block text-[15px] font-semibold text-[#F2F7F5]">{title}</span>
            <span className="block text-[12.5px] text-[#9AADA6] mt-0.5 leading-relaxed">
              {description}
            </span>
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#9AADA6] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="px-5 sm:px-6 pb-5 sm:pb-6 space-y-4 border-t border-[#1E2624] pt-4">{children}</div>}
    </section>
  );
}
