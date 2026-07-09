export const formatCount = (value: number): string =>
  Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);
