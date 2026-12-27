// The pricing page: the frozen copy's sections in content order — plans
// (four cards side by side under the billing toggle), the comparison table,
// payments, the billing FAQ — each rendered once, with the kit Faq living
// inside the content's own faq section. Each paid plan's action is wired to
// its own checkout by PlanActions once the Worker reports its payment keys
// bound; the Manage / cancel subscription control sits under the cards, as
// the plans body promises.
import { Faq, PlanCard, Plans, Section, inline as renderCopy } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import { PlanActions } from "./PlanActions";

type Props = { route?: Route; content: PageContent; config: SiteConfig };

type ComparisonTable = {
  caption?: string;
  columns?: readonly string[];
  rows?: readonly { cells?: readonly string[]; recordKey?: string; observedAt?: string }[];
};
type SectionLike = {
  id?: string;
  title?: string;
  body?: string;
  items?: readonly { title: string; body: string }[];
  table?: ComparisonTable;
};

const QUOTAS = ["20,000 tracks per analysis", "100 audio files per session", "31 analyses per month"];

export default function PricingPage({ content, config }: Props) {
  const t = uiStringsFor(config?.language ?? "en");
  const sections = (content.sections ?? []) as readonly SectionLike[];
  const comparison = sections.find((section) => section.id === "comparison");
  const table = comparison?.table;
  const observedAt = table?.rows?.find((row) => row.observedAt)?.observedAt;
  const ctas = (content.ctas ?? []) as readonly { label: string; href?: string }[];
  const cta = ctas[0];
  const faq = (content.faq ?? []) as readonly { question?: string; answer?: string }[];
  const choose = (plan: string) => formatMessage(t.planChoose, { plan });

  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/pricing/" />
      <main id="main" className="ss-page ss-pricing">
        <header className="ss-hero">
          <div className="plm-hero">
            <h1 className="ss-h1">{content.h1}</h1>
            {content.heroText ? <p className="ss-lede">{renderCopy(content.heroText)}</p> : null}
          </div>
        </header>

        {sections.map((section, index) => {
          const band = index % 2 === 0;
          if (section.id === "plans") {
            const byName = (name: string) => section.items?.find((item) => item.title === name);
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                {section.body ? <p className="ss-prose">{renderCopy(section.body)}</p> : null}
                <Plans periods={{ month: t.planBillingMonthly, year: t.planBillingYearly }}>
                  <PlanCard
                    name={byName("Free")?.title ?? "Free"}
                    price="$0"
                    features={[
                      "The analyzer on the home page, no sign-up and nothing uploaded",
                      "For short sets and a first look at the tool",
                    ]}
                    action={
                      <PlanActions
                        tier="free"
                        label={cta?.label ?? "Open the analyzer"}
                        pausedLabel=""
                        ctaHref={cta?.href ?? "/"}
                      />
                    }
                  />
                  <PlanCard
                    name={<>{byName("Pro")?.title ?? "Pro"} <span className="ss-plan-rec">{t.planRec}</span></>}
                    price="$7"
                    period="a month"
                    featured
                    billing="month"
                    features={QUOTAS}
                    action={<PlanActions tier="pro" label={choose("Pro")} pausedLabel={t.planSalesPaused} />}
                  />
                  <PlanCard
                    name={byName("Pro yearly")?.title ?? "Pro yearly"}
                    price="$5.83"
                    period="a month"
                    terms={t.planYearlyTerms}
                    billing="year"
                    features={["Same limits as monthly Pro", ...QUOTAS]}
                    action={<PlanActions tier="pro-annual" label={choose("Pro yearly")} pausedLabel={t.planSalesPaused} />}
                  />
                  <PlanCard
                    name={byName("Lifetime")?.title ?? "Lifetime"}
                    price="$29"
                    period="once"
                    terms={t.planLifetimeTerms}
                    features={["Same limits as Pro", ...QUOTAS]}
                    action={<PlanActions tier="lifetime" label={choose("Lifetime")} pausedLabel={t.planSalesPaused} />}
                  />
                </Plans>
                <p className="ss-plan-manage">
                  <a href="/api/pay/portal" data-shipsite-billing-portal="">{t.planManage}</a>
                </p>
              </Section>
            );
          }
          if (section.id === "comparison") {
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                {section.body ? <p className="ss-prose">{renderCopy(section.body)}</p> : null}
                {table?.columns?.length ? (
                  <>
                    <div className="ss-scroll">
                      <table className="ss-table">
                        <caption>{table.caption}</caption>
                        <thead>
                          <tr>
                            {table.columns.map((column) => (
                              <th scope="col" key={column}>{column}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(table.rows ?? []).map((row) => (
                            <tr key={row.recordKey ?? row.cells?.[0]}>
                              {(row.cells ?? []).map((cell, cellIndex) =>
                                cellIndex === 0 ? (
                                  <th scope="row" key={cellIndex}>{cell}</th>
                                ) : (
                                  <td key={cellIndex}>{cell}</td>
                                ),
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {observedAt ? (
                      <p className="ss-table-note">
                        {t.planTableChecked} <time dateTime={observedAt}>{observedAt}</time>
                      </p>
                    ) : null}
                  </>
                ) : null}
              </Section>
            );
          }
          if (section.id === "faq") {
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                {section.body ? <p className="ss-prose">{renderCopy(section.body)}</p> : null}
                <Faq
                  items={faq.map((item) => ({
                    question: item.question ?? "",
                    answer: renderCopy(item.answer ?? ""),
                  }))}
                />
              </Section>
            );
          }
          return (
            <Section key={section.id ?? index} id={section.id} title={section.title} band={band}>
              {section.body ? <p className="ss-prose">{renderCopy(section.body)}</p> : null}
            </Section>
          );
        })}
      </main>
      <SiteFooter />
    </>
  );
}
