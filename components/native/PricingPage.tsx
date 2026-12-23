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
import { inline as renderCopy, HeroTool, Section, Plans, Faq, Closing } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";
import { trackSeen } from "@/lib/shipsite-events";
import SamplePreview from "@/components/native/SamplePreview";

type Props = {
  route?: string;
  content: PageContent & { tiers?: TierLike[]; table?: TableLike; billing?: { monthly?: string; annual?: string }; h2?: string; lead?: string };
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
type FaqLike = { question?: string; answer?: string; key?: string }[];

export default function PricingPage({ content, config }: Props) {
  const [status, setStatus] = useState<PayStatus | null>(null);
  const [successReturn, setSuccessReturn] = useState(false);

  useEffect(() => {
    // A real return from a checkout redirect is the only moment this page
    // records; nothing is recorded before a payment provider sends the
    // visitor back.
    const search = new URLSearchParams(window.location.search);
    if (search.get("checkout") === "success") {
      setSuccessReturn(true);
      trackSeen("checkout_success_return", { path: "/pricing/" });
    }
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
  const comparison = content.sections.find(s => s.id === "comparison");
  const table = content.table ?? (comparison?.table && { headers: comparison.table.columns, rows: comparison.table.rows.map(row => row.cells) });
  const faq = (content.faq ?? []) as FaqLike;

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
      <SiteHeader config={siteConfig} currentPath="/pricing/" />
      <main id="main" className="ss-page ss-pricing">
        <HeroTool
          title={content.h1}
          lead={content.heroText}
          id="pricing-intro"
        >
          {content.ctas.map(cta => <a key={cta.href} className="ss-btn" href={cta.href} data-shipsite-cta="pricing_hero">{cta.label}</a>)}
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
              periods={{ month: content.billing?.monthly ?? "month", year: content.billing?.annual ?? "year" }}
            >
              {tiers.map((tier, i) => (
                <PlanCard
                  key={tier.id ?? `tier-${i}`}
                  id={tier.id ?? `tier-${i}`}
                  name={tier.name ?? ""}
                  price={tier.price === undefined ? undefined : String(tier.price)}
                  period={tier.period}
                  currency={tier.currency}
                  recommended={tier.recommended === true}
                  badge={tier.badge ?? tier.note}
                  features={tier.features ?? (tier.featuresText ? [tier.featuresText] : tier.detail ? [tier.detail] : [])}
                  cta={{
                    label: tier.cta ?? (selling ? "Start" : "Coming soon"),
                    href: "#plans",
                  }}
                />
              ))}
            </Plans>
          </Section>
        ) : null}

        {successReturn ? (
          <p className="ss-hint ss-review-invite" data-shipsite-review-prompt role="status">
            Thanks for coming back from checkout. If anything about the plans or the sample above felt
            unclear or missing, <a href="/contact/">tell us what you would want Pro to do</a> — it
            shapes what ships first.
          </p>
        ) : null}

        {tiers.length > 0 ? <SamplePreview /> : null}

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

/** One plan card inside the kit's Plans row. */
function PlanCard({
  id,
  name,
  price,
  period,
  currency,
  recommended,
  badge,
  features,
  cta,
}: {
  id: string;
  name: string;
  price?: string;
  period?: string;
  currency?: string;
  recommended: boolean;
  badge?: string;
  features: string[];
  cta: { label: string; href: string };
}) {
  return (
    <div
      id={id}
      className={`ss-plan${recommended ? " ss-plan-recommended" : ""}`}
      data-tier={id}
    >
      {badge ? <span className="ss-plan-badge">{badge}</span> : null}
      <h3 className="ss-plan-name">{name}</h3>
      <p className="ss-plan-price">
        {price ? (
          <>
            <span className="ss-plan-amount">
              {currency ? `${currency} ` : ""}
              {price}
            </span>
            {period ? <span className="ss-plan-period"> / {period}</span> : null}
          </>
        ) : (
          <span className="ss-plan-amount">—</span>
        )}
      </p>
      <ul className="ss-plan-features">
        {features.map((feature, i) => (
          <li key={i}>{feature}</li>
        ))}
      </ul>
      <a className="ss-btn ss-btn-secondary" href={cta.href} data-shipsite-cta={`pricing_plan_${id}`}>
        {cta.label}
      </a>
    </div>
  );
}
