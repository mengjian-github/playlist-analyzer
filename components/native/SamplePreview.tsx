"use client";

// The pricing page's verifiable sample: the exact CSV a visitor can copy is
// audited here with the site's own engine (lib/audit.ts, the same code the
// analyzer runs on their files), and the numbers rendered are that real run's
// output — not a mock-up. Nothing leaves the browser and no event is sent
// from it, so the tool's own task_start/task_complete stay undoubled.

import { useEffect, useState } from "react";
import { auditFiles, type AuditInput } from "@/lib/audit";
import { Section } from "@/components/Layout";

const SAMPLE_ROWS: string[] = [
  "title,artist,duration_ms",
  "Night Drive,Harbor Lights,213000",
  "Night Drive,Harbor Lights,213000",
  "Slow Circuit,Meridian,187000",
  "Paper Sun,June & the Coast,204000",
  "Low Tide,Kiln,176000",
  "Glass Hour,Meridian,,",
  "Paper Sun,June & the Coast,204000",
  "Static Bloom,Northern Room,232000",
];
const SAMPLE_CSV = SAMPLE_ROWS.join("\n");

type Digest = {
  tracks: number;
  duplicates: number;
  duplicateTitles: string[];
  missingDuration: number;
  knownSeconds: number;
};

export default function SamplePreview() {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    const input: AuditInput = {
      name: "sample-playlist.csv",
      bytes: SAMPLE_CSV.length,
      kind: "csv",
      text: SAMPLE_CSV,
    };
    auditFiles([input], () => {})
      .then((report) => {
        const playlist = report.playlists[0];
        if (!alive || !playlist) return;
        setDigest({
          tracks: playlist.rows.length,
          duplicates: playlist.duplicates.length,
          duplicateTitles: playlist.duplicates.map((group) =>
            group.count > 1 ? `${group.title} ×${group.count}` : group.title,
          ),
          missingDuration: playlist.missingDurationCount,
          knownSeconds: playlist.totalKnownSeconds,
        });
      })
      .catch(() => {
        /* the sample stays unrendered rather than showing invented numbers */
      });
    return () => {
      alive = false;
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_CSV);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable; the visitor can still read the sample below */
    }
  };

  const minutes = digest ? Math.round(digest.knownSeconds / 60) : 0;

  return (
    <Section
      id="sample"
      title="See the audit on a real sample"
      band={false}
    >
      <p>
        This is not a screenshot. The small playlist below is audited right here
        in your browser by the same engine the analyzer runs on your own files —
        the numbers beside it are that run's actual output, so you can check
        every one. Free does all of this at $0; Pro raises the limits
        (5,000 playlist tracks and 300 audio files per audit, more saved
        projects) for larger libraries.
      </p>
      <div className="ss-sample-grid">
        <div>
          <p className="ss-hint">The sample file (8 rows, CSV):</p>
          <pre className="ss-sample-code" role="region" aria-label="Sample playlist CSV">
            {SAMPLE_ROWS.join("\n")}
          </pre>
          <button type="button" className="ss-btn ss-btn-secondary" onClick={copy}>
            {copied ? "Copied" : "Copy the sample"}
          </button>
          <p className="ss-hint">
            Paste it into a .csv file and run it on{" "}
            <a href="/analyze/">the analyzer</a> to confirm these numbers
            yourself.
          </p>
        </div>
        <div>
          {digest ? (
            <table className="ss-table">
              <caption className="ss-hint">What the engine reports for this sample</caption>
              <tbody>
                <tr>
                  <th scope="row">Tracks read</th>
                  <td>{digest.tracks}</td>
                </tr>
                <tr>
                  <th scope="row">Duplicate copies found</th>
                  <td>
                    {digest.duplicates} ({digest.duplicateTitles.join(", ") || "—"})
                  </td>
                </tr>
                <tr>
                  <th scope="row">Rows missing a duration</th>
                  <td>{digest.missingDuration}</td>
                </tr>
                <tr>
                  <th scope="row">Total known duration</th>
                  <td>about {minutes} min</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="ss-hint" role="status">
              Running the sample through the audit engine…
            </p>
          )}
          <p className="ss-hint">
            Questions about a result? <a href="/contact/">Write to us</a> — real
            samples like this one are the fastest way to check what the tool
            does before paying anything.
          </p>
        </div>
      </div>
    </Section>
  );
}
