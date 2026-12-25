export interface DonutSlice {
  name: string;
  value: number;
  percent: number;
  color: string;
}

export function buildDonutSlices(
  entries: Array<[string, number]>,
  palette: string[],
  options?: { maxVisible?: number; othersLabel?: string }
): DonutSlice[] {
  const sorted = [...entries].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, value]) => sum + value, 0);
  if (total <= 0 || sorted.length === 0) return [];

  const maxVisible = options?.maxVisible ?? 6;
  const othersLabel = options?.othersLabel ?? 'Outros';
  const visible =
    sorted.length > maxVisible
      ? [
          ...sorted.slice(0, maxVisible - 1),
          [
            othersLabel,
            sorted.slice(maxVisible - 1).reduce((sum, [, value]) => sum + value, 0),
          ] as [string, number],
        ]
      : sorted;

  let allocated = 0;
  return visible.map(([name, value], index) => {
    const isLast = index === visible.length - 1;
    const rawPercent = (value / total) * 100;
    const percent = isLast ? Math.max(0, Number((100 - allocated).toFixed(2))) : Number(rawPercent.toFixed(2));
    allocated += percent;
    return {
      name,
      value,
      percent,
      color: palette[index % palette.length],
    };
  });
}
