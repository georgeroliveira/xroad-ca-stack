import { Chart, Tooltip } from 'chart.js';

Chart.register(Tooltip);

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

/** Premium palette aligned with tailwind brand/accent tokens. */
export const CHART_COLORS = {
  brand: '#4a7cbc',
  brandDark: '#223c63',
  accent: '#24c97a',
  valid: '#24c97a',
  revoked: '#ef4444',
  slate: '#6a9ad4',
  text: '#8fb8e3',
  grid: '#e8f1fa',
  tooltipBg: '#ffffff',
  tooltipBorder: '#dceaf7',
  tooltipTitle: '#182a47',
  tooltipBody: '#2d4f7f',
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
