import { MascotEmblem } from './MascotEmblem.tsx';

interface LoadingProgressProps {
  stageLabel: string;
  loadedCount: number;
}

export function LoadingProgress({
  stageLabel,
  loadedCount,
}: LoadingProgressProps) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 px-6 py-12 text-center backdrop-blur-md">
      <MascotEmblem size="md" animate alt="Loading music libraries" />
      <h2 className="mt-6 font-display text-xl font-bold text-[#F1F8FB]">
        {stageLabel}
      </h2>
      <p className="mt-2 font-mono text-sm text-[#B5E2F0] tabular-nums">
        {loadedCount > 0
          ? `${loadedCount.toLocaleString()} tracks scanned`
          : 'Connecting to Spotify...'}
      </p>
      <div className="mt-6 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[#142F3E]">
        <div className="h-full w-2/5 animate-pulse rounded-full bg-[#B5E2F0]" />
      </div>
    </div>
  );
}
