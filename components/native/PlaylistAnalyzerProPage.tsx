"use client";

// The Playlist Analyzer Pro feature page: content/playlist-analyzer-pro.json's
// words placed around the analyzer itself, so every figure on the page is the
// tool's own output. The layout is the shared one (the tool-first hero the
// analyzer page uses, then reading sections); nothing here adds a rule of its own.

import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, inline } from "@/components/Layout";
import PlaylistAudit from "./PlaylistAudit";

type Props = {
  route?: Route;
  content: PageContent;
  config?: SiteConfig;
};

type ContentTable = {
  caption?: string;
  columns?: string[];
  rows?: Array<{ cells?: string[] }>;
};

export default function PlaylistAnalyzerProPage({ content, config }: Props) {
  const t: UiStrings = uiStringsFor(config?.language || "en");

  return (
    <>
      <SiteHeader config={config as never} />
      <main id="main" className="ss-page ss-analyze">
        <section className="ss-hero" id="pro-analyzer" aria-labelledby="pro-analyzer-title">
          <div className="plm-hero">
            <h1 id="pro-analyzer-title" className="ss-h1">{content.h1}</h1>
            {content.heroText ? <p className="ss-lede">{inline(content.heroText)}</p> : null}
            <div>
              <PlaylistAudit t={t} />
            </div>
          </div>
        </section>

        {content.sections.map((section) => {
          const table = section.table as ContentTable | undefined;
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body ? <p className="ss-prose">{inline(section.body)}</p> : null}
              {table?.columns && table.rows ? (
                <table className="ss-table">
                  {table.caption ? <caption>{table.caption}</caption> : null}
                  <thead>
                    <tr>
                      {table.columns.map((column, i) => (
                        <th key={i} scope="col">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, i) => (
                      <tr key={i}>
                        {(row.cells ?? []).map((cell, j) => (
                          <td key={j}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {section.steps && section.steps.length > 0 ? (
                <Points
                  ordered
                  items={section.steps.map((step, i) => ({
                    key: String(i),
                    title: step.title,
                    text: inline(step.body ?? ""),
                  }))}
                />
              ) : null}
              {section.items && section.items.length > 0 ? (
                <Points
                  items={section.items.map((item, i) => ({
                    key: String(i),
                    title: item.title,
                    text: inline(item.body ?? ""),
                  }))}
                />
              ) : null}
            </Section>
          );
        })}

        {content.ctas && content.ctas.length > 0 ? (
          <section className="ss-section" aria-label={content.ctas.map((cta) => cta.label).join(", ")}>
            <div className="ss-container">
              <div className="ss-closing-action">
                {content.ctas.map((cta) => (
                  <a
                    key={cta.label}
                    className={`ss-btn ${cta.primary ? "ss-btn-primary" : "ss-btn-secondary"}`}
                    href={cta.href}
                  >
                    {cta.label}
                  </a>
                ))}
              </div>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </>
  );
}
