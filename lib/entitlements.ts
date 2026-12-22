import type { UiStrings } from "./ui-strings";
import type { SiteConfig } from "./site-config";
import { siteConfig } from "./site-config";

/** What the site is selling, in the contract's own numbers. Typed as a record
 *  so every paywall card reads the offer from here — never a typed price. */
export type PlanTierId = "free" | "pro_monthly" | "pro_yearly";

export type PlanTier = {
  id: PlanTierId;
  name: string;
  /** The price the buyer pays now, in USD. */
  price: number;
  period: "month" | "year";
  /** The plan's own limits from the pricing contract (null = unlimited). */
  tracksPerAudit: number | null;
  audioFilesPerAudit: number | null;
  maxAudioMb: number | null;
  savedProjects: number | null;
};

export type PricingContract = {
  /** The lowest-friction paid way in: what the first paywall offers. */
  entry: {
    id: string;
    tierId: PlanTierId;
    button: string;
    terms: string;
    href: string;
  };
  tiers: PlanTier[];
  /** Free plan limits — the numbers a paywall line compares against. */
  free: { tracks: number; audioFiles: number; savedProjects: number };
};

const TIERS: PlanTier[] = [
  {
    id: "free",
    name: "Free",
    price: 0,
    period: "month",
    tracksPerAudit: null,
    audioFilesPerAudit: null,
    maxAudioMb: null,
    savedProjects: 0,
  },
  {
    id: "pro_monthly",
    name: "Pro monthly",
    price: 6,
    period: "month",
    tracksPerAudit: 5000,
    audioFilesPerAudit: 300,
    maxAudioMb: 2000,
    savedProjects: 20,
  },
  {
    id: "pro_yearly",
    name: "Pro yearly",
    price: 60,
    period: "year",
    tracksPerAudit: 5000,
    audioFilesPerAudit: 300,
    maxAudioMb: 2000,
    savedProjects: 20,
  },
];

export const pricingContract: PricingContract = {
  entry: {
    id: "entry-pro-monthly",
    tierId: "pro_monthly",
    button: "Go Pro for $6/month",
    terms: "Pro monthly, $6/month, cancel anytime from your account.",
    href: "/api/pay/checkout?plan=pro_monthly",
  },
  tiers: TIERS,
  free: { tracks: 1000, audioFiles: 50, savedProjects: 0 },
};

export function tier(id: string): PlanTier | undefined {
  return pricingContract.tiers.find((t) => t.id === id);
}

/** The free plan's real limits, as the paywall line states them. */
export function freeLimits(): { free: string; paid: string; unit: string } {
  const paid = tier("pro_monthly");
  return {
    free: String(pricingContract.free.audioFiles),
    paid: paid && paid.audioFilesPerAudit ? String(paid.audioFilesPerAudit) : "",
    unit: "audio files",
  };
}

export type PaywallOffer = PricingContract["entry"];

/** The offer every paywall card carries: the entry plan's checkout. */
export function entryOffer(ui: UiStrings): PaywallOffer {
  const entry = pricingContract.entry;
  return {
    id: entry.id,
    tierId: entry.tierId,
    button: ui.offer.button,
    terms: ui.offer.terms,
    href: entry.href,
  };
}

/** The free plan's limits as bullets a paywall card can show. */
export function entitlementBullets(ui: UiStrings): string[] {
  const paid = tier("pro_monthly");
  return [
    ui.offer.bullets[0].replace(
      "{tracks}",
      paid && paid.tracksPerAudit ? paid.tracksPerAudit.toLocaleString("en-US") : "",
    ),
    ui.offer.bullets[1].replace(
      "{audio}",
      paid && paid.audioFilesPerAudit ? String(paid.audioFilesPerAudit) : "",
    ),
    ui.offer.bullets[2].replace(
      "{projects}",
      paid && paid.savedProjects ? String(paid.savedProjects) : "",
    ),
  ];
}

/** The footer's small print and the header's account area, both from config. */
export function footerNote(config: SiteConfig = siteConfig): string | null {
  return config.footerNote ?? null;
}

export function contactEmail(config: SiteConfig = siteConfig): string | null {
  return config.contactEmail ?? null;
}
