"use client";

// The home page's first screen: one headline line, then the tool itself.
// The approved comp's markup, ported to this site's components and copy.

import type { PageContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PlaylistAudit from "./PlaylistAudit";

type Props = {
  route?: string;
  content: PageContent;
  config?: { language?: string };
};

type TableLike = { headers?: string[]; rows?: string[][] };
type FaqLike = { question?: string; answer?: string; title?: string; body?: string };

export default function HomePage({ content, config }: Props) {
  const t: UiStrings = uiStringsFor(config?.language || "en");

  return (
    <>
      <SiteHeader config={config as never} />
      <main id="main" className="ss-page ss-home">
        <section className="ss-hero" aria-labelledby="home-title">
          <div className="plm-hero">
            <h1 id="home-title" className="ss-h1">{content.h1}</h1>
            {content.heroText && <p className="ss-lede">{renderCopy(content.heroText)}</p>}
            <div id="audit-tool">
              <PlaylistAudit t={t} />
            </div>
          </div>
        </section>

        {content.sections.map((section) => {
          const table = section.table as TableLike | undefined;
          return (
            <section key={section.id} id={section.id} className="ss-section">
              <div className="plm-prose">
                <h2 className="ss-h2">{section.title}</h2>
                {section.body && <p className="ss-body">{renderCopy(section.body)}</p>}
                {section.items && section.items.length > 0 && (
                  <ul className="ss-list">
                    {section.items.map((item, i) => (
                      <li key={i}>
                        {item.title && <strong>{item.title}</strong>}
                        {item.title && item.body ? " " : ""}
                        {renderCopy(item.body ?? "")}
                      </li>
                    ))}
                  </ul>
                )}
                {section.steps && section.steps.length > 0 && (
                  <ol className="ss-steps">
                    {section.steps.map((step, i) => (
                      <li key={i}>
                        {step.title && <strong>{step.title}</strong>}
                        {step.title && step.body ? " " : ""}
                        {step.body ?? ""}
                      </li>
                    ))}
                  </ol>
                )}
                {table && table.headers && table.rows && (
                  <div className="ss-scroll">
                    <table className="ss-table">
                      <thead>
                        <tr>
                          {table.headers.map((h, i) => (
                            <th key={i} scope="col">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.rows.map((row, i) => (
                          <tr key={i}>
                            {row.map((cell, j) => (
                              <td key={j}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          );
        })}

        {content.faq && content.faq.length > 0 && (
          <section className="ss-section plm-faq" aria-labelledby="faq-title">
            <div className="plm-prose">
              <h2 id="faq-title" className="ss-h2">Questions</h2>
              <dl className="ss-faq-list">
                {content.faq.map((raw, i) => {
                  const item = raw as FaqLike;
                  const q = item.question ?? item.title ?? "";
                  const a = item.answer ?? item.body ?? "";
                  return (
                    <div key={i} className="ss-faq-item">
                      <dt>{q}</dt>
                      <dd>{renderCopy(a)}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </section>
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
