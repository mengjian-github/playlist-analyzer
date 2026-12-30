"use client";

// The contact page: a real way to reach the site (P14) — a working form whose
// message goes to the Worker and is answered with a confirmation, not an empty
// page or a placeholder address. The lead sits above the form (it says "the
// form below"), so the page opens with a plain hero header like pricing's,
// then the form panel. Copy comes from content/contact.json.

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { inline as renderCopy } from "@/components/Layout";
import { ContentSections } from "@/components/native/PageParts";
import type { PageContent } from "@/lib/content";
import type { Route, SiteConfig } from "@/lib/site-config";
import { siteConfig } from "@/lib/site-config";
import { ContactForm } from "@/components/native/ContactForm";

type Props = {
  route?: Route;
  content: PageContent;
  config: SiteConfig;
};

export default function ContactPage({ content }: Props) {
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/contact/" />
      <main id="main" className="ss-page ss-contact">
        <header className="ss-hero">
          <div className="plm-hero">
            <h1 className="ss-h1">{content.h1}</h1>
            {content.heroText ? <p className="ss-lede">{renderCopy(content.heroText)}</p> : null}
          </div>
        </header>
        <section className="ss-section ss-lines" id="contact-form">
          <ContactForm />
        </section>
        <ContentSections sections={content.sections ?? []} />
      </main>
      <SiteFooter />
    </>
  );
}
