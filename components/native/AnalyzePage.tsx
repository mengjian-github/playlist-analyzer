import { Section, Points, Cards, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";

type Props = {
  route?: Route;
  content: PageContent & { closing?: { title: string; body: string; href?: string; cta: string } };
  config: SiteConfig;
};

function Body({ text }: { text: string }) {
  return <p className="ss-prose">{renderCopy(text)}</p>;
}

/** The analyze page: the frozen copy's own sections, in their order, from
 * content/analyze.json. The tool itself lives on the home page (/), which this
 * page's first CTA links to. */
export default function AnalyzePage({ content, config }: Props) {
  const sections = content.sections ?? [];
  const ctas = content.ctas ?? [];
  const closing = content.closing;

  return (
    <>
      <SiteHeader config={config as never} />
      <main id="main" className="ss-page ss-analyze">
      <article>
      <header className="ss-hero">
        <div className="plm-hero">
          <h1 className="ss-h1">{content.h1}</h1>
          {content.heroText && <p className="ss-lede">{renderCopy(content.heroText)}</p>}
          {ctas.length > 0 && (
            <div className="ss-hero-actions">
              {ctas.map((cta) => (
                <a
                  key={cta.label}
                  className={`ss-btn ${cta.primary ? "ss-btn-primary" : "ss-btn-secondary"}`}
                  href={cta.href ?? "/"}
                >
                  {cta.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </header>

      {sections.map((section, i) => (
        <Section
          key={section.id ?? section.title ?? i}
          id={section.id}
          title={section.title}
          band={i % 2 === 1}
        >
          {section.body && <Body text={section.body} />}
          {section.items && section.items.length > 0 && (
            <Points
              items={section.items.map(item => ({ title: item.title, text: item.body }))}
            />
          )}
          {section.steps && section.steps.length > 0 && (
            <ol className="ss-steps">
              {section.steps.map((step, i) => (
                <li key={i}><strong>{step.title}</strong> {step.body}</li>
              ))}
            </ol>
          )}
        </Section>
      ))}

      {closing && (
        <Closing
          title={closing.title}
          line={closing.body}
          action={
            <a
              className="ss-btn ss-btn-primary"
              href={closing.href ?? "/"}
            >
              {closing.cta}
            </a>
          }
        />
      )}
      </article>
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
