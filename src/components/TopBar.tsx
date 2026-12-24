import type { ComparisonMode } from '../types.ts';

interface TopBarProps {
  activeNav: 'friends' | 'public-playlist' | 'demo';
  hasActiveSession: boolean;
  onSelectMode: (mode: ComparisonMode) => void;
  onStartDemo: () => void;
  onReset: () => void;
}

export function TopBar({
  activeNav,
  hasActiveSession,
  onSelectMode,
  onStartDemo,
  onReset,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1E3A4A]/75 bg-[#07141C]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onReset();
          }}
          className="font-display text-lg font-bold tracking-tight text-[#F1F8FB] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B5E2F0]"
        >
          Compatify
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9BB7C4]"
        >
          <button
            type="button"
            onClick={() => onSelectMode('friends')}
            className={`cursor-pointer py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeNav === 'friends'
                ? 'border-[#B5E2F0] text-[#F1F8FB]'
                : 'border-transparent hover:text-[#F1F8FB]'
            }`}
          >
            Compare Friends
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('public-playlist')}
            className={`cursor-pointer py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeNav === 'public-playlist'
                ? 'border-[#B5E2F0] text-[#F1F8FB]'
                : 'border-transparent hover:text-[#F1F8FB]'
            }`}
          >
            Public Playlist
          </button>
          <button
            type="button"
            onClick={onStartDemo}
            className={`cursor-pointer py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeNav === 'demo'
                ? 'border-[#B5E2F0] text-[#F1F8FB]'
                : 'border-transparent hover:text-[#F1F8FB]'
            }`}
          >
            Demo
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {hasActiveSession ? (
            <button
              type="button"
              onClick={onReset}
              className="cursor-pointer rounded-lg border border-[#2A4C5E] bg-[#0F2633] px-4 py-2 text-sm font-medium text-[#F1F8FB] transition-colors hover:border-[#B5E2F0]/60 hover:bg-[#143344] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5E2F0]"
            >
              Start Over
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartDemo}
              className="cursor-pointer rounded-lg bg-[#1DB954] px-4 py-2 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B5E2F0]"
            >
              Try Demo
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
