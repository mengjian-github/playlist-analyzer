"use client";

// The header's account control, rendered from the platform sign-in contract
// (owner-accounts.md): GET /api/auth/config says whether Google sign-in is on
// (data-shipsite-google-login starts it, an explicit false shows the disabled
// "coming soon" button, a failed answer offers a retry in place), and
// GET /api/auth/me swaps in the signed-in state with its sign-out path.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Me = {
  signedIn: boolean;
  user?: { email?: string; name?: string };
};

type AuthConfig = { sign_in_ready?: boolean };

const startHref = (path: string) =>
  `/api/auth/google/start?from=${encodeURIComponent(path)}`;

export default function HeaderAccount() {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const load = () => {
    setConfigFailed(false);
    fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: AuthConfig) => setConfig(body))
      .catch(() => {
        setConfig(null);
        setConfigFailed(true);
      });
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : ({ signedIn: false } as Me)))
      .then((body: Me) => setMe(body))
      .catch(() => setMe({ signedIn: false }));
  };

  useEffect(load, []);

  // Escape closes the account menu; the trigger takes focus back.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const name = me?.user?.name || me?.user?.email || "Account";

  return (
    <div data-shipsite-account="">
      {me?.signedIn ? (
        <>
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={open}
            aria-controls="account-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {name}
          </button>
          {open ? (
            <nav className="ss-header-menu" id="account-menu" aria-label="Account">
              <div className="ss-header-drawer">
                <p style={{ margin: "0 0 8px", fontWeight: 600 }}>
                  {me.user?.email ?? name}
                </p>
                <Link className="ss-nav-link" href="/api/auth/logout" onClick={() => setOpen(false)}>
                  Sign out
                </Link>
              </div>
            </nav>
          ) : null}
        </>
      ) : configFailed ? (
        <button type="button" data-shipsite-retry-config onClick={load}>
          Retry sign-in check
        </button>
      ) : config?.sign_in_ready === false ? (
        <button type="button" disabled>
          Sign-in coming soon
        </button>
      ) : (
        <a data-shipsite-google-login href={startHref(pathname)}>
          Sign in with Google
        </a>
      )}
    </div>
  );
}
