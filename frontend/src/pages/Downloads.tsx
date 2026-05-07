import { useEffect, useState } from 'react';
import { Download, FileText, Layers } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton,
} from '@/components/ui';
import { downloadBlob, formatBytes, formatDate } from '@/lib/utils';

interface Artifact {
  key: string;
  title: string;
  description: string;
  filename: string;
  url: string;
}

const ARTIFACTS: Artifact[] = [
  {
    key: 'ca',
    title: 'CA Certificate',
    description: 'Root certificate of this Internal X-Road CA. Distribute this to clients that should trust certificates we issue.',
    filename: 'ca.cert.pem',
    url: '/certs/ca.cert.pem',
  },
  {
    key: 'ocsp',
    title: 'OCSP Certificate',
    description: 'Certificate the OCSP responder uses to sign status replies.',
    filename: 'ocsp.cert.pem',
    url: '/certs/ocsp.cert.pem',
  },
  {
    key: 'tsa',
    title: 'TSA Certificate',
    description: 'Time-Stamping Authority certificate (RFC 3161).',
    filename: 'tsa.cert.pem',
    url: '/certs/tsa.cert.pem',
  },
  {
    key: 'crl',
    title: 'Certificate Revocation List',
    description: 'Latest CRL. Refreshed hourly by crl-updater and on every revocation.',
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
      toast.error(`Could not download ${a.filename}: ${err instanceof Error ? err.message : String(err)}`);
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
      downloadBlob(parts.join('\n\n') + '\n', 'ca-bundle.pem', 'application/x-pem-file');
      toast.success('Bundle downloaded');
    } catch (err) {
      toast.error(`Could not build bundle: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBundleBuilding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Downloads</h1>
        <p className="mt-1 text-sm text-gray-500">
          Public artifacts published by this CA.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {ARTIFACTS.map((a) => {
          const m = meta[a.key];
          return (
            <Card key={a.key}>
              <CardHeader>
                <div className="flex items-center gap-2 text-brand-600">
                  <FileText className="h-5 w-5" />
                  <CardTitle>{a.title}</CardTitle>
                </div>
                <CardDescription>{a.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
                  <div>
                    <div className="text-gray-400">File</div>
                    <div className="font-mono text-gray-700">{a.filename}</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Size</div>
                    <div>
                      {loadingMeta ? <Skeleton className="h-3.5 w-12" />
                        : m?.size != null ? formatBytes(m.size) : '—'}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-gray-400">Last modified</div>
                    <div>
                      {loadingMeta ? <Skeleton className="h-3.5 w-32" />
                        : m?.lastModified ? formatDate(m.lastModified) : '—'}
                    </div>
                  </div>
                </div>
                <Button onClick={() => downloadOne(a)} className="w-full">
                  <Download className="h-4 w-4" />
                  Download
                </Button>
              </CardContent>
            </Card>
          );
        })}

        {/* Bundle card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-brand-600">
              <Layers className="h-5 w-5" />
              <CardTitle>CA Bundle</CardTitle>
            </div>
            <CardDescription>
              Concatenated PEM containing CA, OCSP, and TSA certificates. Built client-side.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
              <div>
                <div className="text-gray-400">File</div>
                <div className="font-mono text-gray-700">ca-bundle.pem</div>
              </div>
              <div>
                <div className="text-gray-400">Generated</div>
                <div>on download</div>
              </div>
            </div>
            <Button onClick={downloadBundle} className="w-full" loading={bundleBuilding}>
              <Download className="h-4 w-4" />
              Generate &amp; download
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
