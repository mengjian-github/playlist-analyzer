"use client";

// The contact page: the plan's required contact form (P14) plus the frozen
// page copy from content/contact.json, in its own composition order. The form
// posts to the site's own Worker (POST /api/_site/contact), which stores it in
// the contact_messages D1 table and answers whether it was saved; the page
// writes that answer in its own status line.

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section } from "@/components/Layout";
import { ContactForm } from "@/components/ContactForm";
import { PageParts } from "@/components/native/PageParts";
import type { ContentPage } from "@/lib/content";

type Props = {
  route?: string;
  content: ContentPage;
  config: { language?: string };
};

export default function ContactPage({ content }: Props) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="ss-page ss-contact">
        <HeroTool eyebrow={content.eyebrow} title={content.h1} lead={content.heroText} id="contact-form">
          <ContactForm
            replyTo={content.replyTo}
            emailLabel={content.emailLabel}
            messageLabel={content.messageLabel}
            submitLabel={content.submitLabel}
          />
        </HeroTool>
        {content.sections?.map((section, i) => (
          <Section key={section.id ?? section.title ?? i} id={section.id} title={section.title} tone={i % 2 === 1 ? "alt" : undefined}>
            <PageParts sections={content.sections} only={section.id ?? section.title ?? ""} />
          </Section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
