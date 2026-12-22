"use client";

// The contact form the plan's /contact/ composition asks for: name, the email
// to reply to, the message, one Send action and a status line. The site posts
// it to its own Worker (POST /api/_site/contact, D1), which answers
// { ok: true } when the message is stored — the status line says so either way.

import { useState } from "react";

type State = "idle" | "sending" | "sent" | "error";

export default function ContactForm() {
  const [state, setState] = useState<State>("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setState("sending");
    setNote("");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
        body: JSON.stringify(data),
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.ok && payload?.ok) {
        setState("sent");
        setNote("Your message is stored. Thank you — you will get a reply.");
        form.reset();
      } else if (payload?.error === "rate_limited") {
        setState("error");
        setNote("Too many messages in a short time. Try again in a few minutes.");
      } else {
        setState("error");
        setNote("The message could not be stored. Please email hello@playlist-analyzer.net instead.");
      }
    } catch {
      setState("error");
      setNote("The message could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ss-contact" data-shipsite-contact="contact-message" data-capability="contact-message" data-operation="submit" data-state={state} onSubmit={onSubmit} noValidate={false}>
      <div className="ss-field">
        <label htmlFor="contact-name">Your name</label>
        <input id="contact-name" name="name" type="text" placeholder="Ada Lovelace" required autoComplete="name" />
      </div>
      <div className="ss-field">
        <label htmlFor="contact-email">Email to reply to</label>
        <input id="contact-email" name="email" type="email" placeholder="you@example.com" required autoComplete="email" />
      </div>
      <div className="ss-field">
        <label htmlFor="contact-message">Your message</label>
        <textarea
          id="contact-message"
          name="message"
          rows={7}
          placeholder="Which audit it was, what you expected, and the rows or file format involved"
          required
        />
      </div>
      <div className="ss-form-actions">
        <button className="ss-btn ss-btn-primary" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send message"}
        </button>
        <p className="ss-status" data-shipsite-status role="status" aria-live="polite">
          {note}
        </p>
      </div>
    </form>
  );
}
