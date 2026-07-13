import { type ChangeEvent, type ComponentType, type ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2, Copy, Download, FileSignature, FileText, RotateCw, ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Textarea,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import EmptyState from '@/components/EmptyState';
import FormField from '@/components/FormField';
import IconContainer from '@/components/IconContainer';
import { api, ApiError } from '@/lib/api';
import { copyToClipboard, downloadBlob, formatDate } from '@/lib/utils';
import type { Profile, SignResponse } from '@/types';
import { cn } from '@/lib/cn';

export default function SignCertificate() {
  const [profile, setProfile] = useState<Profile>('auth');
  const [csrText, setCsrText] = useState('');
  const [csrFileName, setCsrFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SignResponse | null>(null);
  const navigate = useNavigate();

  const onFileChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setCsrFileName(f.name);
    const text = await f.text();
    setCsrText(text);
  };

  const reset = () => {
    setCsrText('');
    setCsrFileName(null);
    setError(null);
    setResult(null);
  };

  const onSubmit = async () => {
    if (!csrText.trim()) {
      setError('Informe um CSR (arquivo ou PEM colado).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const blob = new Blob([csrText], { type: 'application/pkcs10' });
      const res = await api.signCertificate(blob, profile);
      setResult(res);
      toast.success(`Certificado ${res.serial} emitido`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha na assinatura';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Assinar certificado"
        description="Envie um CSR e receba o certificado assinado com o perfil Auth ou Sign."
      />

      {/* Visual flow */}
      <ol className="mb-6 flex flex-wrap items-center gap-2 text-sm" aria-label="Fluxo de assinatura">
        {[
          { n: 1, label: 'Perfil' },
          { n: 2, label: 'CSR' },
          { n: 3, label: 'Assinar' },
          { n: 4, label: 'Resultado' },
        ].map((step, idx) => (
          <li key={step.n} className="flex items-center gap-2">
            {idx > 0 && <span className="text-subtle" aria-hidden="true">→</span>}
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-400">
              {step.n}
            </span>
            <span className="font-medium text-secondary">{step.label}</span>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Solicitação</CardTitle>
            <CardDescription>Escolha o perfil e informe o CSR.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-primary">Perfil</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <ProfileOption
                  current={profile}
                  value="auth"
                  onChange={setProfile}
                  icon={ShieldCheck}
                  title="Auth"
                  description="Autenticação TLS. Inclui clientAuth + serverAuth EKU quando há SAN."
                />
                <ProfileOption
                  current={profile}
                  value="sign"
                  onChange={setProfile}
                  icon={FileSignature}
                  title="Sign"
                  description="Certificado de não-repúdio. Sem EKU e sem SAN."
                />
              </div>
            </fieldset>

            <FormField
              label="CSR"
              htmlFor="csr-textarea"
              hint="Cole um CSR em PEM ou envie um arquivo. Ambos funcionam."
            >
              <label className="mb-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-subtle px-3 py-2 text-sm text-secondary hover:bg-gray-50 dark:hover:bg-gray-700/30">
                <FileText className="h-4 w-4 text-muted" aria-hidden="true" />
                <span>{csrFileName ?? 'Enviar .pem / .csr / .der'}</span>
                <input
                  type="file"
                  accept=".pem,.csr,.der,application/pkcs10,application/x-pem-file"
                  className="sr-only"
                  onChange={onFileChosen}
                />
              </label>
              <Textarea
                id="csr-textarea"
                placeholder={'-----BEGIN CERTIFICATE REQUEST-----\n...\n-----END CERTIFICATE REQUEST-----'}
                value={csrText}
                onChange={(e) => { setCsrText(e.target.value); setCsrFileName(null); }}
                className="min-h-[12rem]"
              />
            </FormField>

            {error && (
              <div
                role="alert"
                className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-700 dark:text-red-400"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={reset} disabled={submitting}>
                Limpar
              </Button>
              <Button onClick={onSubmit} loading={submitting} disabled={!csrText.trim()}>
                Assinar certificado
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resultado</CardTitle>
            <CardDescription>
              {result ? 'Certificado emitido com sucesso.' : 'Assine um CSR para ver os detalhes aqui.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {result ? (
              <ResultPanel
                res={result}
                onSignAnother={reset}
                onView={() => navigate(`/certificates/${encodeURIComponent(result.serial)}`)}
              />
            ) : (
              <EmptyState
                icon={FileText}
                title="Aguardando CSR"
                description="O envio de um CSR válido produzirá um certificado assinado."
                compact
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ProfileOption({
  current, value, onChange, icon: Icon, title, description,
}: {
  current: Profile;
  value: Profile;
  onChange(p: Profile): void;
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  const selected = current === value;
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-xl border px-3 py-3 transition-colors',
        selected
          ? 'border-sky-400 bg-sky-500/10 dark:border-sky-600'
          : 'border-subtle hover:bg-gray-50 dark:hover:bg-gray-700/30',
      )}
    >
      <input
        type="radio"
        name="profile"
        value={value}
        checked={selected}
        onChange={() => onChange(value)}
        className="mt-0.5 h-4 w-4 accent-sky-600"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm font-medium text-primary">
          <IconContainer icon={Icon} tone={value === 'auth' ? 'water' : 'info'} size="sm" />
          {title}
        </div>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
    </label>
  );
}

function ResultPanel({
  res, onSignAnother, onView,
}: {
  res: SignResponse;
  onSignAnother(): void;
  onView(): void;
}) {
  const onCopySerial = async () => {
    if (await copyToClipboard(res.serial)) toast.success('Serial copiado');
    else toast.error('Não foi possível copiar o serial');
  };

  const onDownload = () => {
    downloadBlob(res.certificate, `cert-${res.serial}.pem`, 'application/x-pem-file');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-green-500/15 px-3 py-2 text-sm text-green-800 dark:text-green-300">
        <div className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-400" aria-hidden="true" />
          <div>
            <p className="font-medium">Certificado emitido</p>
            <p className="mt-0.5 text-green-700/90 dark:text-green-400/90">
              O certificado também está disponível na lista de certificados.
            </p>
          </div>
        </div>
      </div>

      <DetailRow label="Serial">
        <div className="flex items-center gap-2">
          <code className="rounded-lg bg-gray-100 px-2 py-0.5 text-xs dark:bg-gray-900/40">{res.serial}</code>
          <Button size="icon" variant="ghost" onClick={onCopySerial} aria-label="Copiar serial">
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </DetailRow>
      <DetailRow label="Perfil">
        <span className="capitalize">{res.profile}</span>
      </DetailRow>
      <DetailRow label="Subject">
        <span className="break-all">{res.subject}</span>
      </DetailRow>
      <DetailRow label="Válido de">{formatDate(res.not_before)}</DetailRow>
      <DetailRow label="Válido até">{formatDate(res.not_after)}</DetailRow>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={onDownload}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Baixar .pem
        </Button>
        <Button variant="outline" onClick={onView}>
          Ver detalhes
        </Button>
        <Button variant="ghost" onClick={onSignAnother}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          Assinar outro
        </Button>
        <Link to="/certificates">
          <Button variant="ghost" type="button">Lista de certificados</Button>
        </Link>
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <div className="col-span-2 text-primary">{children}</div>
    </div>
  );
}
