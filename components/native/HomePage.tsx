"use client";

// The home page's first screen: one headline line, then the tool itself.
// The approved comp's markup, ported to this site's components and copy.

import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { useEffect, useState } from "react";
import { uiStringsFor } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points } from "@/components/Layout";
import PlaylistAudit from "./PlaylistAudit";

type Props = {
  route?: Route;
  content: PageContent;
  config?: SiteConfig;
};

type TableLike = { headers?: string[]; rows?: string[][] };

export default function HomePage({ content, config }: Props) {
  const t: UiStrings = uiStringsFor(config?.language || "en");

  return (
    <>
      <SiteHeader config={config as never} />
      <main id="main" className="ss-page ss-home">
        <SignInSoonNotice t={t} />
        <section className="ss-hero" aria-labelledby="home-title">
          <div className="plm-hero">
            <h1 id="home-title" className="ss-h1">{content.h1}</h1>
            {content.heroText && <p className="ss-lede">{renderCopy(content.heroText)}</p>}
            <div>
              <PlaylistAudit t={t} />
            </div>
          </div>
        </section>

        {content.workedExample && <WorkedExample example={content.workedExample} />}

        {content.sections.map((section) => {
          const table = section.table as TableLike | undefined;
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body && <p>{renderCopy(section.body)}</p>}
              {section.items && section.items.length > 0 && (
                <Points
                  items={section.items.map((item, i) => ({
                    key: String(i),
                    title: item.title,
                    text: renderCopy(item.body ?? ""),
                  }))}
                />
              )}
              {section.steps && section.steps.length > 0 && (
                <ol>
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
            </Section>
          );
        })}

        {content.faq && content.faq.length > 0 && (
          <Section id="questions" title="Questions">
            <dl className="ss-faq-list">
              {content.faq.map((raw, i) => {
                const item = raw as { question?: string; answer?: string };
                return (
                  <div key={i} className="ss-faq-item">
                    <dt>{item.question ?? ""}</dt>
                    <dd>{renderCopy(item.answer ?? "")}</dd>
                  </div>
                );
              })}
            </dl>
          </Section>
        )}

        {content.ctas && content.ctas.length > 0 && (
          <section className="ss-section plm-ctas" aria-label={content.ctas.map((cta) => cta.label).join(", ")}>
            <div className="ss-container">
              <div className="plm-ctas-row">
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
        )}
      </main>
      <SiteFooter />
    </>
  );
}


/** The plain-words landing for /api/auth/google/start's redirect while the
 * sign-in broker is not bound: one quiet line above the tool, read from the
 * URL on the client so it works on the static export. Never blocks the tool. */
function SignInSoonNotice({ t }: { t: UiStrings }) {
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    setSoon(new URLSearchParams(window.location.search).get("signin") === "soon");
  }, []);
  if (!soon) return null;
  return (
    <div className="ss-container">
      <p className="ss-hint" role="status" data-sign-in-soon="">
        {t.signInSoonNotice}{" "}
        <a href="/" data-prose-link="">{t.signInSoonBack}</a>
      </p>
    </div>
  );
}

/** The homepage's worked example: pasted CSV, the audit's real output for it, the escaping reference, the error boundaries. */
function WorkedExample({ example }: { example: NonNullable<PageContent["workedExample"]> }) {
  return (
    <div data-shipsite-sample="">
      <Section id="worked-example" title={example.title} lead={example.lead} band>
      <h3>{example.inputLabel}</h3>
      <div className="ss-scroll">
        <pre className="plm-code">
          <code>{example.csv}</code>
        </pre>
      </div>
      <h3>{example.outputLabel}</h3>
      <table className="ss-table">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">What the audit reports</th>
          </tr>
        </thead>
        <tbody>
          {example.output.map((row) => (
            <tr key={row.field}>
              <th scope="row">{row.field}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>{example.escapingTitle}</h3>
      <table className="ss-table">
        <thead>
          <tr>
            <th scope="col">Case</th>
            <th scope="col">You type</th>
            <th scope="col">The file stores</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {example.escaping.map((row) => (
            <tr key={row.case}>
              <th scope="row">{row.case}</th>
              <td>
                <code>{row.before}</code>
              </td>
              <td>
                <code>{row.after}</code>
              </td>
              <td>{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>{example.errorsTitle}</h3>
      <ul>
        {example.errors.map((line) => (
          <li key={line.slice(0, 24)}>{line}</li>
        ))}
      </ul>
      </Section>
    </div>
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
