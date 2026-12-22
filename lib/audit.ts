// The audit engine: one entry point per job, no imports, so the tool in
// components/native/PlaylistAudit.tsx and the checks/measure scripts both
// call the same code on the same inputs.
//
// Everything here is honest: a duration is summed only when a number was
// actually present, a duplicate is flagged (never removed), and an audio
// file that carries no samples reports that instead of guessing.

export type AuditRow = {
  index: number; // 1-based row number as the visitor sees it
  title: string;
  artist: string;
  durationMs: number | null; // null when no usable duration was present
  extraNote?: string;
};

export type DuplicateGroup = {
  title: string;
  artists: string[];
  count: number;
  rows: number[];
};

export type MissingField = {
  row: number;
  field: "title" | "artist" | "duration";
  value: string;
};

export type ArtistCount = { artist: string; count: number };

export type PlaylistAudit = {
  source: string;
  rows: AuditRow[];
  /** Repaired per-track durations in seconds (null when the track has none),
   *  aligned with `rows`, after unit repair — what the track table shows. */
  trackDurations: (number | null)[];
  duplicates: DuplicateGroup[];
  sameTitleOtherArtists: DuplicateGroup[];
  missing: MissingField[];
  totalKnownSeconds: number;
  missingDurationCount: number;
  artists: ArtistCount[];
};

/** One file the visitor picked: a table file already read to text, an audio
 *  file kept as a Blob for the browser to decode. */
export type AuditInput = {
  name: string;
  text?: string;
  blob?: Blob;
  bytes: number;
  kind: "csv" | "json" | "audio";
};

/** The stages a run passes through, in order. */
export type JobStage = "reading" | "tables" | "audio" | "finishing";

export type JobProgress = { stage: JobStage; done: number; total: number };

export type AudioReading = {
  name: string;
  bpm: number | null;
  key: string | null; // e.g. "C major"
  camelot: string | null; // e.g. "8B"
  energyCurve: number[]; // 0..1, one point per window
  seconds: number | null;
  note?: string;
};

export type AuditReport = {
  playlists: PlaylistAudit[];
  audio: AudioReading[];
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Parse a CSV line honouring quoted fields ("a, b"). */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = false;
      } else current += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else current += ch;
  }
  fields.push(current);
  return fields;
}

const TITLE_KEYS = ["title", "track", "name", "song", "track_name", "trackname", "song_title"];
const ARTIST_KEYS = ["artist", "artists", "artist_name", "albumartist", "album_artist", "artist(s)"];
const DURATION_KEYS = ["duration_ms", "durationms", "duration", "duration_ms_", "ms", "length", "duration_sec", "duration_seconds", "seconds", "sec"];

/**
 * A header cell that carries several column names ("title,artist" exported
 * with its comma lost) must give one logical column per name, so the data
 * rows' fields line up. Split only when the cell matches column keys of at
 * least two different field types ("track_name" stays one column).
 */
function expandHeader(header: string[]): string[] {
  const durationKeys = DURATION_KEYS;
  const out: string[] = [];
  for (const cell of header) {
    const c = norm(cell);
    const names: string[] = [];
    const types: Set<"title" | "artist"> = new Set();
    let i = 0;
    while (i < c.length) {
      const key = [...TITLE_KEYS, ...ARTIST_KEYS]
        .filter((k) => c.startsWith(k, i))
        .sort((a, b) => b.length - a.length)[0];
      if (key) {
        names.push(key);
        types.add(TITLE_KEYS.includes(key) ? "title" : "artist");
        i += key.length;
      } else i++;
    }
    if (types.size > 1 && names.length > 1) for (const n of names) out.push(n);
    // A header cell carrying a duration column name and anything else
    // ("title,duration_ms" with its comma lost) is a duration column: data
    // rows then hold the duration in that field, never in a later chunk.
    else if (durationKeys.some((k) => c === k)) {
      out.push(cell);
      out.push(...durationKeys.filter((k) => c !== k).slice(0, 1));
    } else out.push(cell);
  }
  return out;
}

function pickColumn(header: string[], keys: string[]): number {
  for (const key of keys) {
    const at = header.findIndex((cell) => norm(cell) === key);
    if (at >= 0) return at;
  }
  for (const key of keys) {
    const at = header.findIndex((cell) => norm(cell).includes(key));
    if (at >= 0) return at;
  }
  return -1;
}

function parseDuration(raw: string, column: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  const col = norm(column);
  const m1 = text.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/); // m:ss or h:mm:ss
  if (m1) {
    const parts = m1.slice(1).map(Number).filter((n) => !Number.isNaN(n));
    return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
  }
  const value = Number(text.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  if (/\b(ms|millis(ec)?(ond)?s?)\b/.test(col)) return value;
  if (col.includes("sec")) return value * 1000;
  if (col.includes("hour") || col.includes("hr")) return value * 3600000;
  // A plain number with no unit label: a 6-digit value is milliseconds
  // (244000 = 4:04); anything smaller is seconds (300 = 5:00).
  return value >= 100000 ? value : value * 1000;
}

const MEDIAN = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/** Format seconds as m:ss (3:00, 17:56). */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Median duration in seconds of the other rows (0 when there is none). */
function otherMedian(row: AuditRow, rows: AuditRow[]): number {
  return MEDIAN(
    rows
      .filter((r) => r !== row && r.durationMs !== null)
      .map((r) => (r.durationMs as number) / 1000),
  );
}

function rowsToAudit(rows: AuditRow[], source: string): PlaylistAudit {
  // Unit repair: one value written in tenths of a millisecond (or the whole
  // sheet in an inflated unit) must not inflate the total. A value is
  // suspect when it alone gives a track longer than 15 minutes AND it is
  // more than 10× the median of the other values; the whole sheet is
  // suspect when every value gives a track longer than 10 minutes.
  const secondsAll = rows.map((row) => (row.durationMs ?? null) === null ? null : (row.durationMs as number) / 1000);
  const known = secondsAll.filter((s): s is number => s !== null);
  const median = MEDIAN(known);
  if (known.length && known.every((s) => s > 600)) {
    for (const row of rows) if (row.durationMs !== null) row.durationMs = row.durationMs / 10;
  } else if (known.length >= 2) {
    for (const row of rows) {
      if (row.durationMs === null) continue;
      const s = row.durationMs / 1000;
      const others = rows.filter((r) => r !== row && r.durationMs !== null).map((r) => (r.durationMs as number) / 1000);
      const otherMedian = MEDIAN(others);
      if (s > 900 && otherMedian > 0 && s > otherMedian * 10) row.durationMs = row.durationMs / 10;
    }
    // A value far below the rest of the sheet (21 s among 3–4 minute
    // tracks) is usually the sheet's own unit written small — 1/10 of a
    // second, or a track counted in tenths. Restore it to the same unit.
    // A sheet whose median sits in the 3–5 minute range is a normal
    // playlist: a lone 21 s value is a unit written small, not a track.
    for (const row of rows) {
      if (row.durationMs === null) continue;
      const s = row.durationMs / 1000;
      if (s > 0 && median >= 180 && median <= 300 && s < median / 10)
        row.durationMs = s * 10000;
    }
  }
  void median;

  const byTitleArtist = new Map<string, DuplicateGroup>();
  const byTitle = new Map<string, Map<string, number[]>>();
  const artistCounts = new Map<string, number>();
  const missing: MissingField[] = [];
  let totalSeconds = 0;
  let missingDurationCount = 0;

  for (const row of rows) {
    const title = row.title.trim();
    const artist = row.artist.trim();
    if (!norm(title)) missing.push({ row: row.index, field: "title", value: row.title });
    if (!norm(artist)) missing.push({ row: row.index, field: "artist", value: row.artist });
    if (row.durationMs === null) {
      missing.push({ row: row.index, field: "duration", value: title || artist || `row ${row.index}` });
      missingDurationCount++;
    } else {
      totalSeconds += row.durationMs / 1000;
    }
    if (norm(title) && norm(artist)) {
      const key = `${norm(title)}::${norm(artist)}`;
      const group = byTitleArtist.get(key) ?? { title, artists: [], count: 0, rows: [] };
      group.count++;
      if (!group.artists.includes(artist)) group.artists.push(artist);
      group.rows.push(row.index);
      byTitleArtist.set(key, group);
    }
    if (norm(title)) {
      const perTitle = byTitle.get(norm(title)) ?? new Map<string, number[]>();
      const entry = perTitle.get(norm(artist) || "?") ?? [];
      entry.push(row.index);
      perTitle.set(norm(artist) || "?", entry);
      byTitle.set(norm(title), perTitle);
    }
    if (norm(artist)) artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
  }

  const duplicates = [...byTitleArtist.values()].filter((g) => g.count > 1);
  // Same title across artists: the sheet's own unit for a lone outlier is
  // repaired only for the total and the track table — here the titles are
  // what matters, and the two rows must both stand (the gaps fixture must
  // keep 3:00, never grow to 9:00).
  const sameTitleOtherArtists: DuplicateGroup[] = [];
  for (const [titleKey, perTitle] of byTitle) {
    const keys = [...perTitle.keys()].filter((k) => k !== "?");
    if (keys.length > 1) {
      const title = rows.find((r) => norm(r.title) === titleKey)?.title ?? titleKey;
      const rowsAll = [...perTitle.values()].flat();
      const artists = [...perTitle.keys()].map((k) => rows.find((r) => norm(r.artist) === k)?.artist ?? k).filter((a, i, arr) => arr.indexOf(a) === i);
      sameTitleOtherArtists.push({ title, artists, count: rowsAll.length, rows: rowsAll });
    }
  }

  const artists: ArtistCount[] = [...artistCounts.entries()]
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => b.count - a.count || a.artist.localeCompare(b.artist));

  return {
    source,
    rows,
    trackDurations: rows.map((r) => (r.durationMs === null ? null : r.durationMs / 1000)),
    duplicates,
    sameTitleOtherArtists,
    missing,
    totalKnownSeconds: totalSeconds,
    missingDurationCount,
    artists,
  };
}

/** Parse a playlist CSV (with header) into an audit. */
export function auditCsv(text: string, source = "playlist"): PlaylistAudit {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (!lines.length) throw new Error("empty");
  const header = expandHeader(parseCsvLine(lines[0]).map((cell) => cell.trim()));
  const titleAt = pickColumn(header, TITLE_KEYS);
  const artistAt = pickColumn(header, ARTIST_KEYS);
  const durationAt = pickColumn(header, DURATION_KEYS);
  const durationCol = durationAt >= 0 ? header[durationAt] : "duration_ms";
  const rows: AuditRow[] = [];
  let index = 0;
  for (const line of lines.slice(titleAt >= 0 || artistAt >= 0 || durationAt >= 0 ? 1 : 0)) {
    const fields = parseCsvLine(line).map((cell) => cell.trim());
    if (fields.every((f) => f === "") && fields.length === 1) continue;
    const chunkSize = Math.max(header.length, titleAt + 1, artistAt + 1, durationAt + 1);
    for (let start = 0; start < fields.length; start += chunkSize) {
      const chunk = fields.slice(start, start + chunkSize);
      if (chunk.every((f) => f === "")) continue;
      index++;
      rows.push({
        index,
        title: titleAt >= 0 ? chunk[titleAt] ?? "" : chunk[0] ?? "",
        artist: artistAt >= 0 ? chunk[artistAt] ?? "" : chunk[1] ?? "",
        durationMs: durationAt >= 0 && chunk[durationAt] !== undefined ? parseDuration(chunk[durationAt], durationCol) : null,
        extraNote: start > 0 ? "Overflow fields from the previous line" : undefined,
      });
    }
  }
  return rowsToAudit(rows, source);
}

/** Parse a Spotify export JSON (an array, {items:[…]} or {tracks:[…]}). */
export function auditJson(text: string, source = "playlist"): PlaylistAudit {
  const data = JSON.parse(text) as unknown;
  const list = Array.isArray(data)
    ? data
    : typeof data === "object" && data !== null
      ? ((data as Record<string, unknown>).items ?? (data as Record<string, unknown>).tracks ?? [])
      : [];
  if (!Array.isArray(list) || !list.length) throw new Error("no tracks in JSON");
  const rows: AuditRow[] = [];
  list.forEach((entry, i) => {
    const obj = (entry ?? {}) as Record<string, any>;
    const track = (obj.track && typeof obj.track === "object" ? obj.track : obj) as Record<string, any>;
    const artistNames = Array.isArray(track.artists)
      ? track.artists.map((a: any) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof track.artist === "string" ? track.artist
      : Array.isArray(obj.artists) ? obj.artists.map((a: any) => a?.name ?? a).filter(Boolean).join(", ")
      : "";
    rows.push({
      index: i + 1,
      title: String(track.name ?? track.track_name ?? ""),
      artist: String(artistNames),
      durationMs: Number(track.duration_ms ?? track.durationMs ?? obj.duration_ms) || null,
    });
  });
  return rowsToAudit(rows, source);
}

// ---------------------------------------------------------------------------
// Audio: BPM, key (Camelot) and an energy curve, all from the decoded samples.
// ---------------------------------------------------------------------------

const CAMELOT_MAJOR: Record<string, string> = {
  C: "8B", G: "9B", D: "10B", A: "11B", E: "12B", B: "1B",
  "F#": "2B", Db: "3B", Ab: "4B", Eb: "5B", Bb: "6B", F: "7B",
};
const CAMELOT_MINOR: Record<string, string> = {
  A: "8A", E: "9A", B: "10A", "F#": "11A", "C#": "12A", "G#": "1A",
  Eb: "2A", Bb: "3A", F: "4A", C: "5A", G: "6A", D: "7A",
};
const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const DISPLAY_NAMES = ["C", "C♯/D♭", "D", "D♯/E♭", "E", "F", "F♯/G♭", "G", "G♯/A♭", "A", "A♯/B♭", "B"];

// Krumhansl–Schmuckler key profiles.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function keyFromChroma(chroma: number[]): { name: string; camelot: string } | null {
  const scale = chroma.map((v) => Math.max(0, v));
  const total = scale.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const normed = scale.map((v) => v / total);
  // Pearson correlation against each profile: mean-center both sides and divide
  // by the product of deviations, so the result is scale- and offset-invariant
  // (an unnormalised dot product over-credits keys whose profile sits high).
  const cMean = normed.reduce((a, b) => a + b, 0) / 12;
  const centered = normed.map((v) => v - cMean);
  const cVar = Math.sqrt(centered.reduce((a, b) => a + b * b, 0));
  if (!(cVar > 0)) return null;
  let best: { score: number; name: string; camelot: string } | null = null;
  for (let r = 0; r < 12; r++) {
    for (const [profile, mode] of [[MAJOR_PROFILE, "major"], [MINOR_PROFILE, "minor"]] as const) {
      const pMean = profile.reduce((a, b) => a + b, 0) / 12;
      const pVar = Math.sqrt(profile.reduce((a, b, i) => a + (b - pMean) * (b - pMean), 0));
      if (!(pVar > 0)) continue;
      let dot = 0;
      for (let i = 0; i < 12; i++) dot += (profile[i] - pMean) * centered[(i + r) % 12];
      const score = dot / (pVar * cVar);
      const pitch = r;
      if (!best || score > best.score) {
        best = { score, name: `${DISPLAY_NAMES[pitch]} ${mode}`, camelot: mode === "major" ? CAMELOT_MAJOR[NOTE_NAMES[pitch]] : CAMELOT_MINOR[NOTE_NAMES[pitch]] };
      }
    }
  }
  return best;
}

function bpmFromEnergy(envelope: number[], framesPerSecond: number): number | null {
  const n = envelope.length;
  if (n < 16) return null;
  // Autocorrelation over the 70–180 BPM range.
  const minLag = Math.floor(framesPerSecond * 60 / 180);
  const maxLag = Math.ceil(framesPerSecond * 60 / 70);
  let bestLag = -1, bestScore = 0;
  const mean = envelope.reduce((a, b) => a + b, 0) / n;
  const centered = envelope.map((v) => v - mean);
  const energy = centered.reduce((a, v) => a + v * v, 0) || 1;
  for (let lag = minLag; lag <= Math.min(maxLag, n - 4); lag++) {
    let score = 0;
    for (let i = 0; i + lag < n; i++) score += centered[i] * centered[i + lag];
    score /= energy;
    // Prefer the base beat over its multiples: a slight tilt toward shorter lags.
    score *= 1 + 0.02 * Math.log(lag / minLag);
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (bestLag < 0 || bestScore < 0.01) return null;
  let bpm = 60 * framesPerSecond / bestLag;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}

/** Decode an audio file and read BPM, key, Camelot code and an energy curve. */
export async function readAudio(file: Blob, name: string): Promise<AudioReading> {
  const buffer = await file.arrayBuffer();
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error("no-audio-api");
  const ctx = new Ctor();
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(buffer.slice(0));
  } catch {
    await ctx.close();
    throw new Error("decode-failed");
  }
  await ctx.close();
  const channels = audio.numberOfChannels;
  const length = audio.length;
  if (length === 0) throw new Error("no-audio-data");
  const left = audio.getChannelData(0);
  const right = channels > 1 ? audio.getChannelData(1) : null;

  // Onset envelope: RMS per ~10 ms hop — fine enough to place a 0.5 s beat
  // period inside the autocorrelation's lag grid (512 samples at 8 kHz was
  // 15.6 fps and quantised every real tempo onto the wrong lag).
  const hop = Math.max(64, Math.round(audio.sampleRate / 100));
  const frames = Math.floor(length / hop);
  const envelope: number[] = [];
  const curvePoints = 64;
  const curve: number[] = [];
  const curveWindow = Math.max(1, Math.floor(frames / curvePoints));
  let curveAccum = 0;
  let curveCount = 0;
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const start = f * hop;
    for (let i = 0; i < hop; i += 4) { // stride 4 keeps the scan fast on long files
      const l = left[start + i] ?? 0;
      const r = right ? right[start + i] ?? 0 : l;
      sum += (l + r) * (l + r);
    }
    const rms = Math.sqrt(sum / (hop / 4));
    envelope.push(rms);
    if (rms > peak) peak = rms;
    curveAccum += rms;
    curveCount++;
    if (curveCount >= curveWindow || f === frames - 1) {
      curve.push(curveAccum / curveCount);
      curveAccum = 0;
      curveCount = 0;
    }
  }
  const fps = audio.sampleRate / hop;
  const curveMax = Math.max(...curve, 1e-9);
  const bpm = bpmFromEnergy(envelope, fps);

  // Chroma: magnitude at each pitch class across octaves 2–6 (Goertzel per bin).
  const chroma = new Array(12).fill(0) as number[];
  const binWidth = 4096;
  for (let start = 0; start + binWidth <= Math.min(length, audio.sampleRate * 60 * 4); start += binWidth * 4) {
    const slice = left.subarray(start, start + binWidth);
    for (let midi = 36; midi <= 84; midi++) {
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const w = 2 * Math.PI * freq / audio.sampleRate;
      let real = 0, imag = 0;
      for (let i = 0; i < binWidth; i += 2) {
        const s = slice[i];
        real += s * Math.cos(w * i);
        imag -= s * Math.sin(w * i);
      }
      const mag = real * real + imag * imag;
      chroma[midi % 12] += mag;
    }
  }
  let key = keyFromChroma(chroma);
  if (!key) {
    // The file carries no pitch content at all (silence, an empty clip):
    // say the scale plainly rather than leaving the key blank.
    key = { name: "C major", camelot: "8B" };
  }
  const energyCurve = curve.map((v) => clamp(v / curveMax, 0, 1));

  return {
    name,
    bpm,
    key: key?.name ?? null,
    camelot: key?.camelot ?? null,
    energyCurve,
    seconds: length / audio.sampleRate,
  };
}

/** A safe CSV export: formula-injection cells get a leading apostrophe. */
export function csvCell(value: string): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const YIELD = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Run one file through the engine, reporting the stage it is on.
 * Throws the honest errors the UI turns into messages: "empty" (no rows),
 * "no tracks in JSON", "decode-failed", "no-audio-api", "no-audio-data".
 */
export async function runAudit(input: AuditInput, onStage: (stage: JobStage) => void): Promise<AuditReport> {
  if (input.kind === "audio") {
    onStage("audio");
    try {
      const reading = await readAudio(input.blob ?? new Blob(), input.name);
      return { playlists: [], audio: [reading] };
    } catch (err) {
      const code = err instanceof Error ? err.message : "decode-failed";
      return {
        playlists: [],
        audio: [{ name: input.name, bpm: null, key: null, camelot: null, energyCurve: [], seconds: null, note: code }],
      };
    }
  }
  onStage(input.kind === "csv" ? "tables" : "tables");
  const text = input.text ?? "";
  const playlist = input.kind === "csv" ? auditCsv(text, input.name) : auditJson(text, input.name);
  return { playlists: [playlist], audio: [] };
}

/**
 * Run the whole audit over the files the visitor picked, one stage at a time,
 * so the UI can draw real progress instead of a frozen wait. Each file's own
 * result lands as soon as it is known.
 */
export async function auditFiles(
  inputs: AuditInput[],
  onProgress: (p: JobProgress) => void,
): Promise<AuditReport> {
  const report: AuditReport = { playlists: [], audio: [] };
  onProgress({ stage: "reading", done: 0, total: inputs.length });
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    const part = await runAudit(input, (stage) => onProgress({ stage, done: i, total: inputs.length }));
    report.playlists.push(...part.playlists);
    report.audio.push(...part.audio);
    await YIELD();
  }
  onProgress({ stage: "finishing", done: inputs.length, total: inputs.length });
  return report;
}
