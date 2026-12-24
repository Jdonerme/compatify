import { useEffect, useId, useState } from 'react';

interface LiquidGaugeProps {
  score: number;
  label?: string;
}

/**
 * Modern responsive SVG liquid-fill compatibility gauge replacing legacy D3 v3.
 * Styled around the powder-blue (#B5E2F0) headphones mascot and deep-teal palette.
 */
export function LiquidGauge({
  score,
  label = 'Overlap Score',
}: LiquidGaugeProps) {
  const clipId = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(100, score));
  const [displayScore, setDisplayScore] = useState(0);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (prefersReduced) {
      setDisplayScore(clamped);
      return;
    }

    let rafId = 0;
    const duration = 900;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayScore(Math.round(clamped * eased * 10) / 10);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [clamped]);

  // SVG coordinate space: 220x220, inner circle radius = 92 centered at (110, 110)
  const size = 220;
  const center = size / 2;
  const innerRadius = 90;
  const outerRadius = 102;
  const circumference = 2 * Math.PI * outerRadius;
  const strokeDashoffset = circumference * (1 - displayScore / 100);

  // Compute liquid surface Y position inside [20, 200]
  const fillFraction = displayScore / 100;
  const liquidTopY = 200 - fillFraction * 180;

  const formattedScore = Number.isInteger(displayScore)
    ? `${displayScore}`
    : displayScore.toFixed(1);

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-52 w-52 sm:h-56 sm:w-56">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-full w-full"
          role="img"
          aria-label={`${label}: ${clamped}%`}
        >
          <defs>
            <clipPath id={`circle-clip-${clipId}`}>
              <circle cx={center} cy={center} r={innerRadius} />
            </clipPath>
            <linearGradient
              id={`liquid-grad-${clipId}`}
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#B5E2F0" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#3B9AB2" stopOpacity="0.96" />
            </linearGradient>
          </defs>

          {/* Outer base ring */}
          <circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill="none"
            stroke="#1E3A4A"
            strokeWidth="6"
          />

          {/* Outer emerald progress arc */}
          <circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill="none"
            stroke="#1DB954"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform={`rotate(-90 ${center} ${center})`}
          />

          {/* Inner dark-teal well */}
          <circle cx={center} cy={center} r={innerRadius} fill="#091B25" />

          {/* Animated liquid wave clipped to inner circle */}
          <g clipPath={`url(#circle-clip-${clipId})`}>
            {/* Back translucent wave */}
            <g
              style={{
                transform: `translateY(${liquidTopY}px)`,
                transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <path
                className="animate-wave-slide-slow"
                d="M 0 0 Q 55 -12 110 0 T 220 0 T 330 0 T 440 0 L 440 220 L 0 220 Z"
                fill="#76BFD6"
                fillOpacity="0.38"
              />
            </g>

            {/* Foreground mascot-blue wave */}
            <g
              style={{
                transform: `translateY(${liquidTopY + 3}px)`,
                transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <path
                className="animate-wave-slide"
                d="M 0 0 Q 55 12 110 0 T 220 0 T 330 0 T 440 0 L 440 220 L 0 220 Z"
                fill={`url(#liquid-grad-${clipId})`}
              />
            </g>
          </g>

          {/* High-contrast centered readout plate */}
          <circle
            cx={center}
            cy={center}
            r={54}
            fill="#07141C"
            fillOpacity="0.72"
            stroke="#B5E2F0"
            strokeOpacity="0.22"
            strokeWidth="1"
          />

          <text
            x={center}
            y={center + 6}
            textAnchor="middle"
            className="fill-[#F1F8FB] font-mono text-[34px] font-semibold"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {formattedScore}%
          </text>
          <text
            x={center}
            y={center + 27}
            textAnchor="middle"
            className="fill-[#B5E2F0] font-sans text-[11px] font-medium tracking-wide"
          >
            {label}
          </text>
        </svg>
      </div>
    </div>
  );
}
