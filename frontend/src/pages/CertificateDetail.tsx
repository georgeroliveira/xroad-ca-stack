import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ChevronDown, Copy, Download, ShieldOff,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Dialog, ProfileBadge, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { auditEventTone, formatAuditDetail } from '@/lib/audit';
import {
  copyToClipboard, downloadBlob, formatDate, pemToDer,
} from '@/lib/utils';
import type { AuditLogEntry, CertificateDetail as CertDetail } from '@/types';

export default function CertificateDetail() {
  const { serial } = useParams<{ serial: string }>();
  const navigate = useNavigate();
  const [cert, setCert] = useState<CertDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRevoke, setShowRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [showPem, setShowPem] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[] | null>(null);
  const [auditLoading, setAuditLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!serial) return;
    setLoading(true);
    try {
      const c = await api.getCertificate(serial);
      setCert(c);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load certificate');
    } finally {
      setLoading(false);
    }
  }, [serial]);

  useEffect(() => { refresh(); }, [refresh]);

  const loadAudit = useCallback(async () => {
    if (!serial) return;
    setAuditLoading(true);
    try {
      const res = await api.listAuditLog({ serial, limit: 50 });
      setAuditEntries(res.entries);
    } catch {
      setAuditEntries([]);
    } finally {
      setAuditLoading(false);
    }
  }, [serial]);

  useEffect(() => { loadAudit(); }, [loadAudit, cert?.status]);

  const onRevoke = async () => {
    if (!cert) return;
    setRevoking(true);
    try {
      await api.revokeCertificate(cert.serial);
      toast.success('Certificate revoked');
      setShowRevoke(false);
      await refresh();
      await loadAudit();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Revocation failed');
    } finally {
      setRevoking(false);
    }
  };

  const onCopySerial = async () => {
    if (cert && await copyToClipboard(cert.serial)) toast.success('Serial copied');
  };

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
      toast.error('Could not convert PEM to DER');
    }
  };

  if (loading) return <DetailSkeleton onBack={() => navigate(-1)} />;

  if (!cert) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <Card>
          <CardContent className="py-12 text-center text-sm text-gray-500">
            Certificate not found.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
        <ArrowLeft className="h-4 w-4" />
        Back
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span>Serial</span>
                <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs text-gray-800">
                  {cert.serial}
                </code>
                <button
                  onClick={onCopySerial}
                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Copy serial"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <CardTitle className="mt-2 break-all">{cert.subject}</CardTitle>
              <div className="mt-2 flex items-center gap-2">
                <StatusBadge status={cert.status} />
                <ProfileBadge profile={cert.profile} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {cert.certificate && (
                <>
                  <Button variant="outline" onClick={onDownloadPem}>
                    <Download className="h-4 w-4" />
                    PEM
                  </Button>
                  <Button variant="outline" onClick={onDownloadDer}>
                    <Download className="h-4 w-4" />
                    DER
                  </Button>
                </>
              )}
              {cert.status === 'valid' && (
                <Button variant="destructive" onClick={() => setShowRevoke(true)}>
                  <ShieldOff className="h-4 w-4" />
                  Revoke
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Profile">
              <Badge tone={cert.profile === 'auth' ? 'blue' : 'gray'}>{cert.profile}</Badge>
            </Field>
            <Field label="Status"><StatusBadge status={cert.status} /></Field>
            <Field label="Issued at">{formatDate(cert.issued_at)}</Field>
            <Field label="Revoked at">{cert.revoked_at ? formatDate(cert.revoked_at) : '—'}</Field>
            <Field label="Not before">{formatDate(cert.not_before)}</Field>
            <Field label="Not after">{formatDate(cert.not_after)}</Field>
            <Field label="Subject" full>
              <span className="break-all">{cert.subject}</span>
            </Field>
          </dl>
        </CardContent>
      </Card>

      {cert.certificate && (
        <Card>
          <CardHeader>
            <button
              onClick={() => setShowPem((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left"
              aria-expanded={showPem}
            >
              <div>
                <CardTitle>Certificate PEM</CardTitle>
                <CardDescription>The raw PEM-encoded certificate.</CardDescription>
              </div>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${showPem ? 'rotate-180' : ''}`}
              />
            </button>
          </CardHeader>
          {showPem && (
            <CardContent>
              <pre className="max-h-80 overflow-auto rounded-md bg-gray-50 p-3 font-mono text-xs text-gray-800 scrollbar-thin">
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
        <CardContent className="px-0 sm:px-0">
          {auditLoading ? (
            <div className="space-y-2 px-6">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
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
                    <TD className="whitespace-nowrap text-xs text-gray-500">
                      {formatDate(row.timestamp)}
                    </TD>
                    <TD>
                      <Badge tone={auditEventTone(row.event_type)}>{row.event_type}</Badge>
                    </TD>
                    <TD className="font-mono text-xs">{row.actor ?? '—'}</TD>
                    <TD className="text-xs text-gray-600">{formatAuditDetail(row)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <div className="px-6 py-6 text-center text-sm text-gray-500">
              Nenhum evento de auditoria para este certificado.
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={showRevoke}
        onClose={() => !revoking && setShowRevoke(false)}
        title="Revoke this certificate?"
        description="The certificate will be added to the next CRL. This action cannot be undone."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowRevoke(false)} disabled={revoking}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onRevoke} loading={revoking}>
              Revoke
            </Button>
          </>
        }
      >
        <div className="space-y-1.5 text-sm">
          <div><span className="text-gray-500">Serial:</span> <span className="font-mono">{cert.serial}</span></div>
          <div><span className="text-gray-500">Subject:</span> {cert.subject}</div>
        </div>
      </Dialog>
    </div>
  );
}

function Field({ label, full, children }: { label: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900">{children}</dd>
    </div>
  );
}

function DetailSkeleton({ onBack }: { onBack(): void }) {
  return (
    <div className="space-y-6">
      <Button variant="outline" size="sm" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" />
        Back
      </Button>
      <Card>
        <CardContent className="space-y-3 pt-6">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
        </CardContent>
      </Card>
    </div>
  );
}
