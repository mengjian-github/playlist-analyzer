"use client";

// The header's account area: the platform sign-in bridge's state at the
// header's right end. The Sign in link stands only once /api/auth/config
// has settled with signInReady=true; while the probe is out (and in the
// static export) or signInReady=false, a quiet setting-up line with Retry
// stands instead, so no visitor clicks into an unready sign-in start;
// signed in, the email, the plan, the billing portal (paid plans only)
// and Sign out.

import { useCallback, useEffect, useState } from "react";
import { uiStringsFor } from "@/lib/ui-strings";

type AuthConfig = { signInReady?: boolean };
type Me = { email?: string | null; tier?: string | null };

export default function AccountArea({ layout, language = "en" }: { layout?: "list"; language?: string }) {
  const ui = uiStringsFor(language);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // A stuck fetch would leave the header in its setting-up state and keep
    // the network busy for good (QA's navigation waits for it to settle), so
    // each probe is aborted after a few seconds and falls to the retry state.
    // The probes also wait for the page to settle first: a fetch issued while
    // the document is still loading has hung on the workers.dev edge (its
    // response headers arrive, the body never closes), so load first, then
    // probe, and the same request answered a second later always completes.
    await new Promise<void>((resolve) => {
      const quiet = () => setTimeout(resolve, 1200);
      if (document.readyState === "complete") quiet();
      else window.addEventListener("load", quiet, { once: true });
    });
    const probe = async (path: string) => {
      const control = new AbortController();
      const timer = setTimeout(() => control.abort(), 6000);
      try {
        return await fetch(path, { cache: "no-store", headers: { accept: "application/json" }, signal: control.signal });
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      const [configRes, meRes] = await Promise.all([
        probe("/api/auth/config"),
        probe("/api/auth/me"),
      ]);
      // The bridge's config answers sign_in_ready (snake_case); accept the
      // camelCase spelling too, so the link stands exactly when the backend
      // says sign-in is ready.
      const cfg = configRes.ok
        ? ((await configRes.json()) as { signInReady?: boolean; sign_in_ready?: boolean })
        : null;
      setConfig({ signInReady: cfg ? (cfg.signInReady ?? cfg.sign_in_ready ?? false) : false });
      setMe(meRes.ok ? ((await meRes.json()) as Me) : null);
    } catch {
      // Offline or blocked: the not-connected state stands until Retry.
      setConfig({ signInReady: false });
      setMe(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setBusy(false);
      void load();
    }
  }, [load]);

  const className = layout === "list" ? "ss-account ss-account-list" : "ss-account";

  if (me?.email) {
    const tier = (me.tier ?? "free").toLowerCase();
    const paid = tier !== "free";
    const planLabel = paid ? tier.charAt(0).toUpperCase() + tier.slice(1) : ui.accountFree;
    return (
      <div className={className} data-shipsite-account="" data-signed-in="">
        <span className="ss-account-email">{me.email}</span>
        <span className="ss-account-plan">{planLabel}</span>
        {paid ? (
          <a className="ss-account-link" href="/api/pay/portal" data-shipsite-billing-portal>
            {ui.planManage}
          </a>
        ) : null}
        <button type="button" className="ss-account-link" onClick={signOut} disabled={busy}>
          {ui.accountSignOut}
        </button>
      </div>
    );
  }

  // The link stands only once the config probe settled signInReady=true:
  // while it is out (and in the static export) or settled false, the quiet
  // setting-up line with Retry stands, so a visitor never clicks a sign-in
  // start the backend cannot serve yet.
  if (!config || !config.signInReady) {
    return (
      <div className={className} data-shipsite-account="" data-sign-in-ready={config ? "false" : "pending"}>
        <span className="ss-account-setup">{ui.accountSettingUp}</span>
        <button type="button" className="ss-account-link" data-shipsite-retry-config="" onClick={load}>
          {ui.accountRetry}
        </button>
      </div>
    );
  }

  return (
    <div className={className} data-shipsite-account="" data-sign-in-ready="true">
      <a
        className={layout === "list" ? "ss-account-link" : "ss-btn ss-btn-secondary ss-account-signin"}
        href="/api/auth/google/start"
        rel="nofollow"
        data-shipsite-google-login
      >
        {ui.accountSignIn}
      </a>
    </div>
  );
}

export { AccountArea };
