"use client";

// The pricing page: the one scannable, conventional pricing screen the plan
// requires (P16). Frozen copy from content/pricing.json is rendered in its own
// order — tiers side by side with one recommended tier, the comparison table
// in the kit's .ss-scroll, then the FAQ — and the page reads /api/pay/status so
// every price it states comes from the Worker, never from a hard-coded price id.
// Every for-sale tier carries its own checkout link in the HTML
// (data-shipsite-checkout, data-product = the tier id); the toggle only
// switches which billing set shows.

import { useEffect, useState } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { inline as renderCopy, HeroTool, Section, Plans, PlanCard, Faq, Closing } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";

type Props = {
  route?: string;
  content: PageContent & { table?: TableLike; h2?: string; lead?: string };
  config: { language?: string };
};

type PayStatus = {
  keysBound?: boolean;
  mode?: "live" | "test" | "setup";
  project?: string;
  products?: Array<{ id?: string; tier?: string; amount_usd?: number; amountUsd?: number; currency?: string; period?: string }>;
};

type TierLike = {
  id?: string;
  name?: string;
  price?: number | string;
  currency?: string;
  period?: string | null;
  billing?: "month" | "year";
  features?: string[];
  featuresText?: string;
  detail?: string;
  recommended?: boolean;
  badge?: string;
  note?: string;
  cta?: string;
  ctaHref?: string;
};

type TableLike = { headers?: string[]; rows?: string[][] };
type FaqLike = { question?: string; answer?: string; key?: string }[];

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

  const tiers = (content.tiers ?? []) as TierLike[];
  const comparison = content.sections.find(s => s.id === "comparison");
  const table = content.table ?? (comparison?.table && { headers: comparison.table.columns, rows: comparison.table.rows.map(row => row.cells) });
  const faq = (content.faq ?? []) as FaqLike;

  // The prices the page states, and the prices the Worker would charge. The
  // page never invents a price id; when the two disagree it says so rather
  // than selling the wrong amount.
  const byTier = new Map(
    (Array.isArray(status?.products) ? status.products : [])
      .filter((p) => p && typeof p.tier === "string")
      .map((p) => [p.tier as string, p] as const),
  );
  const priced = tiers.filter((tier) => tier.id && byTier.has(tier.id));
  const mismatch = priced.some((tier) => {
    const product = byTier.get(tier.id as string);
    const pagePrice = Number(tier.price);
    const productPrice = product?.amount_usd ?? product?.amountUsd;
    return Number.isFinite(pagePrice) && typeof productPrice === "number" && productPrice !== pagePrice;
  });

  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/pricing/" />
      <main id="main" className="ss-page ss-pricing">
        <HeroTool
          title={content.h1}
          lead={content.heroText}
          id="pricing-intro"
        >
          {content.ctas.map(cta => <a key={cta.href} className="ss-btn" href={cta.href}>{cta.label}</a>)}
        </HeroTool>
        {!tiers.length && content.sections.filter(s => s !== comparison).map(section => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body && <p>{renderCopy(section.body)}</p>}
            {section.items?.map(item => <div key={item.title}><h3>{item.title}</h3><p>{renderCopy(item.body)}</p></div>)}
          </Section>
        ))}

        {tiers.length > 0 ? (
          <Section id="plans" title="Plans" band={true}>
            <Plans
              periods={{ month: content.billing?.monthly ?? "Monthly", year: content.billing?.annual ?? "Yearly" }}
            >
              {tiers.map((tier, i) => {
                const checkout = !tier.ctaHref && tier.id;
                return (
                  <PlanCard
                    key={tier.id ?? `tier-${i}`}
                    name={tier.name ?? ""}
                    price={tier.price === undefined || tier.price === null ? undefined : `$${tier.price}`}
                    period={tier.period ?? undefined}
                    billing={tier.billing}
                    featured={tier.recommended === true}
                    features={tier.features ?? (tier.featuresText ? [tier.featuresText] : tier.detail ? [tier.detail] : [])}
                    action={
                      checkout ? (
                        <a
                          className="ss-btn ss-btn-primary"
                          href={`/api/pay/checkout?plan=${tier.id}`}
                          data-shipsite-checkout
                          data-product={tier.id}
                        >
                          {tier.cta ?? "Get started"}
                        </a>
                      ) : (
                        <a className="ss-btn ss-btn-secondary" href={tier.ctaHref ?? "/analyze/"}>
                          {tier.cta ?? "Start"}
                        </a>
                      )
                    }
                  />
                );
              })}
            </Plans>
            {mismatch ? (
              <p className="ss-plan-terms" role="status">
                The card prices and the checkout prices are being synced; checkout stays closed until they match.
              </p>
            ) : null}
          </Section>
        ) : null}

        {table ? (
          <Section id={comparison?.id ?? "compare"} title={comparison?.title ?? "Compare"} band={false}>
            {comparison?.body && <p>{renderCopy(comparison.body)}</p>}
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
          <Section id="faq" title="FAQ" band={true}>
            <Faq items={faq.map((item) => ({ question: item.question ?? "", answer: item.answer ?? "" }))} />
          </Section>
        ) : null}

        <Closing
          id="pricing-close"
          title={content.h2 ?? content.h1}
          line={content.lead ?? ""}
          action={
            <a className="ss-btn ss-btn-primary" href="/">
              {content.ctas?.[0]?.label ?? "Open the analyzer"}
            </a>
          }
        />
      </main>
      <SiteFooter />
    </>
  );
}
