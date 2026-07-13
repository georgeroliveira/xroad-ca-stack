import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, FileText, Layers, Server, ShieldOff,
} from 'lucide-react';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
  ProfileBadge, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR, Button,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useSetup } from '@/contexts/SetupContext';
import { getServiceUrls } from '@/lib/service-urls';
import CaProfileChart from '@/components/charts/CaProfileChart';
import CaStatusChart from '@/components/charts/CaStatusChart';
import { formatDate, truncateMiddle } from '@/lib/utils';
import type { CertificateSummary, Stats } from '@/types';
import { toast } from 'sonner';

const REFRESH_MS = 30_000;

function StatCard({
  label, value, icon: Icon, accent, loading,
}: {
  label: string;
  value: string | number;
  icon: ComponentType<{ className?: string }>;
  accent: string;
  loading?: boolean;
}) {
  return (
    <Card className="transition-shadow hover:shadow-card-hover">
      <CardContent className="pt-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-brand-500 dark:text-brand-400">{label}</p>
            <div className="mt-1.5 text-3xl font-semibold tracking-tight text-brand-950 dark:text-brand-50">
              {loading ? <Skeleton className="h-8 w-16" /> : value}
            </div>
          </div>
          <div className={`rounded-md p-2.5 ${accent}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<CertificateSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { identity } = useSetup();
  const urls = useMemo(() => getServiceUrls(), []);

  const fetchAll = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([
        api.getStats(),
        api.listCertificates({ limit: 10 }),
      ]);
      setStats(s);
      setRecent(list.certificates);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load dashboard';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const id = window.setInterval(fetchAll, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [fetchAll]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">
          {identity?.organization
            ? `CA de desenvolvimento — ${identity.organization}`
            : 'Visão geral dos certificados emitidos.'}
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-md border border-brand-200 bg-brand-50 p-2 dark:border-brand-700 dark:bg-brand-800">
              <Server className="h-5 w-5 text-brand-700 dark:text-brand-200" />
            </div>
            <div>
              <p className="font-medium text-brand-950 dark:text-brand-50">Configurar instância X-Road</p>
              <p className="mt-0.5 text-sm text-brand-500 dark:text-brand-400">
                URLs de OCSP/TSA, passo a passo e download da CA para o Central Server.
              </p>
              <p className="mt-1 font-mono text-xs text-brand-400">OCSP: {urls.ocsp}</p>
            </div>
          </div>
          <Link to="/xroad">
            <Button type="button">
              Abrir guia X-Road
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      {/* Stat cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total" value={stats?.total_certificates ?? 0}
          icon={FileText} accent="bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-200" loading={loading} />
        <StatCard label="Valid" value={stats?.valid_certificates ?? 0}
          icon={CheckCircle2} accent="bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" loading={loading} />
        <StatCard label="Revoked" value={stats?.revoked_certificates ?? 0}
          icon={ShieldOff} accent="bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400" loading={loading} />
        <StatCard
          label="Auth / Sign"
          value={stats ? `${stats.auth_certificates} / ${stats.sign_certificates}` : '0 / 0'}
          icon={Layers} accent="bg-brand-100 text-brand-700 dark:bg-brand-800 dark:text-brand-200" loading={loading}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Certificados por perfil</CardTitle>
            <CardDescription>Distribuição Auth vs Sign emitidos por esta CA.</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <CaProfileChart stats={stats} loading={loading} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Status dos certificados</CardTitle>
            <CardDescription>Válidos vs revogados em todos os perfis.</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <CaStatusChart stats={stats} loading={loading} />
          </CardContent>
        </Card>
      </div>

      {/* Recent activity */}
      <Card>
        <CardHeader>
          <CardTitle>Atividade recente</CardTitle>
          <CardDescription>Últimos 10 certificados emitidos.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-6">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : recent && recent.length > 0 ? (
            <Table>
              <THead>
                <TR>
                  <TH>Serial</TH>
                  <TH>Subject</TH>
                  <TH>Profile</TH>
                  <TH>Status</TH>
                  <TH>Issued</TH>
                </TR>
              </THead>
              <TBody>
                {recent.map((c) => (
                  <TR
                    key={c.serial}
                    className="cursor-pointer"
                    onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                  >
                    <TD className="font-mono text-xs">{truncateMiddle(c.serial, 18)}</TD>
                    <TD className="max-w-xs truncate">{c.subject}</TD>
                    <TD><ProfileBadge profile={c.profile} /></TD>
                    <TD><StatusBadge status={c.status} /></TD>
                    <TD className="whitespace-nowrap">{formatDate(c.issued_at)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <div className="px-6 py-8 text-center">
              <p className="text-sm text-gray-500">Nenhum certificado emitido ainda.</p>
              <Link to="/sign" className="mt-3 inline-block">
                <Button type="button" variant="outline" size="sm">Assinar primeiro CSR</Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
