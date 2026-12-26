"use client";

// The header's account area, right of the nav: "Sign in with Google" while
// signed out, the buyer's own small menu while signed in. State comes from the
// site's Worker (GET /api/auth/me, GET /api/auth/config) after hydration, so
// the static HTML just reserves the slot ([data-shipsite-account]).

import { useEffect, useRef, useState } from "react";
import { siteConfig } from "@/lib/site-config";

type Me = { signedIn: boolean; user?: { email?: string; name?: string; picture?: string } };

export default function HeaderAccount() {
  const [state, setState] = useState<"loading" | "signedOut" | "signedIn" | "unavailable">("loading");
  const [email, setEmail] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const meRes = await fetch("/api/auth/me", { headers: { Accept: "application/json" } });
        if (meRes.ok) {
          const me: Me = await meRes.json();
          if (!alive) return;
          if (me?.signedIn) {
            setEmail(me.user?.email ?? "");
            setState("signedIn");
            return;
          }
        }
        const cfgRes = await fetch("/api/auth/config", { headers: { Accept: "application/json" } });
        const cfg = cfgRes.ok ? await cfgRes.json() : null;
        if (!alive) return;
        setState(cfg?.sign_in_ready ? "signedOut" : "unavailable");
      } catch {
        if (alive) setState("unavailable");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Escape closes the menu, as every menu on this site does.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const signOut = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: { "X-Requested-With": "fetch", Accept: "application/json" } });
    } catch {
      /* the reload below still ends the local session's visible state */
    }
    window.location.href = "/";
  };

  if (state === "loading") {
    return <div data-shipsite-account="" aria-hidden="true" />;
  }

  if (state === "signedOut") {
    return (
      <div data-shipsite-account="">
        <a className="ss-secondary" data-shipsite-google-login="" href="/api/auth/google/start">
          Sign in with Google
        </a>
      </div>
    );
  }

  if (state === "signedIn") {
    return (
      <div data-shipsite-account="" ref={boxRef}>
        <button
          type="button"
          className="ss-secondary"
          aria-expanded={open}
          aria-controls="shipsite-account-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {email || "Account"}
        </button>
        {open ? (
          <div className="ss-header-drop" id="shipsite-account-menu" role="menu">
            <a className="ss-header-drop-link" role="menuitem" href="/api/pay/portal" data-shipsite-billing-portal="">
              Manage or cancel your plan
            </a>
            <button className="ss-header-drop-link" role="menuitem" type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  // Sign-in not connected (bridge bindings absent): nothing to sign in to.
  return <div data-shipsite-account="" aria-hidden="true" />;
}
