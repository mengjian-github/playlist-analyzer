"use client";

// The playlist audit tool: one bounded frame, files in, one primary action, the
// report beside the button. The engine runs in the browser on the visitor's own
// files (lib/audit.ts); nothing is uploaded.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dropzone, PrimaryAction, ToolFrame } from "@/components/Layout";
import {
  auditFiles,
  csvCell,
  formatDuration,
  type AuditInput,
  type JobProgress,
  type AuditReport,
  type JobStage,
} from "@/lib/audit";
import {
  PAID,
  entryOffer,
  entitlementBullets,
  pricingContract,
  type PlanTierId,
} from "@/lib/entitlements";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  BottomSheet,
  LimitCard,
  OfferCard,
  PaywallMoments,
  WaitCompare,
} from "@/components/Paywall";
import { usePaywallSession } from "@/components/native/PageParts";
import { track } from "@/lib/shipsite-events";

type Props = { t: UiStrings; language?: string };
type StageProgress = { stage: JobStage; done: number; total: number };

const STAGE_KEY: Record<JobStage, keyof UiStrings> = {
  reading: "toolStageReading",
  tables: "toolStageTables",
  audio: "toolStageAudio",
  finishing: "toolStageFinishing",
};

const FREE = pricingContract.free;

/** The sample the page offers beside its empty inputs: the six-row worked
 * example below — 20:39 known, one duplicate group, one missing duration.
 * The visitor's own file pick replaces it. */
export const SAMPLE_CSV = [
  "Title,Artist,Duration",
  "Night Drive,Nova Reyes,3:42",
  "Night Drive,Nova Reyes,3:42",
  "Night Drive,The Glass Maps,4:05",
  "Harbor Lights,Ada Vale,3:58",
  "Low Tide,Korin Bell,5:12",
  "Midnight Loop,Nova Reyes,",
].join("\n");

export default function PlaylistAudit({ t: ui, language = "en" }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<JobStage | null>(null);
  const [progress, setProgress] = useState<StageProgress | null>(null);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [error, setError] = useState<{ title: string; line: string; retry?: boolean } | null>(null);
  const [limitHit, setLimitHit] = useState<"tracks" | "audio" | null>(null);
  const [sampleRun, setSampleRun] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const attemptRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const session = usePaywallSession();
  const tier: PlanTierId = (session.tier ?? "free") as PlanTierId;
  const isPaid = tier !== "free";
  const offer = entryOffer(ui);

  const working = stage !== null;
  const ready = files.length > 0 && !working;

  // Results, export actions and late file reads belong to just one selection.
  const resetSelection = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStage(null);
    setProgress(null);
    setReport(null);
    setCopied(false);
    setExportOpen(false);
    setError(null);
    setLimitHit(null);
    setSampleRun(false);
    // The old report is gone and the page just got shorter: bring the workbench
    // back under the visitor's eyes instead of leaving them scrolled past it.
    document.querySelector("#tool .ss-action")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  // A new selection replaces the previous one: picking or dropping files
  // chooses the set to audit, it never accumulates older picks.
  const addFiles = useCallback(
    (incoming: File[]) => {
      resetSelection();
      if (!incoming.length) {
        setFiles([]);
        return;
      }
      if (!isPaid && incoming.length > FREE.audioFiles) {
        setLimitHit("audio");
        setFiles(incoming.slice(0, FREE.audioFiles));
        return;
      }
      setFiles(incoming);
    },
    [isPaid, resetSelection],
  );

  const removeFile = useCallback((index: number) => {
    resetSelection();
    setFiles((list) => list.filter((_, i) => i !== index));
  }, [resetSelection]);

  /** One explicit way in: the six-track sample CSV, audited like any upload. */
  const loadSample = useCallback(() => {
    resetSelection();
    setSampleRun(true);
    setFiles([new File([SAMPLE_CSV], "six-track-sample.csv", { type: "text/csv" })]);
  }, [resetSelection]);

  const start = useCallback(async () => {
    if (working) return;
    if (!files.length) {
      fileInputRef.current?.focus();
      return;
    }
    const attempt = ++attemptRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setReport(null);
    setCopied(false);
    setExportOpen(false);
    setStage("reading");
    setProgress({ stage: "reading", done: 0, total: files.length });
    track("task_start", { tool: "playlist-audit", retry: attempt > 1 });
    try {
      const inputs: AuditInput[] = [];
      for (const file of files) {
        if (controller.signal.aborted || attemptRef.current !== attempt) return;
        const kind = fileKind(file.name);
        inputs.push({ name: file.name, bytes: file.size, kind, ...(kind === "audio" ? { blob: file } : { text: await file.text() }) });
      }
      if (controller.signal.aborted || attemptRef.current !== attempt) return;
      const out = await auditFiles(inputs, (p: JobProgress) => {
        if (controller.signal.aborted || attemptRef.current !== attempt) return;
        setStage(p.stage);
        setProgress({ stage: p.stage, done: p.done, total: p.total });
      });
      if (controller.signal.aborted || attemptRef.current !== attempt) return;
      // An unreadable file (prose, a corrupt clip) must answer with an honest
      // error, not a success report whose only content is a decode note: when
      // the audit produced no playlist rows and no decodable audio, nothing
      // was audited. Real audio that fails to decode says so; anything else
      // is "no playlist rows found".
      const usableAudio = out.audio.some((a) => !a.note);
      if (!out.playlists.length && !usableAudio) {
        const allAudioExt = files.every((f) => /\.(wav|mp3|m4a|aac|ogg|oga|flac|aiff?|opus|webm)$/i.test(f.name));
        throw new Error(allAudioExt ? "decode-failed" : "no_rows");
      }
      setReport(out);
      setStage(null);
      setProgress(null);
      track("task_complete", { tool: "playlist-audit" });
      requestAnimationFrame(() => {
        if (controller.signal.aborted) return;
        // Bring the answer and its export into view with the smallest scroll
        // that shows them; the inputs and the primary stay on screen when the
        // whole loop fits, and the long track tables may continue below.
        const answer = resultRef.current?.querySelector(".ss-actions") ?? resultRef.current;
        answer?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    } catch (err) {
      if (controller.signal.aborted || attemptRef.current !== attempt) return;
      setStage(null);
      setProgress(null);
      const code = err instanceof Error ? err.message : String(err);
      const known: Record<string, string> = {
        empty: ui.toolErrorNoRows,
        no_rows: ui.toolErrorNoRows,
        "no tracks in JSON": ui.toolErrorNoRows,
        "decode-failed": ui.toolErrorDecode,
        "no-audio-data": ui.toolErrorNoAudio,
        "no-audio-api": ui.toolErrorNoAudioApi,
      };
      setError({
        title: ui.toolErrorUnknownTitle,
        line: known[code] ?? (code || ui.toolErrorUnknownLine),
        retry: true,
      });
      track("task_error", { tool: "playlist-audit", reason: code.slice(0, 80) });
    }
  }, [files, working, ui]);

  const totals = useMemo(() => {
    if (!report) return null;
    // Totals come from what the audit actually reports: per playlist, not from
    // fields the report shape does not carry.
    const rows = report.playlists.reduce((n, p) => n + p.rows.length, 0);
    const duplicates = report.playlists.reduce((n, p) => n + p.duplicates.length, 0);
    const missing = report.playlists.reduce((n, p) => n + p.missing.length, 0);
    const seconds = report.playlists.reduce((n, p) => n + p.totalKnownSeconds, 0);
    return {
      tracks: rows,
      playlists: report.playlists.length,
      duplicates,
      missing,
      seconds,
    };
  }, [report]);

  const stageLine = progress
    ? `${ui[STAGE_KEY[progress.stage]]} ${progress.done}/${progress.total} ${ui.toolProgressFiles}`
    : ui.toolWorking;

  const primaryLabel = working
    ? ui.toolPrimaryWaiting
    : ready
      ? ui.toolPrimaryReady
      : ui.toolPrimaryNotReady;

  // The worked example below the tool asks to load this exact sample into the
  // empty inputs, then brings the visitor back up to the workbench.
  useEffect(() => {
    const onTry = () => {
      loadSample();
      document.getElementById("tool")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("plm:try-sample", onTry);
    return () => window.removeEventListener("plm:try-sample", onTry);
  }, [loadSample]);

  const downloadCsv = useCallback(() => {
    if (!report) return;
    // The working copy as a formula-safe CSV: every cell that could start a
    // spreadsheet formula gets a leading apostrophe (csvCell), so an exported
    // title like "=SUM(A1:A9)" opens as text, never as a live formula.
    const rows: string[] = ["Title,Artist,Duration"];
    for (const p of report.playlists) {
      for (const r of p.rows) {
        rows.push([
          csvCell(r.title),
          csvCell(r.artist),
          r.durationMs != null ? formatDuration(r.durationMs / 1000) : "",
        ].join(","));
      }
    }
    for (const a of report.audio) {
      rows.push([csvCell(a.name), "", a.seconds != null ? formatDuration(a.seconds) : ""].join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "playlist-audit.csv";
    a.click();
    URL.revokeObjectURL(url);
    setExportOpen(true);
    track("export", { tool: "playlist-audit", format: "csv" });
  }, [report]);

  const copyReport = useCallback(async () => {
    if (!report) return;
    const signal = abortRef.current?.signal;
    const lines: string[] = [ui.toolResultTitle];
    if (totals) {
      lines.push(`${ui.summaryPlaylists}: ${totals.playlists}`);
      lines.push(`${ui.summaryTracks}: ${totals.tracks}`);
      lines.push(`${ui.summaryDuplicates}: ${totals.duplicates}`);
      lines.push(`${ui.summaryMissing}: ${totals.missing}`);
      lines.push(`${ui.toolTotal}: ${formatDuration(totals.seconds)}`);
    }
    for (const p of report.playlists) {
      for (const d of p.duplicates) lines.push(`${ui.toolDuplicates}: ${d.title} (${d.count})`);
      for (const m of p.missing) lines.push(`${ui.toolMissing}: ${m.field} (row ${m.row})`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      if (signal?.aborted) return;
      setCopied(true);
      window.setTimeout(() => { if (!signal?.aborted) setCopied(false); }, 2000);
    } catch {
      if (!signal?.aborted) setCopied(false);
    }
  }, [report, totals, ui]);

  const artists = useMemo(() => {
    const counts = new Map<string, number>();
    for (const list of report?.playlists ?? []) for (const { artist, count } of list.artists) {
      counts.set(artist, (counts.get(artist) ?? 0) + count);
    }
    return Array.from(counts, ([artist, count]) => ({ artist, count })).sort((a, b) => b.count - a.count);
  }, [report]);
  const limitCard = limitHit ? (
    <LimitCard
      offer={offer}
      title={
        limitHit === "audio"
          ? ui.limitTitleAudio.replace("{free}", String(FREE.audioFiles))
          : ui.limitTitleTracks.replace("{free}", String(FREE.tracks))
      }
      limit={
        limitHit === "audio"
          ? { free: FREE.audioFiles, paid: PAID.audioFiles, unit: ui.limitUnitAudio }
          : { free: FREE.tracks, paid: PAID.tracks, unit: ui.limitUnitTracks }
      }
      freeLabel={ui.limitFreeLine.replace("{picked}", String(files.length)).replace("{free}", String(FREE.audioFiles))}
      paidLabel={ui.tierPaidName}
      unlimitedLabel={ui.tierUnlimitedLabel}
      workaround={formatMessage(ui.limitWorkaround, {
        paid: (limitHit === "audio" ? PAID.audioFiles : PAID.tracks).toLocaleString("en-US"),
        unit: limitHit === "audio" ? ui.limitUnitAudio : ui.limitUnitTracks,
      })}
      lang={language}
      id="audit-limit"
    />
  ) : null;

  return (
    <PaywallMoments>
      <div
        className="ss-tool"
        data-capability="local-playlist-audit"
        data-operation="tool-spec"
        data-state={working ? "working" : report ? "success" : error ? "error" : "idle"}
        id="tool"
      >
        <div onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          if (event.dataTransfer.files.length) addFiles(Array.from(event.dataTransfer.files));
        }}>
          <Dropzone choose={ui.dropLabel} file={
            <input id="pa-file" data-tool-input="pa-file" ref={fileInputRef} type="file" multiple
              onChange={event => { if (event.currentTarget.files?.length) addFiles(Array.from(event.currentTarget.files)); event.currentTarget.value = ""; }} />
          }>{ui.dropHint}</Dropzone>
        </div>
        {files.length > 0 && (
          <ul className="ss-filelist" aria-label={ui.filesLabel}>
            {files.map((f, i) => (
              <li key={f.name + i} className="ss-filelist-row">
                <span className="ss-filelist-name">{f.name}</span>
                <span className="ss-filelist-size">{fileSize(f.size)}</span>
                <button
                  type="button"
                  className="ss-filelist-remove"
                  aria-label={`${ui.filesRemove} ${f.name}`}
                  onClick={() => removeFile(i)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* One hint that separates the two kinds of input: the Dropzone button
            above is already the single "Choose playlist files" call to action,
            so this line only says what audio files add, without a second
            pick-file slogan and without a second label on the same input id. */}
        <p className="ss-hint ss-filekinds">{ui.toolAudioHint}</p>
        {!working && files.length === 0 && (
          <button type="button" className="ss-sample-link" onClick={loadSample}>
            {ui.toolSample}
          </button>
        )}
        {sampleRun && !working && <p className="ss-hint ss-sample-loaded">{ui.toolSampleLoaded}</p>}
        {limitCard && <div className="ss-inline-card">{limitCard}</div>}
        <PrimaryAction
          onClick={start}
          disabled={working}
          aria-disabled={!ready && !working ? true : undefined}
          hint={!ready && !working ? ui.toolHintMissing : undefined}
          aria-busy={working}
          data-jtbd-action="audit"
        >
          {primaryLabel}
        </PrimaryAction>
        {working && (
          <div className="ss-progress" role="status" aria-live="polite">
            <div
              className="ss-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={progress?.total ?? files.length}
              aria-valuenow={progress?.done ?? 0}
              aria-label={ui.toolWorking}
            >
              <div
                className="ss-progress-fill"
                style={{
                  width: `${progress && progress.total ? (progress.done / progress.total) * 100 : 0}%`,
                }}
              />
            </div>
            <p className="ss-progress-text">{stageLine}</p>
          </div>
        )}
        {working && !isPaid && (
          <WaitCompare
            offer={offer}
            title={ui.toolWorking}
            freeSeconds={estimateWaitSeconds(files)}
            paidSeconds={null}
            freeLabel={ui.waitFreeLabel}
            paidLabel={ui.waitPaidLabel}
            lang={language}
            dismissLabel={ui.waitDismiss}
          />
        )}
        {error && (
          <div className="ss-error" role="alert" data-tool-error>
            <p className="ss-error-title">{error.title}</p>
            <p className="ss-error-line">{error.line}</p>
            {error.retry && (
              <button type="button" className="ss-btn ss-btn-secondary" onClick={start} disabled={working}>
                {ui.toolRetry}
              </button>
            )}
          </div>
        )}
        {report && (
          <div ref={resultRef} className="ss-result" data-testid="tool-result" data-tool-output>
            <h3 className="ss-result-title">{ui.toolResultTitle}</h3>
            <ul className="ss-summary">
              <li><span>{ui.summaryPlaylists}:</span> <strong>{totals?.playlists ?? 0}</strong></li>
              <li><span>{ui.summaryTracks}:</span> <strong>{totals?.tracks ?? 0}</strong></li>
              <li><span>{ui.summaryDuplicates}:</span> <strong>{totals?.duplicates ?? 0}</strong></li>
              <li><span>{ui.summaryMissing}:</span> <strong>{totals?.missing ?? 0}</strong></li>
            </ul>
            <p className="ss-result-total">
              {ui.toolTotal}: <strong>{formatDuration(totals?.seconds ?? 0)}</strong>
            </p>
            <div className="ss-actions">
              <button type="button" className="ss-btn" onClick={downloadCsv}>
                {ui.toolExportCsv}
              </button>
              <button type="button" className="ss-btn ss-btn-secondary" onClick={copyReport}>
                {copied ? ui.toolCopied : ui.toolCopyReport}
              </button>
            </div>
            <p className="ss-hint">{ui.toolExportNote}</p>
            {report.playlists.some(
              (p) => p.duplicates.length > 0 || p.sameTitleOtherArtists.length > 0,
            ) && (
              <section className="ss-block">
                <h4>{ui.toolDuplicates} — same-title tracks to review</h4>
                <ul>
                  {report.playlists
                    .flatMap((p) => p.duplicates)
                    .slice(0, 20)
                    .map((d, i) => (
                      <li key={i}>
                        {d.title} — {d.count}×
                        {d.artists.length ? ` · ${d.artists.join(", ")}` : ""}
                      </li>
                    ))}
                  {report.playlists.flatMap((p, pi) =>
                    p.sameTitleOtherArtists.slice(0, 20).map((d, i) => (
                      <li key={`${pi}-${i}`}>
                        {d.title} — {d.artists.join(", ")} ({d.rows.join(", ")})
                      </li>
                    )),
                  )}
                </ul>
              </section>
            )}
            {report.playlists.some((p) => p.missing.length > 0) && (
              <section className="ss-block">
                <h4>{ui.toolMissing}</h4>
                <ul>
                  {report.playlists.flatMap((p) => p.missing).map((m, i) => (
                    <li key={i}>
                      {m.field} (row {m.row}): {m.value || "—"}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {report.playlists.map((p) => (
              <section key={p.source} className="ss-block">
                <h4>
                  {p.source} — {formatDuration(p.totalKnownSeconds)}
                </h4>
                <div className="ss-scroll">
                  <table className="ss-table">
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Title</th>
                        <th>Artist</th>
                        <th>Duration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.rows.map((row) => (
                        <tr key={row.index}>
                          <td>{row.index}</td>
                          <td>{row.title}</td>
                          <td>{row.artist || "Missing Artist"}</td>
                          <td>
                            {row.durationMs != null
                              ? formatDuration(row.durationMs / 1000)
                              : "Missing"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
            {report.playlists.length > 0 && (
              <section className="ss-block">
                <h4>{ui.toolTrackList}</h4>
                <div className="ss-scroll">
                  <table className="ss-table">
                    <thead>
                      <tr>
                        <th>{ui.summaryPlaylists}</th>
                        <th>{ui.summaryTracks}</th>
                        <th>{ui.toolTotal}</th>
                        <th>{ui.toolBpm}</th>
                        <th>{ui.toolCamelot}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.playlists.map((p, i) => (
                        <tr key={i}>
                          <td>{p.source}</td>
                          <td>{p.rows.length}</td>
                          <td>{formatDuration(p.totalKnownSeconds)}</td>
                          <td>—</td>
                          <td>—</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {report.audio.length > 0 && (
              <section className="ss-block">
                <h4>{ui.toolAudioReadings}</h4>
                <div className="ss-scroll">
                  <table className="ss-table">
                    <thead>
                      <tr>
                        <th>{ui.toolFile}</th>
                        <th>{ui.toolDuration}</th>
                        <th>{ui.toolBpm}</th>
                        <th>{ui.toolKey}</th>
                        <th>{ui.toolCamelot}</th>
                        <th>{ui.toolEnergy}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.audio.map((a, i) => (
                        <tr key={i}>
                          <td>{a.name}</td>
                          <td>{a.seconds == null ? "—" : formatDuration(a.seconds)}</td>
                          <td>{a.bpm ? `${a.bpm} ${ui.toolBpmUnit}` : "—"}</td>
                          <td>{a.key ?? "—"}</td>
                          <td>{a.camelot ?? "—"}</td>
                          <td>{a.energyCurve.length ? (a.energyCurve.reduce((sum, value) => sum + value, 0) / a.energyCurve.length).toFixed(2) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {artists.length > 0 && (
              <section className="ss-block">
                <h4>{ui.toolArtists}</h4>
                <ul className="ss-artists">
                  {artists.slice(0, 12).map((a, i) => (
                    <li key={i}>
                      <span>{a.artist}</span>
                      <strong>{a.count}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!isPaid && (
              <div className="ss-inline-card">
                <OfferCard
                  offer={offer}
                  moment="result"
                  title={ui.tierPaidName}
                  bullets={entitlementBullets(ui)}
                  
                />
              </div>
            )}
          </div>
        )}
        {!isPaid && (
          <BottomSheet open={exportOpen} onClose={() => setExportOpen(false)} notNowLabel={ui.waitDismiss} moment="export">
            <OfferCard
              offer={offer}
              moment="export"
              title={ui.tierPaidName}
              bullets={entitlementBullets(ui)}
              
            />
          </BottomSheet>
        )}
      </div>
    </PaywallMoments>
  );
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileKind(name: string): "csv" | "json" | "audio" {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) return "csv";
  if (lower.endsWith(".json")) return "json";
  return "audio";
}

function estimateWaitSeconds(files: File[]): number | null {
  if (!files.length) return null;
  const mb = files.reduce((s, f) => s + f.size / (1024 * 1024), 0);
  return Math.max(4, Math.round(mb * 0.6 + files.length * 2));
}
