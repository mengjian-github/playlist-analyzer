// The site's header and footer, drawn by this site (the platform paints no chrome). Every page renders these
// two, and the chrome contract checks their signatures and what they carry from lib/site-config.json.
"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Brand, Container } from "../Layout";
import { SiteEvents } from "../SiteEvents";
import { siteConfig, type SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import HeaderAccount from "@/components/HeaderAccount";

const join = (...names: Array<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ");

/* One row of the bar: a link, or an action. */
function NavLink({
  item,
  currentPath,
  onClick,
}: {
  item: { label: string; href: string };
  currentPath?: string;
  onClick?: () => void;
}) {
  const current = currentPath !== undefined && (item.href === currentPath || currentPath.startsWith(item.href));
  return (
    <Link
      className="ss-nav-link"
      href={item.href}
      aria-current={current ? "page" : undefined}
      onClick={onClick}
    >
      {item.label}
    </Link>
  );
}

/**
 * The bar: brand left, the config's nav links grouped beside it, the primary action at the far right.
 * The current path is read here with usePathname, so every page gets aria-current without passing it.
 */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const activePath = currentPath ?? pathname;
  const ui = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const links: { label: string; href: string }[] = config.nav ?? [];
  const close = () => setOpen(false);

  // Escape closes the drawer, as every menu does; the trigger takes focus back.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="ss-header ss-lines" data-chrome="site">
      <SiteEvents />
      <Container className="ss-header-row">
        <Brand
          name={config.brandName}
          logo={
            config.brandLogo ? (
              <img className="brand-logo" src={config.brandLogo} alt="" width={28} height={28} />
            ) : undefined
          }
        />
        <nav className="ss-nav" aria-label={ui.navLabel}>
          {links.map((item) => (
            <NavLink key={item.href} item={item} currentPath={activePath} />
          ))}
        </nav>
        <div className="ss-header-actions">
          <HeaderAccount />
          <button
            ref={triggerRef}
            className="ss-menu"
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? ui.closeMenu : ui.menu}
            onClick={() => setOpen((v) => !v)}
          >
            {ui.menu}
          </button>
        </div>
        {open ? (
          <div className="ss-header-menu" id="site-menu" ref={menuRef}>
            <nav className="ss-header-drawer" aria-label={ui.navLabel}>
              {links.map((item) => (
                <NavLink key={item.href} item={item} currentPath={activePath} onClick={close} />
              ))}
            </nav>
          </div>
        ) : null}
      </Container>
    </header>
  );
}

/** The footer: the groups of links the config names, then the note the config gives. */
export function SiteFooter() {
  // The footer's groups are the navigation (Home, How it works, ...); the
  // legal routes sit in one group that must always be linkable (site chrome
  // contract): privacy, terms, cookies and refund.
  const groups: { title: string; links: { label: string; href: string }[] }[] =
    siteConfig.footerGroups ?? [];
  const note = siteConfig.footerNote ?? uiStringsFor(siteConfig.language).footerNote;

  return (
    <footer className="ss-footer ss-lines" data-chrome="site">
      <SiteEvents />
      <Container>
        <div className="ss-footer-groups">
          {groups.map((group) => (
            <div key={group.title} className="ss-footer-group">
              <h2 className="ss-footer-title">{group.title}</h2>
              <ul className="ss-footer-list">
                {group.links.map((link) => (
                  <li key={link.href + link.label}>
                    <Link className="ss-footer-link" href={link.href}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="ss-footer-small">
          <p>{note}</p>
        </div>
      </Container>
    </footer>
  );
}

/** The whole shell, for the pages that render it themselves. */
export function SiteChrome({
  children,
  currentPath,
}: {
  children: ReactNode;
  currentPath?: string;
}) {
  return (
    <>
      <SiteHeader config={siteConfig} currentPath={currentPath} />
      <main className={join("ss-main")}>{children}</main>
      <SiteFooter />
    </>
  );
}
