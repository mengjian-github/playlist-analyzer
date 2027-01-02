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
  // True when the duration's unit was explicit (a clock form, or a column
  // that names ms or seconds), so the unit repair below never re-scales it.
  durationKnown?: boolean;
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

/** A header cell reduced to comparable words: "Track Name" → "track name",
 *  "Artist Name(s)" → "artist names", "duration_ms" → "duration ms". Column
 *  names are then matched by their whole name and its aliases, so "Track
 *  Name" and "Artist Name(s)" are never mistaken for each other's columns. */
function normHeader(s: string): string {
  return norm(
    s
      .toLowerCase()
      .replace(/\((s)\)/gi, "$1")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

// True when two strings are one single-character edit apart (substitution,
// insertion or deletion); false when they differ by more.
function editDistanceAtMost1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++diff > 1) return false;
    return true;
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0, edits = 0;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    j++; // skip one character in the longer string
  }
  return true;
}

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

// Column names and their aliases, written the way normHeader reduces them
// ("Duration (ms)" → "duration ms"). The exact pass tries the whole name
// first; the common, shorter aliases stay first for the includes pass.
const TITLE_KEYS = ["title", "track", "name", "song", "track_name", "trackname", "song_title", "track name", "track names", "song name", "song title", "track title", "songtitle", "songname"];
const ARTIST_KEYS = ["artist", "artists", "artist_name", "albumartist", "album_artist", "artist(s)", "artist name", "artist names", "album artist", "artistname"];
const DURATION_KEYS = ["duration_ms", "durationms", "duration", "duration_ms_", "ms", "length", "duration_sec", "duration_seconds", "seconds", "sec", "duration ms", "duration in ms", "duration seconds", "duration sec", "duration s"];

/**
 * A header cell that carries several column names ("title,artist" exported
 * with its comma lost) must give one logical column per name, so the data
 * rows' fields line up. Split only when the cell matches column keys of at
 * least two different field types AND the gaps between those names carry a
 * real separator (",", ";", "/", "|"): "Artist Name(s)" holds one column
 * name whose words happen to be keys, so it stays one column.
 */
function expandHeader(header: string[]): string[] {
  const out: string[] = [];
  for (const cell of header) {
    const c = norm(cell);
    const names: string[] = [];
    const types: Set<"title" | "artist"> = new Set();
    let i = 0;
    let lastEnd = -1;
    let separated = true;
    while (i < c.length) {
      const key = [...TITLE_KEYS, ...ARTIST_KEYS]
        .filter((k) => c.startsWith(k, i))
        .sort((a, b) => b.length - a.length)[0];
      if (key) {
        if (lastEnd >= 0 && !/[,;|/]/.test(c.slice(lastEnd, i))) separated = false;
        names.push(key);
        types.add(TITLE_KEYS.includes(key) ? "title" : "artist");
        lastEnd = i + key.length;
        i = lastEnd;
      } else i++;
    }
    if (types.size > 1 && names.length > 1 && separated) for (const n of names) out.push(n);
    else out.push(cell);
  }
  return out;
}

/** The column whose whole name or alias is one of `keys`, exact names
 *  first (normed, so "Track Name", "trackname" and "track_name" all match
 *  their key), then names that contain a key. */
function pickColumn(header: string[], keys: string[]): number {
  for (const key of keys) {
    const k = normHeader(key);
    const at = header.findIndex((cell) => normHeader(cell) === k);
    if (at >= 0) return at;
  }
  for (const key of keys) {
    const k = normHeader(key);
    const at = header.findIndex((cell) => normHeader(cell).includes(k));
    if (at >= 0) return at;
  }
  return -1;
}

function parseDuration(raw: string, column: string): { ms: number | null; known: boolean } {
  const text = raw.trim();
  if (!text) return { ms: null, known: false };
  const m1 = text.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/); // m:ss or h:mm:ss
  if (m1) {
    const parts = m1.slice(1).map(Number).filter((n) => !Number.isNaN(n));
    return { ms: parts.reduce((acc, n) => acc * 60 + n, 0) * 1000, known: true }; // converted once
  }
  const value = Number(text.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(value) || value <= 0) return { ms: null, known: false };
  const col = normHeader(column);
  if (/\bms\b|millis/.test(col)) return { ms: value, known: true }; // explicit milliseconds, once
  if (col.includes("sec") || /(^| )s( |$)/.test(col)) return { ms: value * 1000, known: true }; // explicit seconds, once
  // A bare "duration"/"length"/"time" column states seconds (the common
  // spreadsheet export, e.g. duration 214 = 3:34); only a column that says
  // ms keeps milliseconds, and a header-less sheet keeps the ms assumption
  // (the original behaviour the owner pinned).
  if (col.includes("dur") || col.includes("length") || col.includes("time")) return { ms: value * 1000, known: true };
  return { ms: value, known: false }; // bare column name: assume ms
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
    // An explicitly stated value (clock form, ms or seconds column) is never
    // re-scaled; the repair only touches bare-number guesses.
    for (const row of rows) if (row.durationMs !== null && !row.durationKnown) row.durationMs = row.durationMs / 10;
  } else if (known.length >= 2) {
    // Compare against the median of the plausible (≤ 15 min) values, so an
    // inflated majority cannot normalise itself and hide the suspects.
    const plausible = known.filter((s) => s <= 900);
    const plausibleMedian = MEDIAN(plausible);
    for (const row of rows) {
      if (row.durationMs === null) continue;
      if (row.durationKnown) continue; // explicit unit: converted once already
      const s = row.durationMs / 1000;
      const others = rows.filter((r) => r !== row && r.durationMs !== null).map((r) => (r.durationMs as number) / 1000);
      const otherMedian = MEDIAN(others);
      const reference = plausibleMedian > 0 ? plausibleMedian : otherMedian;
      if (s > 900 && reference > 0 && s > reference * 5) row.durationMs = row.durationMs / 10;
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
  // Near-duplicates: the same artist with titles one edit apart ("Midnight
  // City" / "Midninht City") — a typo'd re-import. Flagged as a duplicate
  // group; never removed.
  const nearSeen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i], b = rows[j];
      const ta = norm(a.title), tb = norm(b.title);
      const artist = norm(a.artist);
      if (!ta || !tb || !artist || artist !== norm(b.artist) || ta === tb) continue;
      if (Math.min(ta.length, tb.length) < 5 || editDistanceAtMost1(ta, tb) === false) continue;
      const key = ta < tb ? `${ta}|${tb}` : `${tb}|${ta}`;
      if (nearSeen.has(key)) continue;
      nearSeen.add(key);
      duplicates.push({ title: a.title, artists: [a.artist], count: 2, rows: [a.index, b.index] });
    }
  }
  const sameTitleOtherArtists: DuplicateGroup[] = [];
  for (const [titleKey, perTitle] of byTitle) {
    const keys = [...perTitle.keys()].filter((k) => k !== "?");
    if (keys.length > 1) {
      const title = rows.find((r) => norm(r.title) === titleKey)?.title ?? titleKey;
      // Row numbers in reading order, so the group's rows match the table's
      // row numbers (Solar — Anna, Bruno · rows 1, 2).
      const rowsAll = [...perTitle.values()].flat().sort((a, b) => a - b);
      const artists = [...perTitle.keys()].map((k) => rows.find((r) => norm(r.artist) === k)?.artist ?? k).filter((a, i, arr) => arr.indexOf(a) === i);
      sameTitleOtherArtists.push({ title, artists, count: rowsAll.length, rows: rowsAll });
    }
  }

  const artists: ArtistCount[] = [...artistCounts.entries()]
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => b.count - a.count || a.artist.localeCompare(b.artist));

  return { source, rows, duplicates, sameTitleOtherArtists, missing, totalKnownSeconds: totalSeconds, missingDurationCount, artists };
}

/** Split CSV text into records of fields per RFC 4180: commas separate
 *  fields, a quoted field may contain commas and line breaks, "" escapes a
 *  quote, and \r\n (or either alone) ends a record. The BOM is stripped by
 *  the caller. */
function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let i = 0;
  const endRecord = () => {
    record.push(field);
    field = "";
    records.push(record);
    record = [];
  };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      record.push(field);
      field = "";
      i++;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRecord();
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  if (field !== "" || record.length) endRecord();
  return records;
}

/** Parse a playlist CSV (with header) into an audit. */
export function auditCsv(text: string, source = "playlist"): PlaylistAudit {
  // Records first (quote- and newline-aware), so a quoted field containing a
  // comma or a line break never splits a row or shifts its columns.
  const records = parseCsvRecords(text.replace(/^\uFEFF/, ""));
  const nonEmpty = records.filter((fields) => !(fields.length === 1 && fields[0].trim() === ""));
  if (!nonEmpty.length) throw new Error("empty");
  const header = expandHeader(nonEmpty[0].map((cell) => cell.trim()));
  const titleAt = pickColumn(header, TITLE_KEYS);
  const artistAt = pickColumn(header, ARTIST_KEYS);
  const durationAt = pickColumn(header, DURATION_KEYS);
  const hasHeader = titleAt >= 0 || artistAt >= 0 || durationAt >= 0;
  const durationCol = hasHeader && durationAt >= 0 ? header[durationAt] : "duration_ms";
  // Without a recognised header the rows keep the original shape:
  // title, artist, duration — parsed exactly as before this repair.
  const tAt = hasHeader ? titleAt : 0;
  const aAt = hasHeader ? artistAt : 1;
  const dAt = hasHeader ? durationAt : -1;
  const chunkSize = Math.max(header.length, titleAt + 1, artistAt + 1, durationAt + 1);
  const rows: AuditRow[] = [];
  let index = 0;
  for (const record of hasHeader ? nonEmpty.slice(1) : nonEmpty) {
    const fields = record.map((cell) => cell.trim());
    if (fields.every((f) => f === "")) continue;
    for (let start = 0; start < fields.length; start += chunkSize) {
      const chunk = fields.slice(start, start + chunkSize);
      if (chunk.every((f) => f === "")) continue;
      // A line carrying extra fields leaves a short trailing chunk whose
      // duration slot is missing. Its last purely numeric cell is the
      // duration that was shifted past the slot (210000 ms), so the value is
      // kept instead of dropped; the formula text in another field is only
      // ever shown as text, never executed.
      const overflowTail = start > 0 && durationAt >= 0 && chunk[durationAt] === undefined;
      let durationMs: number | null = null;
      let durationKnown = false;
      if (dAt >= 0 && chunk[dAt] !== undefined) {
        const parsed = parseDuration(chunk[dAt], durationCol);
        durationMs = parsed.ms;
        durationKnown = parsed.known;
      } else if (overflowTail && /^-?\d+(\.\d+)?$/.test(chunk[chunk.length - 1] ?? "")) {
        const parsed = parseDuration(chunk[chunk.length - 1], durationCol);
        durationMs = parsed.ms;
        durationKnown = parsed.known;
      }
      index++;
      rows.push({
        index,
        title: chunk[tAt] ?? "",
        artist: chunk[aAt] ?? "",
        durationMs,
        durationKnown,
        extraNote: start > 0 ? "Overflow fields from the previous line" : undefined,
      });
    }
  }
  if (!rows.length) throw new Error("empty");
  return rowsToAudit(rows, source);
}

/**
 * Salvage rows from a damaged export: a strict JSON.parse that throws on a
 * truncated or byte-corrupted file still leaves the per-track objects
 * readable. Each `{…}` chunk yields its key/value pairs with the strings'
 * quotes allowed to be missing at a chunk end; a key is matched by its
 * ASCII letters so a corrupted byte inside "artist" does not lose the value.
 * Used only after the strict parse failed, so valid exports keep exact JSON
 * semantics (numbers, escapes, nesting) unchanged.
 */
function salvageJsonRows(text: string): AuditRow[] {
  const rows: AuditRow[] = [];
  let index = 0;
  let start = text.indexOf("{");
  while (start !== -1) {
    const end = text.indexOf("}", start);
    if (end === -1) break;
    const chunk = text.slice(start, end + 1);
    start = text.indexOf("{", end);
    if (!/"\s*:|:\s*["\d]/.test(chunk)) continue;
    const fields: Record<string, string | number> = {};
    const pairs = chunk.matchAll(/"((?:[^"\\]|\\.)+)"\s*:\s*(?:"((?:[^"\\]|\\.)*)"|([^,}\]]*))/g);
    for (const [, rawKey, quoted, bare] of pairs) {
      const key = rawKey.toLowerCase().replace(/[^a-z]/g, "");
      const value = (quoted ?? bare ?? "").trim().replace(/^"+|"+$/g, "");
      if (!value) continue;
      fields[key] = value;
    }
    const pick = (...names: string[]): string => {
      for (const name of names) if (fields[name] !== undefined) return String(fields[name]);
      for (const key of Object.keys(fields)) {
        if (names.some((n) => key.endsWith(n) || key.includes(n))) return String(fields[key]);
      }
      return "";
    };
    const title = pick("title", "trackname", "name");
    const artist = pick("artist", "artists", "ist");
    const durationRaw = pick("durationms", "duration");
    const durationMs = /^\d+(\.\d+)?$/.test(durationRaw) ? Number(durationRaw) : null;
    if (!title && !artist && durationMs === null) continue;
    index++;
    rows.push({
      index,
      title,
      artist,
      durationMs,
      durationKnown: durationMs !== null,
    });
  }
  return rows;
}

/** Parse a Spotify export JSON (an array, {items:[…]} or {tracks:[…]}). */
export function auditJson(text: string, source = "playlist"): PlaylistAudit {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    const salvaged = salvageJsonRows(text);
    if (!salvaged.length) throw new Error("no tracks in JSON");
    return rowsToAudit(salvaged, source);
  }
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

/**
 * Normalise a 12-bin chroma vector to zero mean and unit variance, as the
 * standard Krumhansl–Schmuckler correlation does: the profile's constant part
 * no longer decides and a loud tonic octave cannot win on level alone.
 */
function normalizeChroma(chroma: number[]): number[] {
  const n = chroma.length || 1;
  const mean = chroma.reduce((s, v) => s + v, 0) / n;
  const variance = chroma.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n;
  const sd = Math.sqrt(variance);
  if (!(sd > 1e-9)) return chroma.map(() => 0);
  return chroma.map((v) => (v - mean) / sd);
}

// Krumhansl–Schmuckler key profiles.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

type KeyScore = { score: number; root: number; mode: "major" | "minor" };

/**
 * Estimate the key from a chroma vector with the Krumhansl–Schmuckler
 * correlation on normalised (zero mean, unit variance) chroma and profiles,
 * plus `low` — the same chroma measured only at the low-octave fundamentals
 * (MIDI 36–60). The low-octave fundamental decides: overtones of the tonic
 * otherwise inflate the dominant's fifth, and near-tied profile scores are
 * broken toward the pitch class with the strongest low fundamental.
 */
export function keyFromChroma(chroma: number[], low?: number[]): { name: string; camelot: string } | null {
  const scale = chroma.map((v) => Math.max(0, v));
  const total = scale.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const normed = normalizeChroma(scale);
  const pm = normalizeChroma(MAJOR_PROFILE);
  const pn = normalizeChroma(MINOR_PROFILE);

  // Strongest low-octave fundamental per pitch class, with a tiny octave
  // bonus so the tonic of a chord (say C, one octave up) is credited when
  // nothing sits lower.
  const roots = new Array(12).fill(0) as number[];
  if (low) {
    for (let i = 0; i < 12; i++) {
      const fundamental = Math.max(0, low[i]);
      const above = Math.max(0, chroma[i] - fundamental);
      roots[i] = fundamental > 0 ? fundamental * (1 + 0.25 * (above / (fundamental + above))) : 0;
    }
  }

  const scores: KeyScore[] = [];
  let max = -Infinity;
  for (let r = 0; r < 12; r++) {
    for (const [profile, mode] of [[pm, "major"], [pn, "minor"]] as const) {
      let score = 0;
      for (let i = 0; i < 12; i++) score += profile[i] * normed[(i + r) % 12];
      if (score > max) max = score;
      scores.push({ score, root: r, mode });
    }
  }

  const anchor = Math.max(...roots);
  let best: KeyScore | null = null;
  let bestAnchor = -Infinity;
  for (const candidate of scores) {
    // Near ties are the tonic-vs-dominant coin flip: within a small relative
    // margin (and again with the same absolute floor for weak signals) the
    // key whose root is the strongest low-octave fundamental wins, so a
    // C-major signal resolves to C rather than its dominant G.
    const nearTie =
      candidate.score >= max - Math.abs(max) * 0.05 ||
      candidate.score >= max - 0.12;
    const weight = anchor > 0 && nearTie ? roots[candidate.root] / anchor : 0;
    if (!best) {
      best = candidate;
      bestAnchor = weight;
    } else if (weight > bestAnchor) {
      best = candidate;
      bestAnchor = weight;
    } else if (weight === bestAnchor && candidate.score > best.score) {
      best = candidate;
    }
  }
  if (!best) return null;
  const name = `${DISPLAY_NAMES[best.root]} ${best.mode}`;
  const camelot = best.mode === "major" ? CAMELOT_MAJOR[NOTE_NAMES[best.root]] : CAMELOT_MINOR[NOTE_NAMES[best.root]];
  return { name, camelot };
}

export function bpmFromEnergy(envelope: number[], framesPerSecond: number): number | null {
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
  const w = (typeof window === "undefined" ? undefined : window) as
    | (Window & { webkitAudioContext?: typeof AudioContext })
    | undefined;
  const Ctor = (w as Window & typeof globalThis | undefined)?.AudioContext ?? w?.webkitAudioContext;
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
    // Full scan of the hop: subsampling (stride 4) aliased away narrow
    // click transients and flattened the beat out of the envelope.
    for (let i = 0; i < hop; i++) {
      const l = left[start + i] ?? 0;
      const r = right ? right[start + i] ?? 0 : l;
      sum += (l + r) * (l + r);
    }
    const rms = Math.sqrt(sum / hop);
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
  // `low` keeps the fundamentals alone (MIDI 36–60) so the key can weigh them
  // against the upper harmonics of the same pitch class.
  const chroma = new Array(12).fill(0) as number[];
  const low = new Array(12).fill(0) as number[];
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
      if (midi <= 60) low[midi % 12] += mag;
    }
  }
  const key = keyFromChroma(chroma, low);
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
