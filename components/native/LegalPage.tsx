// The legal and copy-only pages: the frozen page copy from content/*.json,
// rendered in the composition order each page declares
// (lib/site-config.json → routeCompositions). Every word comes from the copy
// file; this file only places the sections in their order. Used by Privacy,
// Terms, Cookies and Refund — four routes with the same legal composition
// (hero, reading sections, FAQ, closing).

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Closing } from "@/components/Layout";
import { PageParts } from "@/components/native/PageParts";
import type { ContentPage } from "@/lib/content";

export type LegalPageProps = {
  route?: string;
  content: ContentPage;
  config: { language?: string };
};

/** The page body: header, hero, sections, FAQ, closing, footer. */
export function LegalPage({ content }: LegalPageProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const faqSection = sections.find((section) => section.id === "faq");

  return (
    <>
      <SiteHeader />
      <main id="main" className="ss-page ss-legal">
        <HeroTool eyebrow={content.eyebrow} title={content.h1} lead={content.heroText} id="document" />
        {sections
          .filter((section) => section.id !== "faq")
          .map((section, i) => (
            <Section
              key={section.id ?? section.title ?? i}
              id={section.id}
              title={section.title}
              tone={i % 2 === 1 ? "alt" : undefined}
            >
              <PageParts sections={sections} only={section.id ?? section.title ?? ""} />
            </Section>
          ))}
        {(faqSection?.title || faq.length > 0) && (
          <Section id={faqSection?.id ?? "faq"} title={faqSection?.title} tone={sections.filter((s) => s.id !== "faq").length % 2 === 1 ? "alt" : undefined}>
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
        {content.closing?.title && (
          <Closing
            title={content.closing.title}
            body={content.closing.body}
            action={content.closing.cta ? { label: content.closing.cta, href: content.closing.href ?? "/" } : undefined}
          />
        )}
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
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
