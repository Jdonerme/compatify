import { useEffect, useState } from 'react';
import { Check, Copy, UserPlus } from 'lucide-react';
import { fetchSession } from '../lib/api.ts';
import type { ClientSessionSnapshot } from '../types.ts';
import { MascotEmblem } from './MascotEmblem.tsx';

interface InviteFriendPanelProps {
  session: ClientSessionSnapshot;
  connectingUser2: boolean;
  error: string | null;
  onSessionUpdated: (next: ClientSessionSnapshot) => void;
  onConnectSameDevice: () => void;
  onStartOver: () => void;
}

export function InviteFriendPanel({
  session,
  connectingUser2,
  error,
  onSessionUpdated,
  onConnectSameDevice,
  onStartOver,
}: InviteFriendPanelProps) {
  const [copied, setCopied] = useState(false);

  const inviteUrl = `${window.location.origin}/join/${session.inviteCode}`;
  const user1Name = session.users[1].profile?.displayName ?? 'You';

  // Poll automatically while waiting for a friend to join remotely via the invite link
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const { session: latest } = await fetchSession();
        if (latest && latest.id === session.id) {
          if (latest.results || latest.users[2].tracksLoaded) {
            onSessionUpdated(latest);
          }
        }
      } catch {
        // Ignore transient network poll errors
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [session.id, onSessionUpdated]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback: select text if clipboard API unavailable
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl rounded-xl border border-[#1E3A4A] bg-[#0B1E29]/90 p-6 backdrop-blur-md sm:p-8">
      <div className="flex flex-col items-center text-center">
        <MascotEmblem size="md" alt="Compatify headphones mascot" />
        <p className="mt-3 text-sm font-medium text-[#B5E2F0]">
          {user1Name}&apos;s library loaded ·{' '}
          <span className="font-mono tabular-nums">
            {session.users[1].trackCount} tracks
          </span>
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F8FB] sm:text-3xl">
          Now connect your friend
        </h2>
        <p className="mt-2 max-w-md text-sm text-[#9BB7C4]">
          Send them this invite link so they can connect from their own device, or log them in right here.
        </p>
      </div>

      {/* Remote Invite Link */}
      <div className="mt-7 rounded-lg border border-[#1E3A4A] bg-[#07151D] p-4">
        <label
          htmlFor="invite-url-field"
          className="block text-xs font-medium text-[#9BB7C4]"
        >
          Shareable invite link (waiting automatically for your friend)
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="invite-url-field"
            type="text"
            readOnly
            value={inviteUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 rounded-lg border border-[#244354] bg-[#0B1E29] px-3.5 py-2.5 font-mono text-xs text-[#F1F8FB] focus:border-[#B5E2F0] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#2A4C5E] bg-[#132E3D] px-4 py-2.5 text-sm font-medium text-[#F1F8FB] transition-colors hover:border-[#B5E2F0]/60 hover:bg-[#193B4E] whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[#1DB954]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#B5E2F0]" aria-hidden="true" />
                Copy Link
              </>
            )}
          </button>
        </div>
      </div>

      {/* Divider */}
      <div className="my-6 flex items-center gap-4 text-xs text-[#7D9DAC]">
        <div className="h-px flex-1 bg-[#1E3A4A]" />
        <span>or compare together on this device</span>
        <div className="h-px flex-1 bg-[#1E3A4A]" />
      </div>

      {/* Same-Device Login */}
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={onConnectSameDevice}
          disabled={connectingUser2}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1DB954] px-6 py-3 text-sm font-semibold text-[#04140A] transition-colors hover:bg-[#22C95E] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {connectingUser2
            ? 'Connecting Friend...'
            : 'Log In Friend with Spotify'}
        </button>

        {error && (
          <p role="alert" className="text-center text-sm text-[#F87171]">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onStartOver}
          className="mt-1 cursor-pointer text-xs font-medium text-[#9BB7C4] hover:text-[#F1F8FB] hover:underline"
        >
          Start over
        </button>
      </div>
    </div>
  );
}
