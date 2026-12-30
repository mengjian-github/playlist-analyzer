"use client";

// The home page: the audit tool is the first screen — one compact title line,
// the white workbench on the magenta stage, and the approved intro right under
// the tool. Below it the frozen copy's sections run in their own order; the
// worked example shows the real sample input beside the engine's own output,
// and the page ends back at the tool with the tool's verb.

import { useMemo } from "react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Faq } from "@/components/Layout";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import PlaylistAudit, { SAMPLE_CSV } from "./PlaylistAudit";
import { ContentSection, renderCopy } from "./PageParts";
import { uiStringsFor } from "@/lib/ui-strings";
import { auditCsv, formatDuration } from "@/lib/audit";

export type HomePageProps = {
  route?: Route;
  content: PageContent;
  config: SiteConfig;
};

export function HomePage({ content }: HomePageProps) {
  const ui = uiStringsFor("en");
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  // The worked example's output is the engine's own reading of the sample, not
  // a hand-typed figure, so it can never drift from what the tool reports.
  const sample = useMemo(() => auditCsv(SAMPLE_CSV, "six-track-sample.csv"), []);

  const trySample = () => {
    window.dispatchEvent(new CustomEvent("plm:try-sample"));
  };

  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/" />
      <main id="main" className="ss-page ss-home">
        <HeroTool title={content.h1} intro={content.heroText} id="audit">
          <PlaylistAudit t={ui} language="en" />
        </HeroTool>

        {/* The approved first-screen calls to action, as quiet links under the tool. */}
        {content.ctas && content.ctas.length > 0 && (
          <nav className="plm-hero-links" aria-label="Next steps">
            {content.ctas.map((cta) => (
              <a key={cta.href + cta.label} className="ss-btn ss-btn-link" href={cta.href}>
                {cta.label}
              </a>
            ))}
          </nav>
        )}

        {sections.map((section, i) => {
          const band = i % 2 === 1;
          if (section.id === "faq") {
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                <Faq items={faq} />
              </Section>
            );
          }
          if (section.id === "audit-now") {
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                {section.body ? <p className="ss-lede">{renderCopy(section.body)}</p> : null}
                <a className="ss-btn ss-btn-primary" href="#tool">{ui.toolRun}</a>
              </Section>
            );
          }
          if (section.id === "worked-example") {
            return (
              <Section key={section.id} id={section.id} title={section.title} band={band}>
                <div className="plm-prose">
                  {section.body ? <p>{renderCopy(section.body)}</p> : null}
                  {section.steps && section.steps.length > 0 && (
                    <ol className="ss-steps">
                      {section.steps.map((s) => (
                        <li key={s.title}><strong>{s.title}</strong> {renderCopy(s.body)}</li>
                      ))}
                    </ol>
                  )}
                </div>
                <figure className="plm-sample" data-shipsite-sample>
                  <figcaption>{ui.toolSample} · six-track-sample.csv</figcaption>
                  <pre className="plm-sample-input">{SAMPLE_CSV}</pre>
                  <dl className="plm-sample-output">
                    <div><dt>{ui.summaryTracks}</dt><dd>{sample.rows.length}</dd></div>
                    <div><dt>{ui.toolTotal}</dt><dd>{formatDuration(sample.totalKnownSeconds)}</dd></div>
                    <div><dt>{ui.toolDuplicates}</dt><dd>{sample.duplicates.length}</dd></div>
                    <div><dt>{ui.summaryMissing}</dt><dd>{sample.missingDurationCount}</dd></div>
                  </dl>
                  <button type="button" className="ss-btn ss-btn-quiet" onClick={trySample}>
                    {ui.sampleTryButton}
                  </button>
                </figure>
              </Section>
            );
          }
          return (
            <Section
              key={section.id ?? section.title ?? i}
              id={section.id}
              title={section.title}
              band={band}
            >
              <div className="plm-prose">
                <ContentSection section={section} />
                {section.steps && section.steps.length > 0 && (
                  <ol className="ss-steps">
                    {section.steps.map((s) => (
                      <li key={s.title}><strong>{s.title}</strong> {renderCopy(s.body)}</li>
                    ))}
                  </ol>
                )}
              </div>
            </Section>
          );
        })}
      </main>
      <SiteFooter />
    </>
  );
}

export default HomePage;