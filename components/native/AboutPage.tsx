// The About page: the copy agent's frozen words from content/about.json,
// rendered in the same family as the other content pages (header, hero,
// reading sections, FAQ, closing, footer — see LegalPage). Every word of
// the page comes from the content file; this file only places its sections.

import { siteConfig } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Closing } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { ContentSection } from "@/components/native/PageParts";

export type AboutPageProps = {
  route?: Route;
  content: PageContent;
  config: SiteConfig;
};

export function AboutPage({ content }: AboutPageProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const faqSection = sections.find((section) => section.id === "faq");

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="ss-page ss-legal">
        <HeroTool title={content.h1} lead={content.heroText} id="about">{null}</HeroTool>
        {sections
          .filter((section) => section.id !== "faq")
          .map((section, i) => (
            <Section
              key={section.id ?? section.title ?? i}
              id={section.id}
              title={section.title}
              band={i % 2 === 1}
            >
              <ContentSection section={section} />
            </Section>
          ))}
        {(faqSection?.title || faq.length > 0) && (
          <Section
            id={faqSection?.id ?? "faq"}
            title={faqSection?.title}
            band={sections.filter((s) => s.id !== "faq").length % 2 === 0}
          >
            {faq.length > 0 && (
              <dl className="ss-faq">
                {faq.map((item) => (
                  <div key={item.question} className="ss-faq-item">
                    <dt>{item.question}</dt>
                    <dd>{renderCopy(item.answer)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Section>
        )}
        {/* Related pages: the two places a reader of this page goes next.
            Labels reuse the copy files' own phrases; hrefs are real routes. */}
        <nav className="ss-section ss-related" aria-label="Related pages">
          <h2 className="ss-h2">Related pages</h2>
          <ul className="ss-list">
            <li>
              <a href="/analyze/">{content.ctas?.[1]?.label ?? "Analyze a Spotify export"}</a> —{" "}
              {siteConfig.routes.find((route) => route.path === "/analyze/")?.description}
            </li>
            <li>
              <a href="/refund/">Refund and cancellation</a> —{" "}
              {siteConfig.routes.find((route) => route.path === "/refund/")?.description}
            </li>
          </ul>
        </nav>
        <Closing
          title={faq[0]?.question ?? content.h1}
          line={faq[0]?.answer}
          action={null}
        />
      </main>
      <SiteFooter />
    </>
  );
}

function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return (
        <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">
          {label}
        </a>
      );
    }
    return (
      <a key={index} href={href} data-prose-link="">
        {label}
      </a>
    );
  });
}

export default AboutPage;
