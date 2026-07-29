import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileText, RefreshCw, Search, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Dialog, Input,
  ProfileBadge, Select, Skeleton, StatusBadge,
  Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import EmptyState from '@/components/EmptyState';
import FormField from '@/components/FormField';
import { api, ApiError } from '@/lib/api';
import { isReversible, REVOCATION_REASONS } from '@/lib/revocation';
import { formatDate, truncateMiddle } from '@/lib/utils';
import type {
  CertificateSummary, CertStatus, Profile, RevocationReason,
} from '@/types';

const PAGE_SIZE = 20;
const HARD_LIMIT = 1000;

export default function Certificates() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | CertStatus>('all');
  const [profileFilter, setProfileFilter] = useState<'all' | Profile>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revokeTarget, setRevokeTarget] = useState<CertificateSummary | null>(null);
  const [revokeReason, setRevokeReason] = useState<RevocationReason>('unspecified');
  const [revoking, setRevoking] = useState(false);
  const [unholdTarget, setUnholdTarget] = useState<CertificateSummary | null>(null);
  const [unholding, setUnholding] = useState(false);

  const listQuery = useQuery({
    queryKey: ['certificates', statusFilter, profileFilter],
    queryFn: () => api.listCertificates({
      status: statusFilter === 'all' ? undefined : statusFilter,
      profile: profileFilter === 'all' ? undefined : profileFilter,
      limit: HARD_LIMIT,
    }),
  });

  useEffect(() => {
    if (listQuery.error) {
      toast.error(
        listQuery.error instanceof ApiError
          ? listQuery.error.message
          : 'Falha ao carregar certificados',
      );
    }
  }, [listQuery.error]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, profileFilter]);

  const items = listQuery.data?.certificates ?? [];
  const loading = listQuery.isLoading;
  const hasFilter = !!search.trim() || statusFilter !== 'all' || profileFilter !== 'all';

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter((c) =>
      c.serial.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q),
    );
  }, [items, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openRevokeDialog = (cert: CertificateSummary) => {
    setRevokeReason('unspecified');
    setRevokeTarget(cert);
  };

  const onRevoke = async () => {
    if (!revokeTarget) return;
    const held = isReversible(revokeReason);
    setRevoking(true);
    try {
      await api.revokeCertificate(revokeTarget.serial, revokeReason);
      toast.success(
        `${held ? 'Suspenso' : 'Revogado'} ${truncateMiddle(revokeTarget.serial, 16)}`,
      );
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['certificates'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Falha na revogação');
    } finally {
      setRevoking(false);
    }
  };

  const onUnhold = async () => {
    if (!unholdTarget) return;
    setUnholding(true);
    try {
      await api.unholdCertificate(unholdTarget.serial);
      toast.success(`Suspensão removida de ${truncateMiddle(unholdTarget.serial, 16)}`);
      setUnholdTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['certificates'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Falha ao remover a suspensão');
    } finally {
      setUnholding(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Certificados"
        description={
          items.length > 0
            ? `Certificados emitidos por esta CA. ${filtered.length.toLocaleString('pt-BR')} correspondente${filtered.length === 1 ? '' : 's'}.`
            : 'Todos os certificados emitidos por esta CA.'
        }
        actions={(
          <Button
            variant="outline"
            size="sm"
            onClick={() => listQuery.refetch()}
            disabled={loading || listQuery.isFetching}
          >
            <RefreshCw
              className={loading || listQuery.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
              aria-hidden="true"
            />
            Atualizar
          </Button>
        )}
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Status" htmlFor="filter-status">
              <Select
                id="filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | CertStatus)}
              >
                <option value="all">Todos</option>
                <option value="valid">Válido</option>
                <option value="revoked">Revogado</option>
                <option value="hold">Suspenso</option>
              </Select>
            </FormField>
            <FormField label="Perfil" htmlFor="filter-profile">
              <Select
                id="filter-profile"
                value={profileFilter}
                onChange={(e) => setProfileFilter(e.target.value as 'all' | Profile)}
              >
                <option value="all">Todos</option>
                <option value="auth">Auth</option>
                <option value="sign">Sign</option>
              </Select>
            </FormField>
            <FormField label="Buscar serial / subject" htmlFor="filter-search">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                  aria-hidden="true"
                />
                <Input
                  id="filter-search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="ex.: 0x1A2B…"
                  className="pl-9"
                />
              </div>
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="px-0 pb-3 pt-0 sm:px-0">
          {loading ? (
            <div className="space-y-2 px-5 py-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : pageItems.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={hasFilter ? 'Nenhum certificado corresponde aos filtros' : 'Nenhum certificado ainda'}
              description={
                hasFilter
                  ? 'Tente ampliar ou limpar os filtros.'
                  : 'Assine o primeiro certificado para começar.'
              }
              action={
                !hasFilter ? (
                  <Link to="/sign">
                    <Button type="button">Assinar certificado</Button>
                  </Link>
                ) : undefined
              }
              compact
            />
          ) : (
            <>
              {/* Mobile card layout */}
              <div className="space-y-3 px-5 py-4 md:hidden">
                {pageItems.map((c) => (
                  <div
                    key={c.serial}
                    className="rounded-xl border border-subtle bg-white p-4 shadow-xs dark:bg-gray-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        className="min-w-0 text-left"
                        onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                      >
                        <p className="font-mono text-xs text-primary">
                          {truncateMiddle(c.serial, 18)}
                        </p>
                        <p className="mt-1 truncate text-sm text-secondary" title={c.subject}>
                          {c.subject}
                        </p>
                      </button>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Ver certificado"
                          onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {c.status === 'valid' && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Revogar certificado"
                            onClick={() => setRevokeTarget(c)}
                            className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ProfileBadge profile={c.profile} />
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-muted">
                      <span>Emitido: {formatDate(c.issued_at)}</span>
                      <span>Validade: {formatDate(c.not_after)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block">
                <Table>
                  <THead>
                    <TR>
                      <TH>Serial</TH>
                      <TH>Subject</TH>
                      <TH>Perfil</TH>
                      <TH>Status</TH>
                      <TH className="whitespace-nowrap">Emitido</TH>
                      <TH className="whitespace-nowrap">Validade</TH>
                      <TH className="text-right">Ações</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {pageItems.map((c) => (
                      <TR key={c.serial}>
                        <TD className="font-mono text-xs">{truncateMiddle(c.serial, 18)}</TD>
                        <TD className="max-w-xs truncate" title={c.subject}>{c.subject}</TD>
                        <TD><ProfileBadge profile={c.profile} /></TD>
                        <TD><StatusBadge status={c.status} /></TD>
                        <TD className="whitespace-nowrap">{formatDate(c.issued_at)}</TD>
                        <TD className="whitespace-nowrap">{formatDate(c.not_after)}</TD>
                        <TD className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Ver certificado"
                              onClick={() => navigate(`/certificates/${encodeURIComponent(c.serial)}`)}
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            {c.status === 'hold' && (
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Remover suspensão"
                                onClick={() => setUnholdTarget(c)}
                                className="text-green-600 hover:bg-green-50 hover:text-green-700 dark:hover:bg-green-500/10"
                              >
                                <Undo2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                            {c.status !== 'revoked' && (
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Revogar certificado"
                                onClick={() => openRevokeDialog(c)}
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-subtle px-5 py-3 text-sm">
            <span className="text-muted">
              Página {safePage} de {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
              >
                Anterior
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
              >
                Próxima
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog
        open={revokeTarget !== null}
        onClose={() => { if (!revoking) setRevokeTarget(null); }}
        title={isReversible(revokeReason) ? 'Suspender certificado?' : 'Revogar certificado?'}
        description={
          isReversible(revokeReason)
            ? 'A suspensão entra na CRL e no OCSP imediatamente, e pode ser removida depois.'
            : 'Esta ação não pode ser desfeita. O certificado entra na CRL imediatamente.'
        }
        footer={(
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)} disabled={revoking}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={onRevoke} loading={revoking}>
              {isReversible(revokeReason) ? 'Suspender' : 'Revogar'}
            </Button>
          </>
        )}
      >
        {revokeTarget && (
          <div className="space-y-3 text-sm">
            <div>
              <span className="text-muted">Serial:</span>{' '}
              <span className="font-mono text-primary">{revokeTarget.serial}</span>
            </div>
            <div>
              <span className="text-muted">Subject:</span>{' '}
              <span className="text-secondary">{revokeTarget.subject}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted">Perfil:</span>
              <ProfileBadge profile={revokeTarget.profile} />
            </div>
            <FormField label="Motivo (RFC 5280)" htmlFor="revoke-reason">
              <Select
                id="revoke-reason"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value as RevocationReason)}
                disabled={revoking}
              >
                {REVOCATION_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </Select>
            </FormField>
          </div>
        )}
      </Dialog>

      <Dialog
        open={unholdTarget !== null}
        onClose={() => { if (!unholding) setUnholdTarget(null); }}
        title="Remover suspensão?"
        description="O certificado volta a ser válido e sai da CRL na regeneração imediata."
        footer={(
          <>
            <Button variant="outline" onClick={() => setUnholdTarget(null)} disabled={unholding}>
              Cancelar
            </Button>
            <Button onClick={onUnhold} loading={unholding}>
              Remover suspensão
            </Button>
          </>
        )}
      >
        {unholdTarget && (
          <div className="space-y-2 text-sm">
            <div>
              <span className="text-muted">Serial:</span>{' '}
              <span className="font-mono text-primary">{unholdTarget.serial}</span>
            </div>
            <div>
              <span className="text-muted">Subject:</span>{' '}
              <span className="text-secondary">{unholdTarget.subject}</span>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
