// The methodology guide: the copy agent's frozen words from
// content/methodology.json, rendered in the same family as the other content
// pages (header, hero, reading sections, FAQ, related pages, footer — see
// AboutPage). Every word comes from the content file; this file only places
// its sections. A body block that carries its own line breaks (the worked
// example's pasted CSV) renders as the site's mono sample block, the same one
// the analyzer's worked example uses.

import { siteConfig } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points } from "@/components/Layout";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

export type MethodologyPageProps = {
  route?: Route;
  content: PageContent;
  config: SiteConfig;
};

export function MethodologyPage({ content }: MethodologyPageProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const ctas = content.ctas ?? [];
  const faqSection = sections.find((section) => section.id === "faq");

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="ss-page ss-legal">
        <HeroTool title={content.h1} lead={content.heroText} id="methodology">
          {ctas.length > 0 && (
            <div className="ss-hero-actions">
              {ctas.map((cta) => (
                <a
                  key={cta.label}
                  className={`ss-btn ${cta.primary ? "ss-btn-primary" : "ss-btn-secondary"}`}
                  href={cta.href ?? "/analyze/"}
                >
                  {cta.label}
                </a>
              ))}
            </div>
          )}
        </HeroTool>
        {sections
          .filter((section) => section.id !== "faq")
          .map((section, i) => (
            <Section
              key={section.id ?? section.title ?? i}
              id={section.id}
              title={section.title}
              band={i % 2 === 1}
            >
              <Body text={section.body ?? ""} />
              {section.items && section.items.length > 0 && (
                <Points
                  items={section.items.map((item) => ({
                    title: item.title,
                    text: item.body,
                  }))}
                />
              )}
              {section.steps && section.steps.length > 0 && (
                <ol className="ss-steps">
                  {section.steps.map((step, j) => (
                    <li key={j}>
                      <strong>{step.title}</strong> {renderCopy(step.body)}
                    </li>
                  ))}
                </ol>
              )}
              <SectionTable section={section} />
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
        {/* Where a reader of this page goes next: back to the analyzer itself. */}
        <section className="ss-section ss-related" aria-label="Related pages">
          <h2 className="ss-h2">Related pages</h2>
          <ul className="ss-list">
            <li>
              <a href="/analyze/">
                {siteConfig.routes.find((route) => route.path === "/analyze/")?.navLabel ??
                  "Analyze a playlist"}
              </a>{" "}
              — {siteConfig.routes.find((route) => route.path === "/analyze/")?.description}
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

/** A section's own comparison table (the copy file's columns and rows), in
 * the kit's scrolling table wrapper so it never overflows a narrow screen. */
function SectionTable({ section }: { section: unknown }) {
  const table = (section as { table?: { columns?: string[]; rows?: Array<string[] | { cells: string[] }> } }).table;
  if (!table?.columns?.length || !table.rows?.length) return null;
  return (
    <div className="ss-scroll">
      <table className="ss-table">
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => {
            const cells = Array.isArray(row) ? row : row.cells;
            return (
              <tr key={i}>
                {cells.map((cell, j) => (
                  <td key={j}>{renderCopy(cell)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A body string renders as prose paragraphs (a paragraph per blank-line
 * block, its links live); a block that carries its own line breaks — the
 * worked example's pasted CSV — keeps them, as the site's mono sample block. */
function Body({ text }: { text: string }) {
  if (!text) return null;
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, i) =>
          block.includes("\n") ? (
            <pre key={i} className="plm-code">
              {block}
            </pre>
          ) : (
            <p key={i} className="ss-prose">
              {renderCopy(block)}
            </p>
          ),
        )}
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

export default MethodologyPage;
