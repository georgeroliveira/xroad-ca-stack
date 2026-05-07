import { type ChangeEvent, type ComponentType, type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2, Copy, Download, FileText, RotateCw, ShieldCheck, FileSignature,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Textarea,
} from '@/components/ui';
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
      setError('Provide a CSR (file or pasted PEM).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const blob = new Blob([csrText], { type: 'application/pkcs10' });
      const res = await api.signCertificate(blob, profile);
      setResult(res);
      toast.success(`Certificate ${res.serial} issued`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Signing failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Sign New Certificate</h1>
        <p className="mt-1 text-sm text-gray-500">
          Submit a CSR and receive a signed certificate using the auth or sign profile.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Input column */}
        <Card>
          <CardHeader>
            <CardTitle>Request</CardTitle>
            <CardDescription>Choose a profile and provide a CSR.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-gray-700">Profile</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <ProfileOption
                  current={profile}
                  value="auth"
                  onChange={setProfile}
                  icon={ShieldCheck}
                  title="Auth"
                  description="TLS authentication. Includes clientAuth + serverAuth EKU when SAN is present."
                />
                <ProfileOption
                  current={profile}
                  value="sign"
                  onChange={setProfile}
                  icon={FileSignature}
                  title="Sign"
                  description="Non-repudiation signing certificate. No EKU, no SAN."
                />
              </div>
            </fieldset>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-gray-700">CSR</span>
              <label className="mb-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50">
                <FileText className="h-4 w-4 text-gray-400" />
                <span>{csrFileName ?? 'Upload .pem / .csr / .der'}</span>
                <input
                  type="file"
                  accept=".pem,.csr,.der,application/pkcs10,application/x-pem-file"
                  className="sr-only"
                  onChange={onFileChosen}
                />
              </label>
              <Textarea
                placeholder="-----BEGIN CERTIFICATE REQUEST-----&#10;...&#10;-----END CERTIFICATE REQUEST-----"
                value={csrText}
                onChange={(e) => { setCsrText(e.target.value); setCsrFileName(null); }}
                className="min-h-[12rem]"
              />
              <p className="mt-1 text-xs text-gray-500">
                You can paste a PEM CSR directly or upload a file. Both work.
              </p>
            </div>

            {error && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={reset} disabled={submitting}>
                Reset
              </Button>
              <Button onClick={onSubmit} loading={submitting} disabled={!csrText.trim()}>
                Sign Certificate
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Result column */}
        <Card>
          <CardHeader>
            <CardTitle>Result</CardTitle>
            <CardDescription>
              {result ? 'Certificate issued successfully.' : 'Sign a CSR to see details here.'}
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
              <div className="flex h-80 flex-col items-center justify-center rounded-md border border-dashed border-gray-200 bg-gray-50 text-center">
                <FileText className="h-8 w-8 text-gray-300" aria-hidden="true" />
                <p className="mt-3 text-sm text-gray-500">
                  Submitting a valid CSR will produce a signed certificate.
                </p>
              </div>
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
        'flex cursor-pointer gap-3 rounded-md border px-3 py-3 transition-colors',
        selected ? 'border-brand-500 bg-brand-50/50' : 'border-gray-200 hover:bg-gray-50',
      )}
    >
      <input
        type="radio"
        name="profile"
        value={value}
        checked={selected}
        onChange={() => onChange(value)}
        className="mt-0.5 h-4 w-4 accent-brand-600"
      />
      <div>
        <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
          <Icon className="h-4 w-4 text-brand-600" />
          {title}
        </div>
        <p className="mt-0.5 text-xs text-gray-500">{description}</p>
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
    if (await copyToClipboard(res.serial)) toast.success('Serial copied');
    else toast.error('Could not copy serial');
  };

  const onDownload = () => {
    downloadBlob(res.certificate, `cert-${res.serial}.pem`, 'application/x-pem-file');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
        <div className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-green-600" />
          <div>
            <p className="font-medium">Certificate issued</p>
            <p className="mt-0.5 text-green-700/90">
              The certificate is also available under the Certificates tab.
            </p>
          </div>
        </div>
      </div>

      <DetailRow label="Serial">
        <div className="flex items-center gap-2">
          <code className="rounded bg-gray-100 px-2 py-0.5 text-xs">{res.serial}</code>
          <Button size="icon" variant="ghost" onClick={onCopySerial} aria-label="Copy serial">
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      </DetailRow>
      <DetailRow label="Profile"><span className="capitalize">{res.profile}</span></DetailRow>
      <DetailRow label="Subject"><span className="break-all">{res.subject}</span></DetailRow>
      <DetailRow label="Not before">{formatDate(res.not_before)}</DetailRow>
      <DetailRow label="Not after">{formatDate(res.not_after)}</DetailRow>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={onDownload}>
          <Download className="h-4 w-4" />
          Download .pem
        </Button>
        <Button variant="outline" onClick={onView}>
          View details
        </Button>
        <Button variant="ghost" onClick={onSignAnother}>
          <RotateCw className="h-4 w-4" />
          Sign another
        </Button>
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 text-sm">
      <span className="text-gray-500">{label}</span>
      <div className="col-span-2 text-gray-900">{children}</div>
    </div>
  );
}
