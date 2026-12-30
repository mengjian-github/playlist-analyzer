import type { ReactNode } from "react";
import type { PageContent } from "@/lib/content";
import { SiteChrome } from "@/components/site/SiteChrome";

// One page body for the site's interior pages: the frozen copy's heading and
// lead, then the blocks the page's own composition names, in order. The site's
// chrome (header, footer) wraps it, so every page carries the same shell.

type SectionBlock = {
  id?: string;
  title?: string;
  body?: string;
  items?: Array<{ title: string; body: string }> | string[];
  steps?: PageSection["steps"];
};

export function PageChrome({ title, lead, children }: { title?: string; lead?: string; children: ReactNode }) {
  return (
    <SiteChrome>
      <main id="main" className="ss-page">
        {title ? <h1 className="ss-h1">{title}</h1> : null}
        {lead ? <p className="ss-lede">{lead}</p> : null}
        {children}
      </main>
    </SiteChrome>
  );
}

function BlockSection({ block, index }: { block: SectionBlock; index: number }) {
  return (
    <section
      className="ss-section"
      id={block.id}
      aria-labelledby={block.id ? `${block.id}-title` : undefined}
    >
      <div className="plm-prose">
        <h2 className="ss-h2" id={block.id ? `${block.id}-title` : undefined}>
          {block.title}
        </h2>
        {block.body && <p>{renderCopy(block.body)}</p>}
        {block.items && block.items.length > 0 && (
          <ul className="ss-list">
            {block.items.map((item, i) =>
              typeof item === "string" ? (
                <li key={i}>{item}</li>
              ) : (
                <li key={i}>
                  <strong>{item.title}</strong>
                  {item.body ? <> — {renderCopy(item.body)}</> : null}
                </li>
              ),
            )}
          </ul>
        )}
        {block.steps && block.steps.length > 0 && (
          <ol className="ss-steps">
            {block.steps.map((step, i) => (
              <li key={i}><strong>{step.title}</strong> {step.body}</li>
            ))}
          </ol>
        )}
      </div>
      {index % 2 === 1 && null}
    </section>
  );
}

/** The frozen copy's own section shape, for pages that compose it themselves. */
export type PageSection = PageContent["sections"][number];

export function ContentSection({ section }: { section: PageSection }) {
  const items = section.items ?? [];
  return (
    <>
      {section.body ? <p>{renderCopy(section.body)}</p> : null}
      {items.length > 0 ? (
        <ul className="ss-list">
          {items.map((item, index) => (
            <li key={item.title ?? index}>
              {item.title ? <strong>{item.title}</strong> : null} {renderCopy(item.body)}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function ContentSections({ sections }: { sections?: PageSection[] }) {
  return (
    <>
      {(sections ?? []).map((block, index) => (
        <BlockSection key={block.id ?? index} block={block} index={index} />
      ))}
    </>
  );
}

/** The account state a paywall moment reads (free-first: always the free tier). */
export type PaywallSession = { tier: string | null };

export function usePaywallSession(): PaywallSession {
  return { tier: null };
}

export type { PageContent };


export function renderCopy(value: string) {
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
