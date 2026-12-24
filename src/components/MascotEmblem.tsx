interface MascotEmblemProps {
  size?: 'md' | 'lg';
  animate?: boolean;
  alt?: string;
  className?: string;
}

/**
 * Displays the custom Compatify headphones mascot inside a soft icy-mist circular
 * badge so the black headphones have crisp contrast against dark backgrounds.
 */
export function MascotEmblem({
  size = 'md',
  animate = false,
  alt = 'Two musical notes wearing headphones',
  className = '',
}: MascotEmblemProps) {
  const dimensions =
    size === 'lg'
      ? 'h-36 w-36 p-4 sm:h-40 sm:w-40 sm:p-5'
      : 'h-28 w-28 p-3.5';

  return (
    <div
      className={`mx-auto inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#EEF8FC] to-[#D4ECF5] shadow-[0_10px_30px_-10px_rgba(181,226,240,0.35)] ring-4 ring-[#B5E2F0]/25 ${dimensions} ${animate ? 'animate-gentle-bob' : ''} ${className}`}
    >
      <img
        src="/static/twoheadphones.png"
        alt={alt}
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain"
      />
    </div>
  );
}
