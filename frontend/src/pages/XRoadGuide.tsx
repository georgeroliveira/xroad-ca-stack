import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, Download, FileSignature, Server, ShieldCheck,
} from 'lucide-react';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui';
import CopyField from '@/components/CopyField';
import { useSetup } from '@/contexts/SetupContext';
import { getServiceUrls } from '@/lib/service-urls';

const STEPS = [
  {
    n: 1,
    title: 'Importar certificado da CA no Central Server',
    body: 'Baixe o certificado raiz e registre-o como CA de confiança no X-Road Central Server.',
    link: { to: '/downloads', label: 'Ir para Downloads' },
  },
  {
    n: 2,
    title: 'Configurar OCSP e TSA no Central Server',
    body: 'Use as URLs abaixo nos campos de OCSP e TSA da configuração da CA.',
  },
  {
    n: 3,
    title: 'Gerar CSR no Security Server (perfil auth)',
    body: 'No Security Server, gere o CSR do certificado de autenticação (mTLS).',
  },
  {
    n: 4,
    title: 'Assinar CSR auth nesta console',
    body: 'Envie o CSR com perfil Auth. Baixe o PEM assinado e importe no Security Server.',
    link: { to: '/sign', label: 'Assinar certificado' },
  },
  {
    n: 5,
    title: 'Repetir para o certificado sign',
    body: 'Gere o CSR de assinatura no Security Server e assine aqui com perfil Sign.',
    link: { to: '/sign', label: 'Assinar certificado' },
  },
  {
    n: 6,
    title: 'Validar e operar',
    body: 'Confira os certificados emitidos, status e revogação na lista de certificados.',
    link: { to: '/certificates', label: 'Ver certificados' },
  },
] as const satisfies ReadonlyArray<{
  n: number;
  title: string;
  body: string;
  link?: { to: string; label: string };
}>;

export default function XRoadGuide() {
  const { identity } = useSetup();
  const urls = useMemo(() => getServiceUrls(), []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Integração X-Road</h1>
        <p className="mt-1 text-sm text-gray-500">
          URLs e passos para configurar esta CA de desenvolvimento no Central Server e Security Server.
        </p>
        {identity?.organization && (
          <p className="mt-2 text-sm text-brand-700">
            CA: <span className="font-medium">{identity.organization}</span>
            {identity.ca_common_name && (
              <span className="text-gray-500"> — {identity.ca_common_name}</span>
            )}
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-brand-200 bg-brand-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-5 w-5 text-brand-600" />
              URLs para o Central Server
            </CardTitle>
            <CardDescription>
              Copie e cole no painel do X-Road. Host detectado: <code className="font-mono">{urls.host}</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CopyField
              label="OCSP responder"
              value={urls.ocsp}
              hint="Campo OCSP URL na configuração da CA"
            />
            <CopyField
              label="TSA (carimbo do tempo)"
              value={urls.tsa}
              hint="URL do serviço de timestamp RFC 3161"
            />
            <CopyField
              label="Certificado da CA (download direto)"
              value={urls.caCert}
            />
            <CopyField
              label="CRL"
              value={urls.crl}
              hint="Atualizada automaticamente; também em Downloads"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              Console e API
            </CardTitle>
            <CardDescription>Acesso administrativo e automação</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CopyField label="Interface web (esta console)" value={urls.ui} />
            <CopyField label="API REST" value={urls.api} />
            <CopyField label="Swagger / documentação" value={`${urls.api}/docs`} />
            <CopyField label="ACME (opcional)" value={urls.acme} hint="Enrollment automático simplificado" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Passo a passo</CardTitle>
          <CardDescription>Fluxo típico para ambiente de desenvolvimento / homologação</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {STEPS.map((step) => (
              <li key={step.n} className="flex gap-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
                  {step.n}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900">{step.title}</p>
                  <p className="mt-0.5 text-sm text-gray-600">{step.body}</p>
                  {'link' in step && step.link ? (
                    <Link
                      to={step.link.to}
                      className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
                    >
                      {step.link.label}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Link to="/downloads">
          <Button type="button">
            <Download className="h-4 w-4" />
            Baixar certificados
          </Button>
        </Link>
        <Link to="/sign">
          <Button type="button" variant="outline">
            <FileSignature className="h-4 w-4" />
            Assinar CSR
          </Button>
        </Link>
      </div>

      <div className="flex items-start gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
        <div>
          <p className="font-medium">Ambiente de desenvolvimento</p>
          <p className="mt-0.5 text-blue-800/90">
            Esta é uma Test CA. Os Security Servers devem alcançar as portas{' '}
            <strong>8888</strong> (OCSP/API) e <strong>8899</strong> (TSA) no host{' '}
            <code className="font-mono">{urls.host}</code>. Libere no firewall da VM se necessário.
          </p>
        </div>
      </div>
    </div>
  );
}
