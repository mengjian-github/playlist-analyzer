// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and
// the footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Chrome
  skipToContent: "Skip to content",
  navMenu: "Menu",
  navOpen: "Open navigation",
  navClose: "Close navigation",
  navLabel: "Primary",
  closeMenu: "Close menu",
  menu: "Menu",
  footerNav: "Site footer",
  footerNote: "Made for people who keep playlists tidy.",

  // Tool — file picking
  toolChooseFile: "Choose files",
  toolDropHint: "or drop them here",
  toolDropTitle: "Drop your playlist files",
  toolDropSub: "Read in your browser — nothing is uploaded.",
  toolFileCount: "{count} file(s) selected",
  toolMoreOptions: "More options",
  toolStart: "Start audit",
  toolRun: "Run the audit",
  toolWorking: "Audit running…",
  toolPause: "Stop",
  toolRetry: "Try again",
  toolClear: "Clear",
  toolSample: "Try a sample playlist",
  sampleTryButton: "Try this sample in the tool",
  toolAddMissing: "Add a playlist file first",

  // Tool — primary action states
  toolPrimaryNotReady: "Add a playlist file first",
  toolNoFileTitle: "Add a playlist CSV",
  toolNoFileLine: "Pick a playlist CSV, Spotify JSON or audio files, then run the audit.",
  toolPrimaryReady: "Run the audit",
  toolPrimaryWaiting: "Running the audit…",
  toolPrimaryBlocked: "This file is too large for the free plan",

  // Tool — hints
  toolHint: "CSV, Spotify JSON, or audio files — read in your browser, nothing uploaded.",
  toolHintMissing: "Add at least one playlist file to start.",
  toolHintLimit: "Free plan reads up to {tracks} tracks and {audio} audio files per audit.",

  // Tool — result
  toolResultTitle: "Audit report",
  toolResultEmpty: "Your report appears here.",
  toolDuplicates: "Duplicates to review",
  toolMissing: "Missing fields",
  toolTotal: "Known duration",
  toolArtists: "Artist distribution",
  toolAudioReadings: "Audio readings",
  toolBpm: "BPM",
  toolBpmUnit: "BPM",
  toolKey: "Key",
  toolCamelot: "Camelot",
  toolEnergy: "Energy",
  toolFile: "File",
  toolDuration: "Length",
  toolTrackList: "Tracks read",
  toolDownloadCsv: "Download the safe CSV",
  toolCopyReport: "Copy report",
  toolCopied: "Copied.",
  toolExportNote: "Formula strings are written as plain text so the CSV is safe to open.",
  toolErrors: "Needs attention",
  toolNoIssues: "No duplicates or missing fields found.",
  toolAudioHint: "Audio files also get a BPM, Camelot key and energy curve.",
  toolProgressFiles: "files read",
  toolStageReading: "Reading {name}…",
  toolStageTables: "Reading {name}…",
  toolStageAudio: "Listening to {name} for BPM and key…",
  toolStageFinishing: "Finishing the audit…",
  toolRemoveFile: "Remove {name}",
  toolFilesSelected: "files selected",
  toolLoading: "Reading {name}…",
  toolSkipToContent: "Skip to content",

  // Tool — errors
  toolErrorFile: "{name} could not be read. Pick another file or check the format.",
  toolErrorTooLarge: "This file is over {limit}. Trim it or pick a smaller one.",
  toolErrorEmpty: "This file has no readable playlist rows. Check the export and try again.",
  toolErrorDecode: "The audio could not be decoded in this browser. The CSV and JSON rows were still read.",
  toolErrorGeneric: "The audit did not finish. Your files stay on this page — try again.",
  toolErrorUnknownTitle: "The audit could not finish",
  toolErrorUnknownLine: "Your files stay on this page — try again.",
  toolErrorUnsupportedTitle: "This file type is not supported",
  toolErrorUnsupportedLine: "Pick a CSV, Spotify JSON, or audio file.",
  toolSampleLoaded: "Sample loaded. Run the audit.",
  toolEstimate: "usually a few seconds",

  // Tool — frame label
  toolFrameLabel: "Playlist audit tool",

  // Free-plan limits, as a LimitCard states them (numbers from the pricing
  // contract, filled in by the tool).
  limitTracks: "tracks per audit",
  limitAudio: "audio files per audit",
  limitUnitTracks: "tracks",
  limitUnitAudio: "audio files",
  limitMb: "MB per file",
  limitTitleTracks: "The free plan audits up to {free} tracks",
  limitTitleAudio: "The free plan reads up to {free} audio files",
  limitTitleMb: "The free plan reads files up to {free} MB",
  limitFreeLine: "You picked {picked} of {free} allowed on the free plan.",
  limitWorkaround: "Trim the file and run it again, or go Pro for up to {paid} {unit} a time.",

  // Pricing page — the plans block's own controls and small print.
  planBillingMonthly: "Monthly",
  planBillingYearly: "Yearly",
  planChoose: "Choose {plan}",
  planSalesPaused: "Sales open soon",
  planManage: "Manage / cancel subscription",
  planRec: "Recommended",
  planYearlyTerms: "Billed $40 yearly. Save 33% against monthly.",
  planYearlyWas: "if paid monthly",
  planLifetimeTerms: "No renewal.",
  planTableChecked: "Prices and limits checked",
  toolExportCsv: "Export CSV",
  toolProPreview: "Pro report preview",
  toolProPreviewHint: "Show the branded report header that Pro adds.",
  toolReviewTitle: "Review possible duplicates",
  toolConfirmDup: "Confirm duplicate",
  toolDismissDup: "Not a duplicate",
  toolWorkingCopy: "Working copy",
  toolRemoveRow: "Remove row",
  toolUndo: "Undo",
  toolSuggestOrder: "Suggest a running order",
  toolUndoOrder: "Undo order",
  toolPrintReport: "Print report",
  toolArtistShare: "Artist share",
  toolCompatibility: "Key compatibility",
  toolErrorNoRows: "No playlist rows found",
  toolErrorNoAudio: "This audio file has no sound to read.",
  toolErrorNoAudioApi: "This browser cannot decode audio here.",
} satisfies Record<string, string>;

/** Strings the tool uses on top of `primary`: file-list chrome, free-plan
 * labels, the summary's own words and the unknown-error line. */
const extraCopy = {
  filesRemove: "Remove",
  filesLabel: "Selected files",
  dropLabel: "Choose playlist files",
  dropHint: "Playlist CSV, Spotify JSON or audio files — or drop them here",
  audioHintLabel: "Audio files",
  tierPaidName: "Pro",
  tierUnlimitedLabel: "unlimited",
  waitFreeLabel: "Free plan",
  waitPaidLabel: "Pro plan",
  waitDismiss: "Continue on the free plan",
  summaryPlaylists: "Playlists",
  summaryTracks: "Tracks",
  summaryDuplicates: "Duplicate groups",
  summaryMissing: "Missing values",
  toolErrorUnknown: "The audit did not finish. Your files stay on this page — try again.",
  accountSignIn: "Sign in",
  accountSignOut: "Sign out",
  accountSettingUp: "Sign-in is being set up",
  accountRetry: "Retry",
  accountFree: "Free plan",
  signInSoonNotice: "Google sign-in is still being set up. You don't need an account — the free analyzer runs entirely in your browser.",
  signInSoonBack: "Back to the analyzer",
} satisfies Record<string, string>;

/** The offer every paywall card carries: the entry plan's checkout. */
const offerCopy = {
  button: "Go Pro for $5/month",
  terms: "Pro, $5/month, cancel anytime from your account.",
  bullets: [
    "Audit up to {tracks} tracks at once",
    "Read up to {audio} audio files per audit",
    "Compare several playlists side by side in one report",
  ],
} as const;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string> & { offer: typeof offerCopy } & typeof extraCopy;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  const { offer, ...flat } = own;
  return { ...primary, ...extraCopy, ...flat, offer: { ...offerCopy, ...offer } } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A string with the "{tracks}"-style slots it carries already filled, so a
 *  bullet or a label can go anywhere a plain string can. */
export type Filled = string & { readonly __filled?: unique symbol };

/** Fill the slots of one string. */
export function fill(template: string, values: Record<string, string | number>): Filled {
  return formatMessage(template, values) as Filled;
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
