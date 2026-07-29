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

  // Suspensos são uma fatia própria: sem ela, válidos + revogados não
  // fecham com o total assim que um certificado entra em certificateHold.
  const chartData = useMemo<ChartData<'doughnut'>>(() => ({
    labels: ['Válidos', 'Revogados', 'Suspensos'],
    datasets: [{
      label: 'Status',
      data: [
        stats?.valid_certificates ?? 0,
        stats?.revoked_certificates ?? 0,
        stats?.held_certificates ?? 0,
      ],
      backgroundColor: [CHART_COLORS.valid, CHART_COLORS.revoked, CHART_COLORS.held],
      hoverBackgroundColor: ['#16a34a', '#dc2626', '#d97706'],
      borderWidth: 0,
    }],
  }), [
    stats?.valid_certificates,
    stats?.revoked_certificates,
    stats?.held_certificates,
  ]);

  if (loading) {
    return <Skeleton className="h-[260px] w-full" />;
  }

  if (total === 0) {
    return (
      <div className="flex h-[260px] items-center justify-center text-sm text-muted">
        Nenhum certificado para exibir.
      </div>
    );
  }

  return <DoughnutChart data={chartData} />;
}
