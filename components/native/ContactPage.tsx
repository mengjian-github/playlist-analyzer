"use client";

// The contact page: a real way to reach the site (P14) — a working form whose
// message goes to the Worker and is answered with a confirmation, not an empty
// page or a placeholder address. Copy comes from content/contact.json.

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool } from "@/components/Layout";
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
        <HeroTool title={content.h1} lead={content.heroText} id="contact-form">
          <ContactForm />
        </HeroTool>
        <ContentSections sections={content.sections ?? []} />
      </main>
      <SiteFooter />
    </>
  );
}
