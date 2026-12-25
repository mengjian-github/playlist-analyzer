"use client";

// The contact form: a single panel with name, email and message, a honeypot
// against scripts, and an inline status the visitor can read without the page
// moving. It posts to the site's own /api/_site/contact and keeps the draft
// here so nothing is lost if the send fails.
import { useState } from "react";
import { Field, Fields, PrimaryAction } from "@/components/Layout";
import { track } from "@/lib/shipsite-events";

type Props = {
  strings?: {
    name?: string;
    email?: string;
    message?: string;
    send?: string;
    sending?: string;
    sent?: string;
    error?: string;
    namePlaceholder?: string;
    emailPlaceholder?: string;
    messagePlaceholder?: string;
  };
  lang?: string;
};

type SendState = { kind: "idle" | "sending" | "sent" | "error"; note?: string };

export function ContactForm({ strings, lang = "en" }: Props) {
  const t = {
    name: strings?.name ?? "Name",
    email: strings?.email ?? "Email",
    message: strings?.message ?? "Message",
    send: strings?.send ?? "Send message",
    sending: strings?.sending ?? "Sending…",
    sent: strings?.sent ?? "Thanks — your message is on its way. We reply within two working days.",
    error: strings?.error ?? "That did not send. Try again, or email us directly.",
    namePlaceholder: strings?.namePlaceholder ?? "",
    emailPlaceholder: strings?.emailPlaceholder ?? "",
    messagePlaceholder: strings?.messagePlaceholder ?? "",
  };

  const [state, setState] = useState<SendState>({ kind: "idle" });
  const [draft, setDraft] = useState({ name: "", email: "", message: "", website: "" });

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind === "sending") return;
    if (!draft.email.trim() || !draft.message.trim()) {
      setState({ kind: "error", note: t.error });
      return;
    }
    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          email: draft.email,
          message: draft.message,
          website: draft.website, // honeypot: a filled field means a script
          lang,
        }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setState({ kind: "sent", note: t.sent });
      setDraft({ name: "", email: "", message: "", website: "" });
      track("contact_sent", {});
    } catch {
      setState({ kind: "error", note: t.error });
    }
  }

  const busy = state.kind === "sending";

  return (
    <form className="ss-panel ss-contact-form" onSubmit={onSubmit} noValidate>
      <Fields columns={2}>
        <Field label={t.name} htmlFor="contact-name">
          <input
            id="contact-name"
            name="name"
            className="ss-input"
            type="text"
            autoComplete="name"
            placeholder={t.namePlaceholder}
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            disabled={busy}
          />
        </Field>
        <Field label={t.email} htmlFor="contact-email">
          <input
            id="contact-email"
            name="email"
            className="ss-input"
            type="email"
            required
            autoComplete="email"
            placeholder={t.emailPlaceholder}
            value={draft.email}
            onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
            disabled={busy}
          />
        </Field>
      </Fields>
      <Field label={t.message} htmlFor="contact-message">
        <textarea
          id="contact-message"
          name="message"
          className="ss-input ss-textarea"
          required
          rows={6}
          placeholder={t.messagePlaceholder}
          value={draft.message}
          onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))}
          disabled={busy}
        />
      </Field>
      {/* Honeypot: hidden from people, tempting to bots. */}
      <div
        className="ss-field"
        aria-hidden="true"
        style={{ position: "absolute", left: "-9999px", top: "0", width: "1px", height: "1px", overflow: "hidden" }}
      >
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={draft.website}
          onChange={(e) => setDraft((d) => ({ ...d, website: e.target.value }))}
        />
      </div>
      <div className="ss-form-actions">
        <PrimaryAction type="submit" disabled={busy} aria-busy={busy}>
          {busy ? t.sending : t.send}
        </PrimaryAction>
      </div>
      <p
        className={`ss-form-status${state.kind === "error" ? " is-error" : ""}`}
        role="status"
        aria-live="polite"
        data-contact-status={state.kind}
      >
        {state.note ?? ""}
      </p>
    </form>
  );
}

export default ContactForm;
