import type { AuditLogEntry } from '@/types';

type BadgeTone = 'gray' | 'green' | 'red' | 'yellow';

export function auditEventTone(eventType: string): BadgeTone {
  if (eventType === 'cert_revoked') return 'red';
  // Suspensão é reversível; a retomada devolve o certificado ao estado válido.
  if (eventType === 'cert_held' || eventType === 'csr_validation_failed') return 'yellow';
  if (
    eventType === 'cert_signed'
    || eventType === 'cert_unheld'
    || eventType === 'ca_initialized'
  ) return 'green';
  return 'gray';
}

export function formatAuditDetail(entry: AuditLogEntry): string {
  const details = entry.details;
  if (!details) return '—';

  const parts: string[] = [];
  if (typeof details.profile === 'string') parts.push(`profile=${details.profile}`);
  if (typeof details.reason === 'string') parts.push(`reason=${details.reason}`);
  if (typeof details.organization === 'string') parts.push(details.organization);
  if (typeof details.subject === 'string') {
    const subject = details.subject.length > 48
      ? `${details.subject.slice(0, 48)}…`
      : details.subject;
    parts.push(subject);
  }

  return parts.length > 0 ? parts.join(' · ') : JSON.stringify(details);
}
