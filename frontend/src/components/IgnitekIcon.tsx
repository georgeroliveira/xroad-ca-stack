import { cn } from '@/lib/cn';
import { IGNITEK_ICONS, type IgnitekIconName } from '@/lib/ignitek-icons';

interface IgnitekIconProps {
  name: IgnitekIconName;
  /** Use NIIS white variant on dark backgrounds */
  darkBg?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const sizes = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
} as const;

export default function IgnitekIcon({
  name,
  darkBg = false,
  className,
  size = 'md',
}: IgnitekIconProps) {
  const src = name === 'xroad' && darkBg ? IGNITEK_ICONS.xroadDark : IGNITEK_ICONS[name];

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn(
        sizes[size],
        'shrink-0 object-contain',
        className,
      )}
    />
  );
}
