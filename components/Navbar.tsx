"use client";

import { ChevronDown, Menu, Search, X } from "lucide-react";
import { useState } from "react";
import type { BrandSettings, NavigationItem } from "@/lib/api";
import { Logo } from "./Logo";

const fallbackLinks: NavigationItem[] = [
  { id: "live", label: "Live", url: "#live", external: false },
  { id: "programmi", label: "Programmi", url: "#programmi", external: false },
  { id: "categorie", label: "Categorie", url: "#categorie", external: false },
];

type NavbarProps = {
  links?: NavigationItem[];
  brand?: BrandSettings;
};

export function Navbar({ links = fallbackLinks, brand }: NavbarProps) {
  const [open, setOpen] = useState(false);
  const navLinks = links.length > 0 ? links : fallbackLinks;
  const accent = brand?.accentColor || "#03A9F4";

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b bg-ink/75 backdrop-blur-xl" style={{ borderColor: `${accent}26` }}>
      <nav
        aria-label="Navigazione principale"
        className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:h-[76px] sm:px-8 lg:px-12"
      >
        <a href="#" aria-label={`${brand?.platformName || "TVMIX"} Home`}>
          <Logo brand={brand} />
        </a>

        <div className="hidden items-center gap-9 md:flex">
          {navLinks.map((link) => (
            <DesktopNavItem key={link.id} link={link} />
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Cerca"
            className="grid size-11 place-items-center rounded-full text-white transition hover:bg-white/10"
            style={{ color: accent }}
          >
            <Search size={21} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Chiudi menu" : "Apri menu"}
            onClick={() => setOpen((value) => !value)}
            className="grid size-11 place-items-center rounded-full text-white transition hover:bg-white/10 md:hidden"
            style={{ color: accent }}
          >
            {open ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </nav>

      {open ? (
        <div className="max-h-[calc(100dvh-76px)] overflow-y-auto border-t border-white/10 bg-ink px-5 py-5 md:hidden">
          <div className="flex flex-col gap-1">
            {navLinks.map((link) => (
              <div key={link.id} className="rounded-lg">
                <a
                  href={link.url}
                  target={link.external ? "_blank" : undefined}
                  rel={link.external ? "noreferrer" : undefined}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-lg px-3 py-3 text-base font-semibold text-white/85 hover:bg-white/5"
                >
                  {link.label}
                  {link.children?.length ? <ChevronDown size={16} /> : null}
                </a>
                {link.children?.length ? (
                  <div className="ml-4 border-l border-white/10 pl-3">
                    {link.children.map((child) => (
                      <a
                        key={child.id}
                        href={child.url}
                        target={child.external ? "_blank" : undefined}
                        rel={child.external ? "noreferrer" : undefined}
                        onClick={() => setOpen(false)}
                        className="block rounded-lg px-3 py-2 text-sm font-semibold text-white/62 hover:bg-white/5 hover:text-white"
                      >
                        {child.label}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </header>
  );
}

function DesktopNavItem({ link }: { link: NavigationItem }) {
  const hasChildren = Boolean(link.children?.length);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const visible = expanded || hovered;
  function close() {
    setHovered(false);
    setExpanded(false);
  }

  return (
    <div className="relative flex items-center"
      onPointerEnter={e => { if (e.pointerType === "mouse") setHovered(true); }}
      onPointerLeave={e => { if (e.pointerType === "mouse") setHovered(false); }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
      onKeyDown={e => { if (e.key === "Escape") {
        e.currentTarget.querySelector("button")?.focus();
        close();
      } }}>
      <a
        href={link.url}
        target={link.external ? "_blank" : undefined}
        rel={link.external ? "noreferrer" : undefined}
        className="inline-flex items-center gap-1 text-sm font-semibold text-white/78 transition hover:text-white"
      >
        {link.label}
      </a>
      {hasChildren ? (
        <>
        <button type="button" aria-label={"Sottomenu " + link.label} aria-expanded={visible}
          className="p-2 text-white" onClick={e => { e.currentTarget.focus(); if (expanded) close(); else setExpanded(true); }}>
          <ChevronDown size={14} className={visible ? "rotate-180" : ""} />
        </button>
        <div hidden={!visible} className="absolute left-0 top-full z-50 min-w-48 pt-2">
        <div className="max-h-[70dvh] overflow-y-auto rounded-xl border border-white/10 bg-ink p-2 shadow-xl">
          {link.children?.map((child) => (
            <a
              key={child.id}
              href={child.url}
              onClick={close}
              target={child.external ? "_blank" : undefined}
              rel={child.external ? "noreferrer" : undefined}
              className="block rounded-lg px-3 py-2 text-sm font-semibold text-white/68 transition hover:bg-white/5 hover:text-white"
            >
              {child.label}
            </a>
          ))}
        </div>
        </div>
        </>
      ) : null}
    </div>
  );
}
