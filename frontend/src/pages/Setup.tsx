import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input,
} from '@/components/ui';
import FormField from '@/components/FormField';
import ThemeToggle from '@/components/ThemeToggle';
import { api, ApiError } from '@/lib/api';
import { useSetup } from '@/contexts/SetupContext';

function defaultNames(organization: string) {
  const org = organization.trim();
  return {
    ca: org ? `${org} CA Root` : '',
    ocsp: org ? `${org} OCSP` : '',
    tsa: org ? `${org} TSA` : '',
  };
}

export default function Setup() {
  const navigate = useNavigate();
  const { refresh } = useSetup();
  const [organization, setOrganization] = useState('');
  const [caName, setCaName] = useState('');
  const [ocspName, setOcspName] = useState('');
  const [tsaName, setTsaName] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggested = useMemo(() => defaultNames(organization), [organization]);

  useEffect(() => {
    if (!advanced) {
      setCaName(suggested.ca);
      setOcspName(suggested.ocsp);
      setTsaName(suggested.tsa);
    }
  }, [advanced, suggested.ca, suggested.ocsp, suggested.tsa]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const org = organization.trim();
    if (!org) return;

    setSubmitting(true);
    setError(null);
    try {
      await api.initializeCa({
        organization: org,
        ca_common_name: caName.trim() || suggested.ca,
        ocsp_common_name: ocspName.trim() || suggested.ocsp,
        tsa_common_name: tsaName.trim() || suggested.tsa,
      });
      await refresh();
      toast.success('CA inicializada com sucesso');
      navigate('/login', { replace: true, state: { from: '/xroad' } });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao inicializar a CA';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-gray-100 px-4 py-12 dark:bg-gray-900">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle withLabel />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-primary">X-Road CA</h1>
          <p className="mt-1 text-sm text-muted">Primeira configuração</p>
        </div>

        <Card>
          <CardHeader className="border-0">
            <CardTitle>Configurar nova CA</CardTitle>
            <CardDescription>
              Informe a identidade do cliente antes de emitir certificados.
              Esta etapa só pode ser feita uma vez.
            </CardDescription>
          </CardHeader>

          <form onSubmit={onSubmit} noValidate>
            <CardContent className="space-y-4 pt-0">
              <FormField
                label="Organização do cliente"
                htmlFor="setup-org"
                required
                hint={
                  <>
                    Vai para o campo <code className="font-mono">O=</code> do certificado raiz.
                  </>
                }
              >
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <Input
                    id="setup-org"
                    autoFocus
                    placeholder="Ex.: Secretaria Municipal de TI"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className="pl-9"
                    disabled={submitting}
                    required
                  />
                </div>
              </FormField>

              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg border border-subtle px-3 py-2 text-sm text-secondary hover:bg-gray-50 dark:hover:bg-gray-700/30"
                onClick={() => setAdvanced((v) => !v)}
              >
                <span>Opções avançadas (OCSP / TSA)</span>
                {advanced
                  ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
              </button>

              {advanced && (
                <div className="space-y-3 rounded-xl border border-subtle bg-gray-50 p-3 dark:bg-gray-900/40">
                  <FormField label="Nome da CA raiz" htmlFor="setup-ca">
                    <Input
                      id="setup-ca"
                      value={caName}
                      onChange={(e) => setCaName(e.target.value)}
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Nome OCSP" htmlFor="setup-ocsp">
                    <Input
                      id="setup-ocsp"
                      value={ocspName}
                      onChange={(e) => setOcspName(e.target.value)}
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Nome TSA" htmlFor="setup-tsa">
                    <Input
                      id="setup-tsa"
                      value={tsaName}
                      onChange={(e) => setTsaName(e.target.value)}
                      disabled={submitting}
                    />
                  </FormField>
                </div>
              )}

              {!advanced && organization.trim() && (
                <div className="rounded-lg bg-sky-500/10 px-3 py-2 text-xs text-sky-900 dark:text-sky-200">
                  <p className="font-medium">Será criado:</p>
                  <ul className="mt-1 space-y-0.5 font-mono text-secondary">
                    <li>CA: {suggested.ca}</li>
                    <li>OCSP: {suggested.ocsp}</li>
                    <li>TSA: {suggested.tsa}</li>
                  </ul>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-700 dark:text-red-400"
                >
                  {error}
                </div>
              )}
            </CardContent>

            <CardFooter className="justify-end border-0 bg-transparent">
              <Button type="submit" loading={submitting} disabled={!organization.trim()}>
                Criar CA
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
