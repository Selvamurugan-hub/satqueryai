"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  Sun,
  Moon,
  Bell,
  Menu,
  X,
  Sparkles,
  Layers,
  CheckCircle2,
  ArrowUpRight,
  LogOut,
} from "lucide-react";
import { useTheme } from "@/lib/theme";
import { useLanguage } from "@/lib/i18n";

const NAV_ITEMS = [
  { key: "nav.dashboard", href: "/" },
  { key: "nav.explore", href: "/explore" },
  { key: "nav.intelligence", href: "/intelligence" },
  { key: "nav.memory", href: "/memory" },
  { key: "nav.analyze", href: "/analyze" },
  { key: "nav.history", href: "/history" },
  { key: "nav.reports", href: "/reports" },
  { key: "nav.settings", href: "/settings" },
  { key: "nav.about", href: "/about" },
];

export function Navbar() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([
    { id: 1, title: "Engine Ready", desc: "Autonomous Task Router calibrated & active.", time: "Just now", read: false },
    { id: 2, title: "Report Generated", desc: "Urban Expansion PDF ready for download.", time: "5m ago", read: false },
  ]);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
      if (e.key === "Escape") {
        setIsSearchOpen(false);
        setIsNotificationsOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/history?search=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchOpen(false);
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem("satquery-auth");
    sessionStorage.removeItem("satquery-pending-user");
    router.push("/login");
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-50 w-full bg-[#071426] text-white border-b border-white/10">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Left: Brand + Primary Navigation */}
          <div className="flex items-center gap-6 lg:gap-8 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 transition-colors lg:hidden"
              aria-label="Toggle Menu"
            >
              {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <Link href="/" className="flex items-center gap-2.5 shrink-0 group select-none">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-lg overflow-hidden border border-cyan-400/30 bg-[#0d213d] p-0.5">
                <img
                  src="/img/logo.png"
                  alt="SatQuery AI"
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="font-semibold tracking-tight text-base text-white">
                SatQuery AI
              </span>
            </Link>

            <div className="hidden lg:block h-5 w-px bg-white/15" />

            <nav className="hidden lg:flex items-center gap-1 h-16" aria-label="Main navigation">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative flex items-center h-full px-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? "text-white"
                        : "text-slate-300/85 hover:text-white"
                    }`}
                  >
                    <span>{t(item.key)}</span>
                    {isActive && (
                      <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-cyan-400" />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Search, Theme, Notifications, Profile */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Search Popover */}
            <div ref={searchRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(!isSearchOpen);
                  setTimeout(() => searchInputRef.current?.focus(), 50);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                title="Search (Ctrl+K)"
                aria-label="Search analyses"
              >
                <Search className="h-4 w-4" />
              </button>

              {isSearchOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl border border-border bg-card text-foreground p-3 shadow-card-hover z-50">
                  <form onSubmit={handleSearchSubmit}>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search analyses, sensors, or queries..."
                        className="w-full rounded-lg border border-border bg-secondary/50 pl-9 pr-12 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:outline-none"
                      />
                      <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground border border-border">
                        Enter
                      </kbd>
                    </div>
                  </form>

                  <div className="mt-2.5 pt-2 border-t border-border space-y-1">
                    <p className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Quick Presets
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        router.push("/analyze?preset=urban_expansion");
                        setIsSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg hover:bg-secondary text-left transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        Urban Expansion (Change Detection)
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        router.push("/analyze?preset=coastal_harbor_sar");
                        setIsSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg hover:bg-secondary text-left transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Layers className="h-3.5 w-3.5 text-cyan-500" />
                        Coastal Harbor (Optical + SAR)
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              title={resolvedTheme === "light" ? "Switch to dark theme" : "Switch to light theme"}
              aria-label="Toggle theme"
            >
              {resolvedTheme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-cyan-400" />
                )}
              </button>

              {isNotificationsOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-border bg-card text-foreground p-3 shadow-card-hover z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-border">
                    <span className="text-xs font-semibold">System Telemetry</span>
                    <button
                      type="button"
                      onClick={() => setNotifications((n) => n.map((item) => ({ ...item, read: true })))}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {notifications.map((n) => (
                      <div key={n.id} className="rounded-lg bg-secondary/50 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                            {n.title}
                          </span>
                          <span className="text-[10px] text-muted-foreground">{n.time}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{n.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:block h-5 w-px bg-white/15" />

            {/* SQ Badge & Sign Out */}
            <Link
              href="/settings"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#10294a] border border-cyan-400/30 text-[11px] font-semibold tracking-wide text-cyan-200 hover:border-cyan-400/60 transition-colors"
              title="System Settings & Engine Profile"
            >
              SQ
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#071426] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-white/10 text-cyan-300"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </div>
      )}
    </header>
  );
}
