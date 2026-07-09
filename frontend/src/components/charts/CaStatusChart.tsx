import { useMemo } from 'react';
import type { ChartData } from 'chart.js';

import DoughnutChart from '@/components/charts/DoughnutChart';
import { CHART_COLORS } from '@/components/charts/chartjs-config';
import { Skeleton } from '@/components/ui';
import type { Stats } from '@/types';

interface CaStatusChartProps {
  stats: Stats | null;
  loading?: boolean;
}

export default function CaStatusChart({ stats, loading }: CaStatusChartProps) {
  const total = stats?.total_certificates ?? 0;

  const chartData = useMemo<ChartData<'doughnut'>>(() => ({
    labels: ['Válidos', 'Revogados'],
    datasets: [{
      label: 'Status',
      data: [stats?.valid_certificates ?? 0, stats?.revoked_certificates ?? 0],
      backgroundColor: [CHART_COLORS.valid, CHART_COLORS.revoked],
      hoverBackgroundColor: ['#16a34a', '#dc2626'],
      borderWidth: 0,
    }],
  }), [stats?.valid_certificates, stats?.revoked_certificates]);

  if (loading) {
    return <Skeleton className="h-[260px] w-full" />;
  }

  if (total === 0) {
    return (
      <div className="flex h-[260px] items-center justify-center text-sm text-gray-400">
        Nenhum certificado para exibir.
      </div>
    );
  }

  return <DoughnutChart data={chartData} />;
}
