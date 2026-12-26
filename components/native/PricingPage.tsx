"use client";

// The pricing page: the one scannable, conventional pricing screen the plan
// requires (P16). Frozen copy from content/pricing.json is rendered in its own
// order — tiers side by side with one recommended tier, the comparison table
// in the kit's .ss-scroll, then the FAQ. Every paid tier carries its
// own checkout link in the HTML (/api/pay/checkout?plan=<tier id>); the Worker
// enforces key readiness server-side, so the link can stand in the page.

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { inline as renderCopy, HeroTool, Section, Plans, Faq, Closing } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";

type Props = {
  route?: string;
  content: PageContent & { tiers?: TierLike[]; table?: TableLike; billing?: { monthly?: string; annual?: string }; h2?: string; lead?: string };
  config: { language?: string };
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
  featured?: boolean;
  badge?: string;
  note?: string;
  terms?: string;
  cta?: string;
  href?: string;
  billing?: string;
  checkout?: string;
};

type TableLike = { headers?: string[]; rows?: string[][] };
type FaqLike = { question?: string; answer?: string; key?: string }[];

export default function PricingPage({ content, config }: Props) {
  const tiers = (content.tiers ?? []) as TierLike[];
  const comparison = content.sections.find(s => s.id === "comparison");
  const table = content.table ?? (comparison?.table && { headers: comparison.table.columns, rows: comparison.table.rows.map(row => row.cells) });
  const faq = (content.faq ?? []) as FaqLike;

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
                  recommended={tier.recommended === true || tier.featured === true}
                  badge={tier.badge ?? tier.note ?? tier.terms}
                  features={tier.features ?? (tier.featuresText ? [tier.featuresText] : tier.detail ? [tier.detail] : [])}
                  cta={{
                    label: tier.cta ?? (tier.checkout ? "Go Pro" : "Start your audit"),
                    href: tier.checkout
                      ? `/api/pay/checkout?plan=${tier.checkout}`
                      : tier.href ?? "#plans",
                    checkout: tier.checkout,
                  }}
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
  cta: { label: string; href: string; checkout?: string };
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
      {cta.checkout ? (
        <a className="ss-btn ss-btn-secondary" href={cta.href} data-shipsite-checkout data-product={cta.checkout}>
          {cta.label}
        </a>
      ) : (
        <a className="ss-btn ss-btn-secondary" href={cta.href}>
          {cta.label}
        </a>
      )}
    </div>
  );
}
