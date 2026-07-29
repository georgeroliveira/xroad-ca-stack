import { Chart, Legend, Tooltip } from 'chart.js';

Chart.register(Tooltip, Legend);

Chart.defaults.font.family = '"Inter", system-ui, sans-serif';
Chart.defaults.font.weight = 500;
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.displayColors = true;
Chart.defaults.plugins.tooltip.mode = 'nearest';
Chart.defaults.plugins.tooltip.intersect = false;
Chart.defaults.plugins.tooltip.position = 'nearest';
Chart.defaults.plugins.tooltip.caretSize = 0;
Chart.defaults.plugins.tooltip.caretPadding = 12;
Chart.defaults.plugins.tooltip.cornerRadius = 8;
Chart.defaults.plugins.tooltip.padding = 10;

/** Chart palette — Mosaic semantic (Água/Madeira/Fogo). */
export const CHART_COLORS = {
  brand: '#3b82f6',
  brandDark: '#2563eb',
  accent: '#2eb55f',
  valid: '#2eb55f',
  revoked: '#ff5656',
  /** Suspenso (certificateHold) — reversível, por isso âmbar e não vermelho. */
  held: '#f59e0b',
  slate: '#6b7280',
  text: '#9ca3af',
  grid: '#e5e7eb',
  tooltipBg: '#ffffff',
  tooltipBorder: '#e5e7eb',
  tooltipTitle: '#111827',
  tooltipBody: '#4b5563',
} as const;

interface ChartArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface ColorStop {
  stop: number;
  color: string;
}

export const chartAreaGradient = (
  ctx: CanvasRenderingContext2D | null,
  chartArea: ChartArea | null,
  colorStops: ColorStop[] | null,
): CanvasGradient | string => {
  if (!ctx || !chartArea || !colorStops?.length) return 'transparent';
  const gradient = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top);
  colorStops.forEach(({ stop, color }) => gradient.addColorStop(stop, color));
  return gradient;
};

export const chartColors = {
  textColor: CHART_COLORS.text,
  gridColor: CHART_COLORS.grid,
  tooltipTitleColor: CHART_COLORS.tooltipTitle,
  tooltipBodyColor: CHART_COLORS.tooltipBody,
  tooltipBgColor: CHART_COLORS.tooltipBg,
  tooltipBorderColor: CHART_COLORS.tooltipBorder,
};
