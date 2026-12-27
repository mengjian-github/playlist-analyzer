// The pricing contract's numbers in one place: what the free plan gives, what each paid tier sells,
// and the entry offer every paywall moment leads with. content/pricing.json and the Worker's
// PLAN_LIMITS (worker.mjs) carry the same numbers; change all three together.

import type { PaywallOffer } from "@/components/Paywall";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

export type PlanTierId = "free" | "pro" | "pro-annual" | "lifetime";

export type PlanTier = {
  id: PlanTierId;
  name: string;
  priceUsd: number;
  period: "month" | "year" | "once" | "free";
  tracksPerAudit: number;
  audioFilesPerAudit: number;
  audioMbPerAudit: number;
  analysesPerMonth: number | null;
};

/** The contract (owner, 2026-12): free-first launch, 1,000 tracks / 10 audio files, 4 analyses a month. */
export const pricingContract = {
  free: {
    tracks: 1_000,
    audioFiles: 10,
    audioMb: 200,
    analysesPerMonth: 4,
  },
  tiers: [
    {
      id: "pro",
      name: "Pro",
      priceUsd: 7,
      period: "month",
      tracksPerAudit: 20_000,
      audioFilesPerAudit: 100,
      audioMbPerAudit: 2_000,
      analysesPerMonth: 31,
    },
    {
      id: "pro-annual",
      name: "Pro annual",
      priceUsd: 70,
      period: "year",
      tracksPerAudit: 20_000,
      audioFilesPerAudit: 100,
      audioMbPerAudit: 2_000,
      analysesPerMonth: 31,
    },
    {
      id: "lifetime",
      name: "Lifetime",
      priceUsd: 29,
      period: "once",
      tracksPerAudit: 20_000,
      audioFilesPerAudit: 100,
      audioMbPerAudit: 2_000,
      analysesPerMonth: null,
    },
  ] as PlanTier[],
  entry: {
    id: "pro",
    tierId: "pro" as PlanTierId,
    href: "/api/pay/checkout?plan=pro",
  },
};

/** The paid tier's allowances, for the limit cards' paid side. */
export const PAID = { tracks: 20_000, audioFiles: 100 };

const count = (value: number) => new Intl.NumberFormat("en-US").format(value);

/** The entry offer with its words from the strings and its href from the contract. */
export function entryOffer(ui: UiStrings): PaywallOffer {
  return {
    id: pricingContract.entry.id,
    tierId: pricingContract.entry.tierId,
    button: ui.offer.button,
    terms: ui.offer.terms,
    href: pricingContract.entry.href,
  };
}

/** The paid plan's entitlement bullets, with the contract's {tracks} and {audio} slots filled. */
export function entitlementBullets(ui: UiStrings): string[] {
  return ui.offer.bullets.map((line) =>
    formatMessage(line, { tracks: count(PAID.tracks), audio: count(PAID.audioFiles) }),
  );
}
