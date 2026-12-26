"use client";

// The pricing page: the one scannable, conventional pricing screen the plan
// requires (P16). Frozen copy from content/pricing.json is rendered in its own
// order — tiers side by side with one recommended tier, the comparison table
// in the kit's .ss-scroll, then the FAQ — and the page reads /api/pay/status so
// every price it states comes from the Worker, never from a hard-coded price id.
// Sales are on (requiresBilling / publicSalesAllowed in lib/site-config.json):
// paid tiers render their checkout links, and /api/pay/status closes a card
// only when this environment has no price for it (nothing to buy there today).

import { useEffect, useState, type ReactNode } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { inline as renderCopy, HeroTool, Section, Plans, Faq, Closing } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";

type Props = {
  route?: string;
  content: PageContent & { tiers?: TierLike[]; table?: TableLike; billing?: { monthly?: string; annual?: string }; h2?: string; lead?: string };
  config: { language?: string };
};

type PayStatus = {
  keysBound?: boolean;
  mode?: "live" | "test" | "setup";
  project?: string;
  products?: Record<string, string>;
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
  href?: string;
  offer?: string;
  checkout?: boolean;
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

  // Before the status arrives (static HTML, first paint) the page renders as
  // selling: both environments charge with bound keys, so the checkout links
  // stay real in the page's HTML. When the answer says otherwise the paid
  // buttons close again after hydration (and stay closed on every re-render).
  const selling = status === null ? true : status.keysBound === true && (status.mode === "live" || status.mode === "test");
  const tiers = (content.tiers ?? []) as TierLike[];
  const comparison = content.sections.find(s => s.id === "comparison");
  const plansSection = content.sections.find(s => s.id === "plans");
  const faqSection = content.sections.find(s => s.id === "faq");
  const table = content.table ?? (comparison?.table && { headers: comparison.table.columns, rows: comparison.table.rows.map(row => row.cells) });
  const faq = (content.faq ?? (faqSection?.items ?? []).map((item) => ({ question: item.title, answer: item.body }))) as FaqLike;

  // products maps each tier id to the price id checkout charges with
  // (owner-accounts.md). A tier with no price id in this environment cannot be
  // bought, so its button closes even while the page says selling.
  const byTier = status !== null && status.products && typeof status.products === "object" && !Array.isArray(status.products)
    ? (status.products as Record<string, string>)
    : null;
  const sold = (tier: TierLike) => selling && Boolean(tier.id) && (byTier === null || Boolean(byTier[tier.id as string]));

  // The card's one action: a paid tier checks out, the free tier goes to the
  // tool, and a tier that cannot be bought right now shows no link at all.
  const planAction = (tier: TierLike): ReactNode => {
    if (tier.checkout !== true) {
      return (
        <a className="ss-btn ss-btn-secondary" href={tier.href ?? "/analyze/"}>
          {tier.cta ?? "Start free"}
        </a>
      );
    }
    if (sold(tier) && tier.id) {
      return (
        <a
          className="ss-btn ss-btn-primary"
          href={`/api/pay/checkout?plan=${tier.id}`}
          data-shipsite-checkout
          data-product={tier.id}
          data-shipsite-cta
          data-shipsite-moment="page"
          data-shipsite-offer={tier.offer}
          rel="nofollow"
        >
          {tier.cta ?? "Start"}
        </a>
      );
    }
    return (
      <span className="ss-btn ss-btn-secondary" aria-disabled="true">
        Coming soon
      </span>
    );
  };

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
          <Section id="plans" title={plansSection?.title ?? "Plans"} band={true}>
            {plansSection?.body ? <p>{renderCopy(plansSection.body)}</p> : null}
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
                  billing={tier.period === "year" ? "year" : tier.period === "month" ? "month" : undefined}
                  action={planAction(tier)}
                />
              ))}
            </Plans>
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
          <Section id="faq" title={faqSection?.title ?? "FAQ"} band={true}>
            {faqSection?.body ? <p>{renderCopy(faqSection.body)}</p> : null}
            <Faq items={faq.map((item) => ({ question: item.question ?? "", answer: renderCopy(item.answer ?? "") }))} />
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
  billing,
  action,
}: {
  id: string;
  name: string;
  price?: string;
  period?: string;
  currency?: string;
  recommended: boolean;
  badge?: string;
  features: string[];
  billing?: "month" | "year";
  action: ReactNode;
}) {
  return (
    <div
      id={id}
      className={`ss-plan${recommended ? " ss-plan-recommended" : ""}`}
      data-tier={id}
      data-billing={billing}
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
      {action}
    </div>
  );
}
