"use client";

import { BookOpen, Gear, List, Moon, SignOut, Sun } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/brand";
import { UploadIcon } from "@/components/icons";
import { UploadModal } from "@/components/upload-modal";

function ThemeItem() {
  const [theme, setTheme] = useState<string>("light");
  useEffect(() => setTheme(document.documentElement.dataset.theme ?? "light"), []);
  const toggle = () => {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("documax-theme", next);
    } catch {}
    setTheme(next);
  };
  return (
    <button className="menu-item" onClick={toggle}>
      {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
      {theme === "light" ? "Dark mode" : "Light mode"}
    </button>
  );
}

export function TopBar({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  return (
    <header className="topbar">
      <span className="inline-flex items-center gap-2.5">
        <span className="topbar-brand-icon inline-flex items-center" style={{ color: "var(--color-header-fg)" }}>
          <BrandMark size={32} />
        </span>
        <span
          className="brand-word font-display font-semibold leading-none"
          style={{ fontSize: "1.6rem", paddingTop: "4px" }}
        >
          DocuMax
        </span>
      </span>
      <div className="topbar-actions">
        <button className="btn btn--primary btn--sm" onClick={() => setUploadOpen(true)}>
          <UploadIcon size={20} />
          <span className="only-desktop">Upload</span>
        </button>
        <div className="relative" ref={menuRef}>
          <button
            className="btn btn--sm"
            style={{ color: "var(--color-header-fg)", background: "var(--color-header-field)" }}
            aria-label="Menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <List size={22} />
          </button>
          {menuOpen && (
            <div className="menu">
              <Link className="menu-item" href="/manual" onClick={() => setMenuOpen(false)}>
                <BookOpen size={16} />
                User manual
              </Link>
              {isAdmin && (
                <Link className="menu-item" href="/settings" onClick={() => setMenuOpen(false)}>
                  <Gear size={16} />
                  Settings
                </Link>
              )}
              <ThemeItem />
              <div className="menu-sep" />
              <button
                className="menu-item menu-item--danger"
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" });
                  router.push("/login");
                  router.refresh();
                }}
              >
                <SignOut size={16} />
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
      {uploadOpen && <UploadModal onClose={() => setUploadOpen(false)} />}
    </header>
  );
}
