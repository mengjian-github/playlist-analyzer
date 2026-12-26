"use client";

// The header's Sign in with Google control. It asks the Worker what sign-in can
// do (GET /api/auth/config, answered by the platform's unified Google bridge):
// only an explicit sign_in_ready=true turns the link on, an explicit false keeps
// a disabled "coming soon" control, and a failed or invalid answer keeps a
// retry in place. No control shows while the answer is on its way.
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type AuthConfig = { sign_in_ready?: unknown };

export function SignInControl() {
  const pathname = usePathname();
  const [ready, setReady] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetch("/api/auth/config", { headers: { Accept: "application/json" } })
      .then((response) =>
        response.ok ? response.json() : Promise.reject(new Error(`status ${response.status}`)),
      )
      .then((config: AuthConfig) => {
        if (!alive) return;
        if (typeof config?.sign_in_ready !== "boolean") setFailed(true);
        else setReady(config.sign_in_ready);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (ready === null && !failed) return null;

  return (
    <div data-shipsite-account>
      {ready === true ? (
        <a
          className="ss-btn ss-sign-in"
          data-shipsite-google-login
          href={`/api/auth/google/start?returnTo=${encodeURIComponent(pathname ?? "/")}`}
        >
          Sign in with Google
        </a>
      ) : failed ? (
        <button type="button" className="ss-btn ss-sign-in" data-shipsite-retry-config onClick={retry}>
          Sign in with Google
        </button>
      ) : (
        <span
          className="ss-btn ss-sign-in"
          data-shipsite-google-login
          data-sign-in-disabled="true"
          aria-disabled="true"
        >
          Sign-in coming soon
        </span>
      )}
    </div>
  );
}
