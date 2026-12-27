"use client";

// The pricing page's per-plan call to action. A paid plan's checkout link
// renders only while the Worker reports its payment keys bound (mode live or
// test); while the owner has not connected them the card shows the paused
// state and no checkout control exists (owner, 2026-12-27: 未配置时不启动收
// 款). The free card always links to the analyzer itself. Every string comes
// from lib/ui-strings.ts via the page.
import { useEffect, useState } from "react";

type PayStatus = { keysBound?: boolean; mode?: string };

let statusPromise: Promise<PayStatus | null> | null = null;
function loadStatus(): Promise<PayStatus | null> {
  statusPromise ??= fetch("/api/pay/status", { headers: { accept: "application/json" } })
    .then((response) => (response.ok ? (response.json() as Promise<PayStatus>) : null))
    .catch(() => null);
  return statusPromise;
}

export function PlanActions({ tier, label, pausedLabel, ctaHref }: {
  tier: string;
  label: string;
  pausedLabel: string;
  ctaHref?: string;
}) {
  const [status, setStatus] = useState<PayStatus | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadStatus().then((found) => {
      if (live) setStatus(found);
    });
    return () => {
      live = false;
    };
  }, []);

  if (tier === "free") {
    return (
      <a className="ss-btn ss-btn-secondary" href={ctaHref ?? "/"}>
        {label}
      </a>
    );
  }

  // Authorized open sales (site-config publicSalesAllowed): the checkout
  // anchor is in the page's HTML from the start; only once the Worker has
  // answered and reports no bound keys (or a mode other than live/test) does
  // the card switch to the paused state — after hydration, never before the
  // visitor can act (owner, 2026-12-27: 未配置时不启动收款).
  const selling =
    status === undefined
      ? true
      : status?.keysBound === true && (status.mode === "live" || status.mode === "test");
  if (!selling) {
    return (
      <span className="ss-plan-paused" aria-disabled="true">
        {pausedLabel}
      </span>
    );
  }
  return (
    <a
      className="ss-btn ss-btn-primary"
      href={`/api/pay/checkout?plan=${encodeURIComponent(tier)}`}
      data-shipsite-checkout=""
      data-product={tier}
      data-shipsite-cta=""
      data-shipsite-moment="page"
      data-shipsite-offer={tier}
    >
      {label}
    </a>
  );
}
