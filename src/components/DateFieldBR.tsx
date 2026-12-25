import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { dateBRToISO, isoToDateBR } from '../utils/formatters.ts';

interface DateFieldBRProps {
  id: string;
  value: string;
  onChange: (isoDate: string) => void;
}

export function DateFieldBR({ id, value, onChange }: DateFieldBRProps) {
  const [text, setText] = useState(() => isoToDateBR(value));

  useEffect(() => {
    setText(isoToDateBR(value));
  }, [value]);

  const commitText = (raw: string) => {
    if (!raw.trim()) {
      onChange('');
      setText('');
      return;
    }
    const iso = dateBRToISO(raw);
    if (iso) {
      onChange(iso);
      setText(isoToDateBR(iso));
      return;
    }
    setText(isoToDateBR(value));
  };

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/AAAA"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => commitText(text)}
        className="w-full rounded-xl bg-[#101413] border border-[#24302C] px-3.5 py-2.5 pr-11 text-[14px] text-[#F2F7F5] placeholder:text-[#7A8C86] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
      />
      <label
        htmlFor={`${id}-picker`}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#9AADA6] hover:text-[#F2F7F5] cursor-pointer"
        title="Abrir calendário"
      >
        <CalendarDays className="w-4 h-4" />
        <span className="sr-only">Abrir calendário</span>
      </label>
      <input
        id={`${id}-picker`}
        type="date"
        lang="pt-BR"
        value={value}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 opacity-0 cursor-pointer"
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}
