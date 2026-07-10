import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Skeleton, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { auditEventTone, formatAuditDetail } from '@/lib/audit';
import { formatDate, truncateMiddle } from '@/lib/utils';
import type { AuditLogEntry } from '@/types';
import { toast } from 'sonner';

const REFRESH_MS = 30_000;
const PAGE_LIMIT = 100;

export default function AuditLog() {
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchLog = useCallback(async () => {
    try {
      const res = await api.listAuditLog({ limit: PAGE_LIMIT });
      setEntries(res.entries);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao carregar audit log';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLog();
    const id = window.setInterval(fetchLog, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [fetchLog]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Audit Log</h1>
        <p className="page-subtitle">
          Linha do tempo de operações: assinaturas, revogações e falhas de validação.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-gray-400" />
            Eventos recentes
          </CardTitle>
          <CardDescription>
            Últimos {PAGE_LIMIT} registros do PostgreSQL (atualiza a cada 30s).
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-6">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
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
                    <TD className="whitespace-nowrap text-xs text-gray-500">
                      {formatDate(row.timestamp)}
                    </TD>
                    <TD>
                      <Badge tone={auditEventTone(row.event_type)}>
                        {row.event_type}
                      </Badge>
                    </TD>
                    <TD className="font-mono text-xs text-gray-600">
                      {row.actor ?? '—'}
                    </TD>
                    <TD className="font-mono text-xs">
                      {row.serial ? truncateMiddle(row.serial, 18) : '—'}
                    </TD>
                    <TD className="max-w-md truncate text-xs text-gray-600">
                      {formatAuditDetail(row)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhum evento registrado ainda. Assine ou revogue um certificado para ver entradas aqui.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
