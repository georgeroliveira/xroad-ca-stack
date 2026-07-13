import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, Download, FileSignature, Server, ShieldCheck,
} from 'lucide-react';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import IconContainer from '@/components/IconContainer';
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
    <div>
      <PageHeader
        title="Integração X-Road"
        description="URLs e passos para configurar esta CA de desenvolvimento no Central Server e Security Server."
      />

      {identity?.organization && (
        <p className="mb-6 text-sm text-sky-700 dark:text-sky-400">
          CA: <span className="font-medium text-primary">{identity.organization}</span>
          {identity.ca_common_name && (
            <span className="text-muted"> — {identity.ca_common_name}</span>
          )}
        </p>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card className="border-sky-200/60 bg-sky-500/5 dark:border-sky-800/40">
          <CardHeader>
            <div className="flex items-start gap-3">
              <IconContainer icon={Server} tone="water" />
              <div>
                <CardTitle>URLs para o Central Server</CardTitle>
                <CardDescription>
                  Copie e cole no painel do X-Road. Host detectado:{' '}
                  <code className="font-mono">{urls.host}</code>
                </CardDescription>
              </div>
            </div>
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
            <div className="flex items-start gap-3">
              <IconContainer icon={ShieldCheck} tone="info" />
              <div>
                <CardTitle>Console e API</CardTitle>
                <CardDescription>Acesso administrativo e automação</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <CopyField label="Interface web (esta console)" value={urls.ui} />
            <CopyField label="API REST" value={urls.api} />
            <CopyField label="Swagger / documentação" value={`${urls.api}/docs`} />
            <CopyField label="ACME (opcional)" value={urls.acme} hint="Enrollment automático simplificado" />
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Passo a passo</CardTitle>
          <CardDescription>Fluxo típico para ambiente de desenvolvimento / homologação</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="relative space-y-0">
            {STEPS.map((step, idx) => {
              const isLast = idx === STEPS.length - 1;
              return (
                <li key={step.n} className="relative flex gap-4 pb-8 last:pb-0">
                  {!isLast && (
                    <span
                      className="absolute left-4 top-10 bottom-0 w-px -translate-x-1/2 bg-sky-300/70 dark:bg-sky-700/50"
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-sm font-semibold text-sky-700 dark:text-sky-400">
                    {step.n}
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="font-medium text-primary">{step.title}</p>
                    <p className="mt-0.5 text-sm text-muted">{step.body}</p>
                    {'link' in step && step.link ? (
                      <Link
                        to={step.link.to}
                        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300"
                      >
                        {step.link.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <div className="mb-6 flex flex-wrap gap-3">
        <Link to="/downloads">
          <Button type="button">
            <Download className="h-4 w-4" aria-hidden="true" />
            Baixar certificados
          </Button>
        </Link>
        <Link to="/sign">
          <Button type="button" variant="outline">
            <FileSignature className="h-4 w-4" aria-hidden="true" />
            Assinar CSR
          </Button>
        </Link>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-900 dark:text-sky-200">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
        <div>
          <p className="font-medium">Ambiente de desenvolvimento</p>
          <p className="mt-0.5 text-sky-800/90 dark:text-sky-300/90">
            Esta é uma Test CA. Os Security Servers devem alcançar as portas{' '}
            <strong>8888</strong> (OCSP/API) e <strong>8899</strong> (TSA) no host{' '}
            <code className="font-mono">{urls.host}</code>. Libere no firewall da VM se necessário.
          </p>
        </div>
      </div>
    </div>
  );
}
