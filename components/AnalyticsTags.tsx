"use client";

// The owner's analytics tags, rendered from lib/site-config.json
// (analyticsTags). This component renders nothing; in a useEffect on the
// production build only it appends one <script> per configured tag to
// document.head, in ordinary code — never as inline script text, so the CSP
// hashes in dist/__shipsite/csp.json stay clean and no bootstrap rides the
// page as an inline block.
//
// Every URL in this file is one of the addresses the config names:
//   GA4          https://www.googletagmanager.com/gtag/js?id=<analyticsTags.ga4>
//   Clarity      https://www.clarity.ms/tag/<analyticsTags.clarity>
//   GTM          https://www.googletagmanager.com/gtm.js?id=<analyticsTags.gtm>
//   Cloudflare   https://static.cloudflareinsights.com/beacon.min.js
//   Plausible    analyticsTags.plausible.src (read from the config, never written)
//
// Tags are read from the config and are rendered only when configured; on a
// preview build nothing is loaded at all.

import { useEffect } from "react";
// Read the config straight from the JSON, the same document Shipsite keeps
// current: lib/site-config's SiteConfig type is narrowed by helper filters,
// which can narrow an optional key away entirely, so analyticsTags is read
// from the raw import instead (same file, same values).
import rawSiteConfig from "@/lib/site-config.json";

/** The owner's analytics tags as they ship in lib/site-config.json. */
type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

function appendScript(options: {
  src: string;
  attributes?: Record<string, string>;
}): void {
  const script = document.createElement("script");
  script.src = options.src;
  script.async = true;
  for (const [name, value] of Object.entries(options.attributes ?? {})) {
    script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  useEffect(() => {
    // Preview builds carry X-Robots-Tag: noindex and never report: the
    // preview's traffic is QA's, not the owner's audience.
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    const tags = (rawSiteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;

    // Google Analytics 4: the dataLayer bootstrap, then the loader.
    if (tags.ga4) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer?.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript({ src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}` });
    }

    // Microsoft Clarity: queue function, then the loader.
    if (tags.clarity) {
      const w = window as unknown as {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
      };
      w.clarity = w.clarity || function () {
        (w.clarity as { q?: unknown[] }).q = (w.clarity as { q?: unknown[] }).q || [];
        (w.clarity as { q?: unknown[] }).q?.push(arguments);
      };
      appendScript({ src: `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}` });
    }

    // Google Tag Manager: dataLayer bootstrap, then the container loader.
    if (tags.gtm) {
      const w = window as unknown as { dataLayer?: unknown[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript({ src: `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}` });
    }

    // Cloudflare Web Analytics: the beacon carries its token as JSON.
    if (tags.cloudflare) {
      appendScript({
        src: "https://static.cloudflareinsights.com/beacon.min.js",
        attributes: {
          "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
          defer: "",
        },
      });
    }

    // Plausible: the configured source with the site's own domain. A source
    // that is not an https address is skipped rather than loaded.
    if (tags.plausible?.src) {
      let usable = false;
      try {
        usable = new URL(tags.plausible.src).protocol === "https:";
      } catch {
        usable = false;
      }
      if (usable) {
        appendScript({
          src: tags.plausible.src,
          attributes: tags.plausible.domain
            ? { "data-domain": tags.plausible.domain }
            : undefined,
        });
      }
    }
  }, []);

  return null;
}
