import type { RevocationReason } from '@/types';

/**
 * Operator-facing PT-BR labels for the RFC 5280 reason codes.
 *
 * The order is the order the picker offers them: `unspecified` first as
 * the default, `certificateHold` last because it is the odd one out —
 * the only reversible choice.
 */
export const REVOCATION_REASONS: { value: RevocationReason; label: string }[] = [
  { value: 'unspecified', label: 'Não especificado' },
  { value: 'keyCompromise', label: 'Chave comprometida' },
  { value: 'cACompromise', label: 'CA comprometida' },
  { value: 'affiliationChanged', label: 'Vínculo alterado' },
  { value: 'superseded', label: 'Substituído' },
  { value: 'cessationOfOperation', label: 'Cessação de operação' },
  { value: 'certificateHold', label: 'Suspensão temporária (reversível)' },
];

const LABELS = new Map(REVOCATION_REASONS.map((r) => [r.value, r.label]));

/** Label for a stored reason; falls back to the raw code, then to an em dash. */
export function revocationReasonLabel(reason: RevocationReason | null): string {
  if (!reason) return '—';
  return LABELS.get(reason) ?? reason;
}

/** certificateHold suspends instead of revoking, and can be lifted later. */
export function isReversible(reason: RevocationReason): boolean {
  return reason === 'certificateHold';
}
