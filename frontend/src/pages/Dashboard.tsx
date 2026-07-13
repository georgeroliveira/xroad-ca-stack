import { useEffect, useMemo, type ComponentType } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, CheckCircle2, FileText, Layers, PlusCircle, Server, ShieldOff, AlertTriangle,
} from 'lucide-react';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
  ProfileBadge, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR, Button,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import EmptyState from '@/components/EmptyState';
import IconContainer from '@/components/IconContainer';
import { api, ApiError } from '@/lib/api';
import { useSetup } from '@/contexts/SetupContext';
import { getServiceUrls } from '@/lib/service-urls';
import CaProfileChart from '@/components/charts/CaProfileChart';
import CaStatusChart from '@/components/charts/CaStatusChart';
import { formatDate, truncateMiddle } from '@/lib/utils';
import { toast } from 'sonner';

const REFRESH_MS = 30_000;

function StatCard({
  label, value, icon: Icon, tone, loading,
}: {
  label: string;
  value: string | number;
  icon: ComponentType<{ className?: string }>;
  tone: 'neutral' | 'success' | 'danger' | 'water';
  loading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="px-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="section-label">{label}</p>
            <div className="mt-1 text-3xl font-bold text-primary">
              {loading ? <Skeleton className="h-8 w-16" /> : value}
            </div>
          </div>
          <IconContainer icon={Icon} tone={tone} size="md" />
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { identity } = useSetup();
  const urls = useMemo(() => getServiceUrls(), []);

  const statsQuery = useQuery({
    queryKey: ['stats'],
    queryFn: () => api.getStats(),
    refetchInterval: REFRESH_MS,
  });

  const recentQuery = useQuery({
    queryKey: ['certificates', 'recent'],
    queryFn: () => api.listCertificates({ limit: 10 }),
    refetchInterval: REFRESH_MS,
  });

  useEffect(() => {
    const err = statsQuery.error ?? recentQuery.error;
    if (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao carregar o dashboard';
      toast.error(msg);
    }
  }, [statsQuery.error, recentQuery.error]);

  const stats = statsQuery.data ?? null;
  const recent = recentQuery.data?.certificates ?? null;
  const loading = statsQuery.isLoading || recentQuery.isLoading;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={
          identity?.organization
            ? `CA de desenvolvimento — ${identity.organization}`
            : 'Visão geral dos certificados emitidos.'
        }
      />

      <div className="mb-6 rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-800 dark:text-yellow-300">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Ambiente de <strong>teste / desenvolvimento</strong>. Não use esta CA como PKI de produção sem hardening adicional.
          </p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-12 gap-6">
        <Card className="col-span-full">
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <IconContainer icon={Server} tone="water" />
              <div>
                <p className="font-semibold text-primary">Configurar instância X-Road</p>
                <p className="mt-0.5 text-sm text-muted">
                  URLs de OCSP/TSA, passo a passo e download da CA para o Central Server.
                </p>
                <p className="mt-1 font-mono text-xs text-subtle">OCSP: {urls.ocsp}</p>
              </div>
            </div>
            <Link to="/xroad">
              <Button type="button">
                Abrir guia X-Road
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <div className="col-span-full sm:col-span-6 xl:col-span-3">
          <StatCard label="Total" value={stats?.total_certificates ?? 0} icon={FileText} tone="neutral" loading={loading} />
        </div>
        <div className="col-span-full sm:col-span-6 xl:col-span-3">
          <StatCard label="Válidos" value={stats?.valid_certificates ?? 0} icon={CheckCircle2} tone="success" loading={loading} />
        </div>
        <div className="col-span-full sm:col-span-6 xl:col-span-3">
          <StatCard label="Revogados" value={stats?.revoked_certificates ?? 0} icon={ShieldOff} tone="danger" loading={loading} />
        </div>
        <div className="col-span-full sm:col-span-6 xl:col-span-3">
          <StatCard
            label="Auth / Sign"
            value={stats ? `${stats.auth_certificates ?? 0} / ${stats.sign_certificates ?? 0}` : '0 / 0'}
            icon={Layers}
            tone="water"
            loading={loading}
          />
        </div>

        <Card className="col-span-full xl:col-span-6">
          <CardHeader>
            <CardTitle>Certificados por perfil</CardTitle>
            <CardDescription>Distribuição Auth vs Sign emitidos por esta CA.</CardDescription>
          </CardHeader>
          <CardContent>
            <CaProfileChart stats={stats} loading={loading} />
          </CardContent>
        </Card>

        <Card className="col-span-full xl:col-span-6">
          <CardHeader>
            <CardTitle>Status dos certificados</CardTitle>
            <CardDescription>Válidos vs revogados em todos os perfis.</CardDescription>
          </CardHeader>
          <CardContent>
            <CaStatusChart stats={stats} loading={loading} />
          </CardContent>
        </Card>

        <Card className="col-span-full">
          <CardHeader>
            <CardTitle>Atividade recente</CardTitle>
            <CardDescription>Últimos 10 certificados emitidos.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-3 pt-0 sm:px-0">
            {loading ? (
              <div className="space-y-2 px-5 py-4">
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
                    <TH>Perfil</TH>
                    <TH>Status</TH>
                    <TH>Emitido</TH>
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
                      <TD>{formatDate(c.issued_at)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : (
              <EmptyState
                icon={PlusCircle}
                title="Nenhum certificado emitido"
                description="Assine o primeiro CSR para começar a popular esta CA de teste."
                compact
                action={(
                  <Link to="/sign">
                    <Button type="button" size="sm">Assinar certificado</Button>
                  </Link>
                )}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
