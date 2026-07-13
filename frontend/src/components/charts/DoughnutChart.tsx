import { useEffect, useRef } from 'react';
import {
  ArcElement,
  Chart,
  DoughnutController,
  Tooltip,
} from 'chart.js';
import type { ChartData } from 'chart.js';

import { chartColors } from '@/components/charts/chartjs-config';
import { formatCount } from '@/components/charts/chart-utils';

Chart.register(DoughnutController, ArcElement, Tooltip);
Chart.overrides.doughnut.cutout = '78%';

interface DoughnutChartProps {
  data: ChartData<'doughnut'>;
  width?: number;
  height?: number;
}

export default function DoughnutChart({
  data,
  width = 389,
  height = 220,
}: DoughnutChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const legendRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const chart = new Chart(canvas, {
      type: 'doughnut',
      data,
      options: {
        layout: { padding: 16 },
        plugins: {
          legend: { display: false },
          tooltip: {
            titleColor: chartColors.tooltipTitleColor,
            bodyColor: chartColors.tooltipBodyColor,
            backgroundColor: chartColors.tooltipBgColor,
            borderColor: chartColors.tooltipBorderColor,
            callbacks: {
              label: (ctx) => `${ctx.label}: ${formatCount(ctx.parsed)}`,
            },
          },
        },
        interaction: { intersect: false, mode: 'nearest' },
        animation: { duration: 400 },
        maintainAspectRatio: false,
      },
      plugins: [{
        id: 'htmlLegend',
        afterUpdate(c) {
          const ul = legendRef.current;
          if (!ul) return;
          ul.replaceChildren();
          const items = c.options.plugins?.legend?.labels?.generateLabels?.(c);
          items?.forEach((item) => {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className =
              'inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs text-muted shadow-sm dark:bg-gray-800';
            button.style.opacity = item.hidden ? '0.35' : '1';
            button.onclick = () => {
              c.toggleDataVisibility(item.index!);
              c.update();
            };
            const dot = document.createElement('span');
            dot.style.cssText =
              `display:block;width:8px;height:8px;border-radius:9999px;background:${item.fillStyle}`;
            const label = document.createElement('span');
            label.textContent = item.text;
            button.append(dot, label);
            li.appendChild(button);
            ul.appendChild(li);
          });
        },
      }],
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
    <div className="flex flex-col justify-center">
      <div className="h-[220px]">
        <canvas ref={canvasRef} width={width} height={height} />
      </div>
      <div className="px-5 pb-4">
        <ul ref={legendRef} className="-m-1 flex flex-wrap justify-center" />
      </div>
    </div>
  );
}
