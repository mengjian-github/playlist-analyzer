"use client";

// The free-first status panel beside the tool: what this session has read so
// far, on the visitor's own device. No account controls — this site launches
// free first, so there is nothing to sign in to (see shared/free-first-launch).

import { formatDuration } from "@/lib/audit";

export type AccountAreaProps = {
  playlistCount?: number;
  trackCount?: number;
  audioCount?: number;
  totalSeconds?: number;
  knownSeconds?: number;
  freeAudioLimit?: number;
  language?: string;
};

type Stat = { label: string; value: string };

export default function AccountArea({
  playlistCount = 0,
  trackCount = 0,
  audioCount = 0,
  totalSeconds = 0,
  knownSeconds,
  language,
}: AccountAreaProps) {
  void language;

  const stats: Stat[] = [
    { label: "Playlists", value: String(playlistCount) },
    { label: "Tracks", value: String(trackCount) },
    { label: "Audio files", value: String(audioCount) },
    { label: "Read so far", value: formatDuration(knownSeconds ?? totalSeconds) },
  ];

  return (
    <aside className="ss-account" data-free-session="" aria-label="This session">
      <p className="ss-account-title">This session</p>
      <div className="ss-account-stats">
        {stats.map((stat) => (
          <div key={stat.label} className="ss-account-stat">
            <span className="ss-account-stat-value">{stat.value}</span>
            <span className="ss-account-stat-label">{stat.label}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export { AccountArea };
