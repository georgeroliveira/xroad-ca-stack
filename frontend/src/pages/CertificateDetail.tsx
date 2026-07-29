import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown, Copy, Download, FileQuestion, ShieldOff, Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Dialog, ProfileBadge, Select, Skeleton, StatusBadge, Badge,
  Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import EmptyState from '@/components/EmptyState';
import FormField from '@/components/FormField';
import { api, ApiError, auditApiErrorMessage } from '@/lib/api';
import { auditEventTone, formatAuditDetail } from '@/lib/audit';
import {
  isReversible, revocationReasonLabel, REVOCATION_REASONS,
} from '@/lib/revocation';
import {
  copyToClipboard, downloadBlob, formatDate, pemToDer,
} from '@/lib/utils';
import type { RevocationReason } from '@/types';

export default function CertificateDetail() {
  const { serial } = useParams<{ serial: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showRevoke, setShowRevoke] = useState(false);
  const [revokeReason, setRevokeReason] = useState<RevocationReason>('unspecified');
  const [revoking, setRevoking] = useState(false);
  const [showUnhold, setShowUnhold] = useState(false);
  const [unholding, setUnholding] = useState(false);
  const [showPem, setShowPem] = useState(false);

  const certQuery = useQuery({
    queryKey: ['certificate', serial],
    queryFn: () => api.getCertificate(serial!),
    enabled: !!serial,
  });

  const auditQuery = useQuery({
    queryKey: ['audit-log', serial],
    queryFn: () => api.listAuditLog({ serial: serial!, limit: 50 }),
    enabled: !!serial,
  });

  useEffect(() => {
    if (certQuery.error) {
      toast.error(
        certQuery.error instanceof ApiError
          ? certQuery.error.message
          : 'Falha ao carregar certificado',
      );
    }
  }, [certQuery.error]);

  const cert = certQuery.data ?? null;
  const loading = certQuery.isLoading;
  const auditEntries = auditQuery.data?.entries ?? null;
  const auditLoading = auditQuery.isLoading;
  const auditError = auditQuery.isError ? auditApiErrorMessage(auditQuery.error) : null;

  const refreshAfterStatusChange = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['certificate', serial] });
    await queryClient.invalidateQueries({ queryKey: ['audit-log', serial] });
    await queryClient.invalidateQueries({ queryKey: ['certificates'] });
  }, [queryClient, serial]);

  const onRevoke = async () => {
    if (!cert) return;
    const held = isReversible(revokeReason);
    setRevoking(true);
    try {
      await api.revokeCertificate(cert.serial, revokeReason);
      toast.success(held ? 'Certificado suspenso' : 'Certificado revogado');
      setShowRevoke(false);
      await refreshAfterStatusChange();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Falha na revogação');
    } finally {
      setRevoking(false);
    }
  };

  const onUnhold = async () => {
    if (!cert) return;
    setUnholding(true);
    try {
      await api.unholdCertificate(cert.serial);
      toast.success('Suspensão removida');
      setShowUnhold(false);
      await refreshAfterStatusChange();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Falha ao remover a suspensão');
    } finally {
      setUnholding(false);
    }
  };

  const onCopySerial = useCallback(async () => {
    if (cert && await copyToClipboard(cert.serial)) toast.success('Serial copiado');
  }, [cert]);

  const onDownloadPem = () => {
    if (!cert?.certificate) return;
    downloadBlob(cert.certificate, `cert-${cert.serial}.pem`, 'application/x-pem-file');
  };

  const onDownloadDer = () => {
    if (!cert?.certificate) return;
    try {
      const der = pemToDer(cert.certificate);
      downloadBlob(der, `cert-${cert.serial}.der`, 'application/pkix-cert');
    } catch {
      toast.error('Não foi possível converter PEM para DER');
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Detalhe do certificado"
          breadcrumb={(
            <Link to="/certificates" className="hover:text-primary">Certificados</Link>
          )}
        />
        <Card>
          <CardContent className="space-y-3 pt-5">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-1/4" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!cert) {
    return (
      <div>
        <PageHeader
          title="Certificado não encontrado"
          breadcrumb={(
            <Link to="/certificates" className="hover:text-primary">Certificados</Link>
          )}
          actions={(
            <Button variant="outline" size="sm" onClick={() => navigate('/certificates')}>
              Voltar à lista
            </Button>
          )}
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={FileQuestion}
              title="Certificado não encontrado"
              description="O serial informado não existe ou não pôde ser carregado."
              compact
              action={(
                <Button type="button" variant="outline" onClick={() => navigate('/certificates')}>
                  Ver certificados
                </Button>
              )}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={cert.subject}
        description={`Serial ${cert.serial}`}
        breadcrumb={(
          <span className="flex flex-wrap items-center gap-1.5">
            <Link to="/certificates" className="hover:text-primary">Certificados</Link>
            <span className="text-subtle">/</span>
            <span className="font-mono text-xs">{cert.serial}</span>
          </span>
        )}
        actions={(
          <div className="flex flex-wrap gap-2">
            {cert.certificate && (
              <>
                <Button variant="outline" onClick={onDownloadPem}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  PEM
                </Button>
                <Button variant="outline" onClick={onDownloadDer}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  DER
                </Button>
              </>
            )}
            {cert.status === 'hold' && (
              <Button variant="outline" onClick={() => setShowUnhold(true)}>
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                Remover suspensão
              </Button>
            )}
            {cert.status !== 'revoked' && (
              <Button
                variant="destructive"
                onClick={() => { setRevokeReason('unspecified'); setShowRevoke(true); }}
              >
                <ShieldOff className="h-4 w-4" aria-hidden="true" />
                Revogar
              </Button>
            )}
          </div>
        )}
      />

      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>Serial</span>
                <code className="rounded-lg bg-gray-100 px-1.5 py-0.5 font-mono text-xs text-primary dark:bg-gray-900/40">
                  {cert.serial}
                </code>
                <button
                  type="button"
                  onClick={onCopySerial}
                  className="rounded p-1 text-subtle hover:bg-gray-100 hover:text-secondary dark:hover:bg-gray-700"
                  aria-label="Copiar serial"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <StatusBadge status={cert.status} />
                <ProfileBadge profile={cert.profile} />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Perfil">
              <ProfileBadge profile={cert.profile} />
            </Field>
            <Field label="Status"><StatusBadge status={cert.status} /></Field>
            <Field label="Emitido em">{formatDate(cert.issued_at)}</Field>
            <Field label={cert.status === 'hold' ? 'Suspenso em' : 'Revogado em'}>
              {cert.revoked_at ? formatDate(cert.revoked_at) : '—'}
            </Field>
            <Field label="Motivo">{revocationReasonLabel(cert.reason)}</Field>
            <Field label="Válido de">{formatDate(cert.not_before)}</Field>
            <Field label="Válido até">{formatDate(cert.not_after)}</Field>
            <Field label="Subject" full>
              <span className="break-all">{cert.subject}</span>
            </Field>
          </dl>
        </CardContent>
      </Card>

      {cert.certificate && (
        <Card className="mb-6">
          <CardHeader>
            <button
              type="button"
              onClick={() => setShowPem((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left"
              aria-expanded={showPem}
            >
              <div>
                <CardTitle>Certificado PEM</CardTitle>
                <CardDescription>Certificado bruto codificado em PEM.</CardDescription>
              </div>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-muted transition-transform ${showPem ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </CardHeader>
          {showPem && (
            <CardContent>
              <pre className="max-h-80 overflow-auto rounded-lg bg-gray-900 p-3 font-mono text-xs text-gray-100 scrollbar-thin dark:bg-black/50">
                {cert.certificate}
              </pre>
            </CardContent>
          )}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Histórico de auditoria</CardTitle>
          <CardDescription>Eventos registrados para este serial.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-3 pt-0 sm:px-0">
          {auditLoading ? (
            <div className="space-y-2 px-5 py-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : auditError ? (
            <EmptyState
              title="Não foi possível carregar a auditoria"
              description={auditError}
              compact
            />
          ) : auditEntries && auditEntries.length > 0 ? (
            <Table>
              <THead>
                <TR>
                  <TH>Data</TH>
                  <TH>Evento</TH>
                  <TH>Origem</TH>
                  <TH>Detalhe</TH>
                </TR>
              </THead>
              <TBody>
                {auditEntries.map((row) => (
                  <TR key={row.id}>
                    <TD className="whitespace-nowrap text-xs text-muted">
                      {formatDate(row.timestamp)}
                    </TD>
                    <TD>
                      <Badge tone={auditEventTone(row.event_type)}>{row.event_type}</Badge>
                    </TD>
                    <TD className="font-mono text-xs">{row.actor ?? '—'}</TD>
                    <TD className="text-xs text-secondary">{formatAuditDetail(row)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState
              title="Nenhum evento de auditoria"
              description="Não há eventos registrados para este certificado."
              compact
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={showRevoke}
        onClose={() => { if (!revoking) setShowRevoke(false); }}
        title={
          isReversible(revokeReason)
            ? 'Suspender este certificado?'
            : 'Revogar este certificado?'
        }
        description={
          isReversible(revokeReason)
            ? 'A suspensão entra na CRL e no OCSP imediatamente, e pode ser removida depois.'
            : 'O certificado entra na CRL imediatamente. Esta ação não pode ser desfeita.'
        }
        footer={(
          <>
            <Button variant="outline" onClick={() => setShowRevoke(false)} disabled={revoking}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={onRevoke} loading={revoking}>
              {isReversible(revokeReason) ? 'Suspender' : 'Revogar'}
            </Button>
          </>
        )}
      >
        <div className="space-y-3 text-sm">
          <div>
            <span className="text-muted">Serial:</span>{' '}
            <span className="font-mono text-primary">{cert.serial}</span>
          </div>
          <div>
            <span className="text-muted">Subject:</span>{' '}
            <span className="text-secondary">{cert.subject}</span>
          </div>
          <FormField label="Motivo (RFC 5280)" htmlFor="detail-revoke-reason">
            <Select
              id="detail-revoke-reason"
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
      </Dialog>

      <Dialog
        open={showUnhold}
        onClose={() => { if (!unholding) setShowUnhold(false); }}
        title="Remover a suspensão?"
        description="O certificado volta a ser válido e sai da CRL na regeneração imediata."
        footer={(
          <>
            <Button variant="outline" onClick={() => setShowUnhold(false)} disabled={unholding}>
              Cancelar
            </Button>
            <Button onClick={onUnhold} loading={unholding}>
              Remover suspensão
            </Button>
          </>
        )}
      >
        <div className="space-y-1.5 text-sm">
          <div>
            <span className="text-muted">Serial:</span>{' '}
            <span className="font-mono text-primary">{cert.serial}</span>
          </div>
          <div>
            <span className="text-muted">Motivo atual:</span>{' '}
            <span className="text-secondary">{revocationReasonLabel(cert.reason)}</span>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function Field({ label, full, children }: { label: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <dt className="section-label">{label}</dt>
      <dd className="mt-1 text-sm text-primary">{children}</dd>
    </div>
  );
}
