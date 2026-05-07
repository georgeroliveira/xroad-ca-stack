import { History, Info } from 'lucide-react';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
  Badge, Table, TBody, TD, TH, THead, TR,
} from '@/components/ui';

const MOCK = [
  { ts: '2026-05-06T12:14:00Z', event: 'cert_signed',  actor: '10.0.0.5',  serial: '0xA1B2…', detail: 'profile=auth' },
  { ts: '2026-05-06T11:55:00Z', event: 'cert_signed',  actor: '10.0.0.5',  serial: '0xA1B1…', detail: 'profile=sign' },
  { ts: '2026-05-05T22:03:00Z', event: 'cert_revoked', actor: '10.0.0.12', serial: '0xA1A0…', detail: 'reason=keyCompromise' },
];

export default function AuditLog() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Audit Log</h1>
        <p className="mt-1 text-sm text-gray-500">
          Timeline of CA operations: signing, revocation, and configuration changes.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-md border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">Audit log API endpoint coming soon</p>
          <p className="mt-0.5 text-yellow-700/90">
            The CA backend writes JSONL audit events to <code className="font-mono">/var/log/ca/audit.jsonl</code> and
            mirrors them to PostgreSQL, but a queryable HTTP endpoint isn't wired up yet.
            Below is a preview of the shape this page will take once the endpoint is exposed.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-gray-400" />
            Sample audit events (mock)
          </CardTitle>
          <CardDescription>
            Placeholder data — not from the live system.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead>
              <TR>
                <TH className="whitespace-nowrap">Timestamp</TH>
                <TH>Event</TH>
                <TH>Actor</TH>
                <TH>Serial</TH>
                <TH>Detail</TH>
              </TR>
            </THead>
            <TBody>
              {MOCK.map((row) => (
                <TR key={row.ts}>
                  <TD className="whitespace-nowrap text-xs text-gray-500">
                    {new Date(row.ts).toLocaleString()}
                  </TD>
                  <TD>
                    <Badge tone={row.event === 'cert_revoked' ? 'red' : 'green'}>
                      {row.event}
                    </Badge>
                  </TD>
                  <TD className="font-mono text-xs">{row.actor}</TD>
                  <TD className="font-mono text-xs">{row.serial}</TD>
                  <TD className="text-xs text-gray-600">{row.detail}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
