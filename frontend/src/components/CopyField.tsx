import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { copyToClipboard } from '@/lib/utils';

interface CopyFieldProps {
  label: string;
  value: string;
  hint?: string;
}

export default function CopyField({ label, value, hint }: CopyFieldProps) {
  const onCopy = async () => {
    if (await copyToClipboard(value)) toast.success('Copiado');
    else toast.error('Não foi possível copiar');
  };

  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-gray-500">{label}</div>
      <div className="flex items-stretch gap-2">
        <code className="flex-1 overflow-x-auto rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800">
          {value}
        </code>
        <Button type="button" variant="outline" size="icon" onClick={onCopy} aria-label={`Copiar ${label}`}>
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
    </div>
  );
}
