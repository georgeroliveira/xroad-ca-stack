import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input,
} from '@/components/ui';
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
    <div className="relative flex min-h-full items-center justify-center px-4 py-12">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle withLabel />
      </div>
      <div className="relative w-full max-w-lg">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-brand-950 dark:text-brand-50">
            X-Road CA
          </h1>
          <p className="mt-1 text-sm text-brand-500 dark:text-brand-400">
            Primeira configuração
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-center text-lg">Configurar nova CA</CardTitle>
            <CardDescription className="text-center">
              Informe a identidade do cliente antes de emitir certificados.
              Esta etapa só pode ser feita uma vez.
            </CardDescription>
          </CardHeader>

          <form onSubmit={onSubmit} noValidate>
            <CardContent className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Organização do cliente
                </span>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <Input
                    autoFocus
                    placeholder="Ex.: Secretaria Municipal de TI"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className="pl-9"
                    disabled={submitting}
                    required
                  />
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Vai para o campo <code className="font-mono">O=</code> do certificado raiz.
                </p>
              </label>

              <button
                type="button"
                className="flex w-full items-center justify-between rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                onClick={() => setAdvanced((v) => !v)}
              >
                <span>Opções avançadas (OCSP / TSA)</span>
                {advanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {advanced && (
                <div className="space-y-3 rounded-md border border-gray-100 bg-gray-50 p-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600">Nome da CA raiz</span>
                    <Input
                      value={caName}
                      onChange={(e) => setCaName(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600">Nome OCSP</span>
                    <Input
                      value={ocspName}
                      onChange={(e) => setOcspName(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600">Nome TSA</span>
                    <Input
                      value={tsaName}
                      onChange={(e) => setTsaName(e.target.value)}
                      disabled={submitting}
                    />
                  </label>
                </div>
              )}

              {!advanced && organization.trim() && (
                <div className="rounded-md border border-brand-100 bg-brand-50/60 px-3 py-2 text-xs text-brand-900">
                  <p className="font-medium">Será criado:</p>
                  <ul className="mt-1 space-y-0.5 font-mono">
                    <li>CA: {suggested.ca}</li>
                    <li>OCSP: {suggested.ocsp}</li>
                    <li>TSA: {suggested.tsa}</li>
                  </ul>
                </div>
              )}

              {error && (
                <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
            </CardContent>

            <CardFooter className="flex justify-end">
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
