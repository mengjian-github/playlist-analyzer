// Shared page types. The registry's PageProps; pages never read the config themselves.
import type siteConfig from "./site-config.json";
import type { UiStrings } from "./ui-strings";

/** A header link as the chrome writes it (label + href, from config.nav / config.footerGroups). */
export type NavItem = { label: string; href: string };
export type NavGroup = { label: string; links: NavItem[] };

export type SiteConfig = typeof siteConfig;

export type PageProps = {
  /** Localised UI strings, keyed; pass these to any client tool you mount. */
  ui: UiStrings;
  /** Site config (routes, nav, footer, tool specs) — read-only. */
  config: SiteConfig;
  /** The route this page renders ("/", "/analyze/", …). */
  route: string;
  /** "en" for now; a locale page passes its own. */
  language: string;
  /** Public site origin, from NEXT_PUBLIC_SITE_URL. */
  origin: string;
};