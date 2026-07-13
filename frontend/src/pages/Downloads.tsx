import { useEffect, useState } from 'react';
import { Download, FileText, Layers } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton,
} from '@/components/ui';
import PageHeader from '@/components/PageHeader';
import IconContainer from '@/components/IconContainer';
import { downloadBlob, formatBytes, formatDate } from '@/lib/utils';

interface Artifact {
  key: string;
  title: string;
  description: string;
  filename: string;
  url: string;
  primary?: boolean;
}

const ARTIFACTS: Artifact[] = [
  {
    key: 'ca',
    title: 'Certificado da CA',
    description: 'Certificado raiz desta CA interna X-Road. Distribua aos clientes que devem confiar nos certificados emitidos.',
    filename: 'ca.cert.pem',
    url: '/certs/ca.cert.pem',
    primary: true,
  },
  {
    key: 'ocsp',
    title: 'Certificado OCSP',
    description: 'Certificado que o responder OCSP usa para assinar as respostas de status.',
    filename: 'ocsp.cert.pem',
    url: '/certs/ocsp.cert.pem',
  },
  {
    key: 'tsa',
    title: 'Certificado TSA',
    description: 'Certificado da Autoridade de Carimbo do Tempo (RFC 3161).',
    filename: 'tsa.cert.pem',
    url: '/certs/tsa.cert.pem',
  },
  {
    key: 'crl',
    title: 'Lista de revogação (CRL)',
    description: 'CRL mais recente. Atualizada a cada hora pelo crl-updater e a cada revogação.',
    filename: 'ca.crl.pem',
    url: '/crl/ca.crl.pem',
  },
];

interface Meta {
  size: number | null;
  lastModified: string | null;
}

export default function Downloads() {
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [bundleBuilding, setBundleBuilding] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<string, Meta> = {};
      await Promise.all(ARTIFACTS.map(async (a) => {
        try {
          const r = await fetch(a.url, { method: 'HEAD' });
          out[a.key] = {
            size: r.headers.get('content-length') ? Number(r.headers.get('content-length')) : null,
            lastModified: r.headers.get('last-modified'),
          };
        } catch {
          out[a.key] = { size: null, lastModified: null };
        }
      }));
      if (alive) {
        setMeta(out);
        setLoadingMeta(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const downloadOne = async (a: Artifact) => {
    try {
      const r = await fetch(a.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const text = await r.text();
      downloadBlob(text, a.filename, 'application/x-pem-file');
    } catch (err) {
      toast.error(`Não foi possível baixar ${a.filename}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const downloadBundle = async () => {
    setBundleBuilding(true);
    try {
      const order = ['ca', 'ocsp', 'tsa'];
      const parts: string[] = [];
      for (const k of order) {
        const a = ARTIFACTS.find((x) => x.key === k);
        if (!a) continue;
        const r = await fetch(a.url);
        if (!r.ok) throw new Error(`${a.filename}: HTTP ${r.status}`);
        const t = (await r.text()).trim();
        parts.push(`# ${a.title}\n${t}`);
      }
      downloadBlob(`${parts.join('\n\n')}\n`, 'ca-bundle.pem', 'application/x-pem-file');
      toast.success('Bundle baixado');
    } catch (err) {
      toast.error(`Não foi possível montar o bundle: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBundleBuilding(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Downloads"
        description="Artefatos públicos publicados por esta CA."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {ARTIFACTS.map((a) => {
          const m = meta[a.key];
          return (
            <Card key={a.key} className={a.primary ? 'ring-1 ring-sky-400/40' : undefined}>
              <CardHeader>
                <div className="flex items-start gap-3">
                  <IconContainer icon={FileText} tone={a.primary ? 'water' : 'neutral'} />
                  <div className="min-w-0">
                    <CardTitle>{a.title}</CardTitle>
                    <CardDescription>{a.description}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-muted">Arquivo</div>
                    <div className="font-mono text-primary">{a.filename}</div>
                  </div>
                  <div>
                    <div className="text-muted">Tamanho</div>
                    <div className="text-secondary">
                      {loadingMeta ? <Skeleton className="h-3.5 w-12" />
                        : m?.size != null ? formatBytes(m.size) : '—'}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-muted">Última alteração</div>
                    <div className="text-secondary">
                      {loadingMeta ? <Skeleton className="h-3.5 w-32" />
                        : m?.lastModified ? formatDate(m.lastModified) : '—'}
                    </div>
                  </div>
                </div>
                <Button
                  onClick={() => downloadOne(a)}
                  className="w-full"
                  variant={a.primary ? 'primary' : 'secondary'}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {a.primary ? 'Baixar certificado da CA' : 'Baixar'}
                </Button>
              </CardContent>
            </Card>
          );
        })}

        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <IconContainer icon={Layers} tone="info" />
              <div className="min-w-0">
                <CardTitle>Bundle da CA</CardTitle>
                <CardDescription>
                  PEM concatenado com certificados CA, OCSP e TSA. Montado no cliente.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="text-muted">Arquivo</div>
                <div className="font-mono text-primary">ca-bundle.pem</div>
              </div>
              <div>
                <div className="text-muted">Geração</div>
                <div className="text-secondary">no download</div>
              </div>
            </div>
            <Button onClick={downloadBundle} className="w-full" variant="secondary" loading={bundleBuilding}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Gerar e baixar
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
