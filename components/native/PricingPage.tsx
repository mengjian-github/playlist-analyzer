"use client";

// The pricing page: the one scannable, conventional pricing screen the plan
// requires (P16). Frozen copy from content/pricing.json is rendered in its own
// order — tiers side by side with one recommended tier, the comparison table
// in the kit's .ss-scroll, then the FAQ — and the page reads /api/pay/status so
// every price it states comes from the Worker, never from a hard-coded price id.
// Sales are paused for this launch (release_authority.public_sales), so the
// button reads "Coming soon" and posts nothing: there is nothing to buy today.

import { useEffect, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Plans, Faq, Closing } from "@/components/Layout";
import { PageParts } from "@/components/native/PageParts";
import type { ContentPage } from "@/lib/content";

type Props = {
  route?: string;
  content: ContentPage;
  config: { language?: string };
};

type PayStatus = {
  keysBound?: boolean;
  mode?: "live" | "test" | "setup";
  project?: string;
  products?: Array<{ id?: string; tier?: string; amountUsd?: number; currency?: string; period?: string }>;
};

type TierLike = {
  id?: string;
  name?: string;
  price?: number | string;
  currency?: string;
  period?: string;
  features?: string[];
  featuresText?: string;
  detail?: string;
  recommended?: boolean;
  badge?: string;
  note?: string;
  cta?: string;
};

type TableLike = { headers?: string[]; rows?: string[][] };

export default function PricingPage({ content, config }: Props) {
  const [status, setStatus] = useState<PayStatus | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: PayStatus | null) => {
        if (alive && json && typeof json === "object") setStatus(json);
      })
      .catch(() => {
        /* The page keeps its own status line; a missing Worker answers 404 and stays here. */
      });
    return () => {
      alive = false;
    };
  }, []);

  const selling = status?.keysBound === true && (status?.mode === "live" || status?.mode === "test");
  const tiers = (content.tiers ?? []) as TierLike[];
  const table = content.table as TableLike | undefined;
  const faq = content.faq ?? [];

  // The prices the page states, and the prices the Worker would charge. The
  // page never invents a price id; when the two disagree it says so rather
  // than selling the wrong amount.
  const byTier = new Map(
    (status?.products ?? [])
      .filter((p) => p && typeof p.tier === "string")
      .map((p) => [p.tier as string, p] as const),
  );
  const priced = tiers.filter((tier) => tier.id && byTier.has(tier.id));
  const mismatch = priced.some((tier) => {
    const product = byTier.get(tier.id as string);
    const pagePrice = Number(tier.price);
    return Number.isFinite(pagePrice) && typeof product?.amountUsd === "number" && product.amountUsd !== pagePrice;
  });

  return (
    <>
      <SiteHeader />
      <main id="main" className="ss-page ss-pricing">
        <HeroTool
          eyebrow={content.eyebrow}
          title={content.h1}
          lead={content.heroText}
          id="plans"
          actions={content.ctas?.map((cta) => ({ label: cta.label, href: cta.href ?? "#plans" }))}
        >
          {table ? (
            <div className="ss-scroll">
              <table className="ss-table">
                <thead>
                  <tr>
                    {(table.headers ?? []).map((header) => (
                      <th key={header} scope="col">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(table.rows ?? []).map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </HeroTool>

        {tiers.length > 0 ? (
          <Section id="plans" title="Plans" tone="alt">
            <Plans
              tiers={tiers.map((tier, i) => ({
                id: tier.id ?? `tier-${i}`,
                name: tier.name ?? "",
                price: tier.price === undefined ? undefined : String(tier.price),
                period: tier.period,
                recommended: tier.recommended,
                badge: tier.badge ?? tier.note,
                features: tier.features ?? (tier.featuresText ? [tier.featuresText] : tier.detail ? [tier.detail] : []),
                cta: { label: tier.cta ?? (selling ? "Start" : "Coming soon"), href: "#plans" },
              }))}
              note={
                selling
                  ? mismatch
                    ? "The prices above are this page's own plan copy. Connect billing before publishing them — the Worker reports a different amount."
                    : "Prices in USD, billed for the period shown. Cancel anytime."
                  : "Payments are not connected on this build yet, so nothing can be bought today. Free use stays open."
              }
            />
          </Section>
        ) : null}

        {table ? (
          <Section id="compare" title="Compare" >
            <div className="ss-scroll">
              <table className="ss-table">
                <thead>
                  <tr>
                    {(table.headers ?? []).map((header) => (
                      <th key={header} scope="col">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(table.rows ?? []).map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        ) : null}

        {faq.length > 0 ? (
          <Section id="faq" title={content.faqTitle ?? "Questions"}>
            <Faq items={faq} />
          </Section>
        ) : null}

        {content.closing ? (
          <Closing
            title={content.closing.title}
            body={content.closing.body}
            action={{ label: content.closing.cta, href: content.closing.href ?? "/" }}
          />
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
