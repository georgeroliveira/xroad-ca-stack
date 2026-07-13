import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, History } from 'lucide-react';
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Skeleton, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import EmptyState from '@/components/EmptyState';
import { api, ApiError } from '@/lib/api';
import { auditEventTone, formatAuditDetail } from '@/lib/audit';
import { formatDate, truncateMiddle } from '@/lib/utils';
import { toast } from 'sonner';

const REFRESH_MS = 30_000;
const PAGE_LIMIT = 100;

export default function AuditLog() {
  const query = useQuery({
    queryKey: ['audit-log', PAGE_LIMIT],
    queryFn: () => api.listAuditLog({ limit: PAGE_LIMIT }),
    refetchInterval: REFRESH_MS,
  });

  useEffect(() => {
    if (query.error) {
      const msg = query.error instanceof ApiError
        ? query.error.message
        : 'Falha ao carregar o registro de auditoria';
      toast.error(msg);
    }
  }, [query.error]);

  const entries = query.data?.entries ?? null;
  const loading = query.isLoading;
  const isError = query.isError;

  return (
    <div>
      <PageHeader
        title="Registro de auditoria"
        description="Linha do tempo de operações: assinaturas, revogações e falhas de validação."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-muted" aria-hidden="true" />
            Eventos recentes
          </CardTitle>
          <CardDescription>
            Últimos {PAGE_LIMIT} registros do PostgreSQL (atualiza a cada 30s).
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-3 pt-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-5 py-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : isError ? (
            <EmptyState
              icon={AlertTriangle}
              title="Não foi possível carregar os eventos"
              description="Verifique a conexão com a API e tente novamente. A página atualiza automaticamente a cada 30 segundos."
              tone="warning"
              compact
            />
          ) : entries && entries.length > 0 ? (
            <Table>
              <THead>
                <TR>
                  <TH className="whitespace-nowrap">Data</TH>
                  <TH>Evento</TH>
                  <TH>Origem</TH>
                  <TH>Serial</TH>
                  <TH>Detalhe</TH>
                </TR>
              </THead>
              <TBody>
                {entries.map((row) => (
                  <TR key={row.id}>
                    <TD className="whitespace-nowrap text-xs text-muted">
                      {formatDate(row.timestamp)}
                    </TD>
                    <TD>
                      <Badge tone={auditEventTone(row.event_type)}>
                        {row.event_type}
                      </Badge>
                    </TD>
                    <TD className="font-mono text-xs text-secondary">
                      {row.actor ?? '—'}
                    </TD>
                    <TD className="font-mono text-xs">
                      {row.serial ? truncateMiddle(row.serial, 18) : '—'}
                    </TD>
                    <TD className="max-w-md truncate text-xs text-secondary">
                      {formatAuditDetail(row)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState
              icon={History}
              title="Nenhum evento registrado"
              description="Assine ou revogue um certificado para ver entradas aqui."
              compact
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
