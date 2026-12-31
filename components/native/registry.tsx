import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import { AboutPage } from "./AboutPage";
import AnalyzePage from "./AnalyzePage";
import ContactPage from "./ContactPage";
import { LegalPage } from "./LegalPage";
import { MethodologyPage } from "./MethodologyPage";
import PlaylistAnalyzerProPage from "./PlaylistAnalyzerProPage";
import PricingPage from "./PricingPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/analyze/": AnalyzePage,
  "/contact/": ContactPage,
  "/cookies/": LegalPage,
  "/methodology/": MethodologyPage,
  "/playlist-analyzer-pro/": PlaylistAnalyzerProPage,
  "/pricing/": PricingPage,
  "/privacy/": LegalPage,
  "/refund/": LegalPage,
  "/terms/": LegalPage,
};

