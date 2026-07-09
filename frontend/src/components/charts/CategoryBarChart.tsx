import { useEffect, useRef } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  LinearScale,
  Tooltip,
} from 'chart.js';
import type { ChartData } from 'chart.js';

import { chartColors } from '@/components/charts/chartjs-config';
import { formatCount } from '@/components/charts/chart-utils';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

interface CategoryBarChartProps {
  data: ChartData<'bar'>;
  width?: number;
  height?: number;
}

export default function CategoryBarChart({
  data,
  width = 595,
  height = 220,
}: CategoryBarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const chart = new Chart(canvas, {
      type: 'bar',
      data,
      options: {
        layout: {
          padding: { top: 8, right: 16, bottom: 8, left: 8 },
        },
        scales: {
          y: {
            beginAtZero: true,
            border: { display: false },
            ticks: {
              maxTicksLimit: 5,
              color: chartColors.textColor,
              callback: (value) => formatCount(Number(value)),
            },
            grid: { color: chartColors.gridColor },
          },
          x: {
            border: { display: false },
            grid: { display: false },
            ticks: { color: chartColors.textColor },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            titleColor: chartColors.tooltipTitleColor,
            bodyColor: chartColors.tooltipBodyColor,
            backgroundColor: chartColors.tooltipBgColor,
            borderColor: chartColors.tooltipBorderColor,
            callbacks: {
              title: () => '',
              label: (ctx) => formatCount(Number(ctx.parsed.y ?? 0)),
            },
          },
        },
        interaction: { intersect: false, mode: 'nearest' },
        animation: { duration: 400 },
        maintainAspectRatio: false,
      },
    });

    chartRef.current = chart;
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.data = data;
    chart.update();
  }, [data]);

  return (
    <div className="h-[220px] px-2">
      <canvas ref={canvasRef} width={width} height={height} />
    </div>
  );
}
