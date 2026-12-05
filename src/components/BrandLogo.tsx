interface BrandLogoProps {
  inverted?: boolean;
  size?: 'sm' | 'md';
}

export function BrandLogo({ inverted = false, size = 'md' }: BrandLogoProps) {
  const iconSize = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={iconSize}
        aria-hidden="true"
      >
        <rect
          width="36"
          height="36"
          rx="9"
          fill={inverted ? '#FFFFFF' : '#0B1F3A'}
        />
        <path
          d="M8 22.5L26.5 11.5L21.2 25.2L17.4 19.6L8 22.5Z"
          fill={inverted ? '#0B1F3A' : '#38BDF8'}
        />
        <circle
          cx="11.5"
          cy="12.5"
          r="2.4"
          fill={inverted ? '#0284C7' : '#FFFFFF'}
        />
        <path
          d="M13.5 13.8C16.5 15.2 18.8 14.5 22.5 12.2"
          stroke={inverted ? '#0284C7' : '#FFFFFF'}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="2 2.5"
        />
      </svg>
      <span
        className={`${textSize} font-extrabold tracking-tight ${
          inverted ? 'text-white' : 'text-navy-900'
        }`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        FLY<span className={inverted ? 'text-sky-400' : 'text-sky-600'}>POOL</span>
      </span>
    </span>
  );
}
