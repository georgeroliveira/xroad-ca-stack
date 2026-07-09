import { useMemo } from 'react';
import type { ChartData } from 'chart.js';

import CategoryBarChart from '@/components/charts/CategoryBarChart';
import { CHART_COLORS } from '@/components/charts/chartjs-config';
import { Skeleton } from '@/components/ui';
import type { Stats } from '@/types';

interface CaProfileChartProps {
  stats: Stats | null;
  loading?: boolean;
}

export default function CaProfileChart({ stats, loading }: CaProfileChartProps) {
  const total = (stats?.auth_certificates ?? 0) + (stats?.sign_certificates ?? 0);

  const chartData = useMemo<ChartData<'bar'>>(() => ({
    labels: ['Auth', 'Sign'],
    datasets: [{
      label: 'Certificados',
      data: [stats?.auth_certificates ?? 0, stats?.sign_certificates ?? 0],
      backgroundColor: [CHART_COLORS.brand, CHART_COLORS.accent],
      hoverBackgroundColor: [CHART_COLORS.brandDark, '#17845f'],
      borderRadius: 6,
      borderSkipped: false,
      barThickness: 48,
    }],
  }), [stats?.auth_certificates, stats?.sign_certificates]);

  if (loading) {
    return <Skeleton className="h-[220px] w-full" />;
  }

  if (total === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-sm text-gray-400">
        Nenhum certificado emitido ainda.
      </div>
    );
  }

  return <CategoryBarChart data={chartData} />;
}
