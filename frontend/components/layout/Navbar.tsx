"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  Sun,
  Moon,
  Bell,
  X,
  Sparkles,
  Layers,
  CheckCircle2,
  ArrowUpRight,
  LogOut,
  LayoutDashboard,
  Compass,
  Radar,
  BrainCircuit,
  Cpu,
  History,
  FileText,
  Settings,
  Info,
  Shield,
} from "lucide-react";
import { useTheme } from "@/lib/theme";
import { useLanguage, type Language } from "@/lib/i18n";
import { OnboardingModal } from "@/components/layout/OnboardingModal";

const NAV_ITEMS = [
  { key: "nav.dashboard", href: "/", icon: LayoutDashboard },
  { key: "nav.explore", href: "/explore", icon: Compass },
  { key: "nav.intelligence", href: "/intelligence", icon: Radar },
  { key: "nav.memory", href: "/memory", icon: BrainCircuit },
  { key: "nav.analyze", href: "/analyze", icon: Cpu },
  { key: "nav.history", href: "/history", icon: History },
  { key: "nav.reports", href: "/reports", icon: FileText },
  { key: "nav.settings", href: "/settings", icon: Settings },
  { key: "nav.about", href: "/about", icon: Info },
];

export function Navbar() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { t, language, setLanguage } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [replayTour, setReplayTour] = useState(false);
  const [userRole, setUserRole] = useState<string>("analyst");
  const [notifications, setNotifications] = useState([
    { id: 1, titleKey: "nav.engine_ready", descKey: "nav.engine_ready_desc", timeKey: "nav.just_now", read: false },
    { id: 2, titleKey: "nav.report_generated", descKey: "nav.report_generated_desc", timeKey: "nav.5m_ago", read: false },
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
        setIsMenuOpen(false);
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

  useEffect(() => {
    try {
      const raw = localStorage.getItem("satquery-user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.role) setUserRole(parsed.role);
      }
    } catch {}
  }, [pathname]);

  const handleSignOut = () => {
    localStorage.removeItem("satquery-token");
    localStorage.removeItem("satquery-user");
    localStorage.removeItem("satquery-auth");
    sessionStorage.removeItem("satquery-pending-user");
    setIsMenuOpen(false);
    router.push("/login");
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-white text-[#0b1628] border-b border-slate-200 dark:bg-[#071426] dark:text-white dark:border-white/10 transition-colors">
        <div className="mx-auto max-w-[1440px] px-2.5 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-1.5 sm:gap-4">
            {/* Left Corner: Medium Menu Icon + Logo */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10 transition-colors shrink-0"
                aria-label={t("nav.menu")}
                title={t("nav.menu")}
              >
                <img
                  src="/img/menu.png"
                  alt={t("nav.menu")}
                  className="h-5 w-5 sm:h-6 sm:w-6 object-contain dark:invert"
                />
              </button>

              <Link href="/" className="flex items-center gap-2 shrink-0 group select-none min-w-0">
                <div className="relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg overflow-hidden border border-slate-200 bg-[#071426] dark:border-cyan-400/30 dark:bg-[#0d213d] shrink-0">
                  <img
                    src="/img/logo.jpeg"
                    alt={t("brand.full")}
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="font-bold tracking-tight text-sm sm:text-base text-[#071426] dark:text-white truncate max-w-[92px] sm:max-w-none">
                  {t("brand.full")}
                </span>
              </Link>
            </div>

            {/* Right: Search, Language, Theme, Notifications, SQ Badge, Sign Out */}
            <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
              {/* Search Popover */}
              <div ref={searchRef} className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(!isSearchOpen);
                    setTimeout(() => searchInputRef.current?.focus(), 50);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:text-[#071426] hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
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
                          placeholder={t("nav.search_placeholder")}
                          className="w-full rounded-lg border border-border bg-secondary/50 pl-9 pr-12 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:outline-none"
                        />
                        <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground border border-border">
                          Enter
                        </kbd>
                      </div>
                    </form>

                    <div className="mt-2.5 pt-2 border-t border-border space-y-1">
                      <p className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        {t("nav.presets")}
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
                          {t("canvas.preset_urban")} ({t("ws.router_change")})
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
                          {t("ws.router_optical_sar")}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Language Switcher (EN / HI / TE) — visible on mobile 360px & desktop */}
              <div className="flex items-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 p-0.5 text-[10px] sm:text-[11px] font-semibold" role="group" aria-label={t("settings.language")}>
                {(
                  [
                    { code: "en" as Language, label: "EN" },
                    { code: "hi" as Language, label: "हि" },
                    { code: "te" as Language, label: "తె" },
                  ]
                ).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLanguage(item.code)}
                    aria-pressed={language === item.code}
                    className={`min-h-[30px] min-w-[26px] rounded-md px-1.5 sm:px-2 py-0.5 transition-colors ${
                      language === item.code
                        ? "bg-[#071426] text-white dark:bg-cyan-400 dark:text-[#071426]"
                        : "text-slate-600 dark:text-slate-300 hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:text-[#071426] hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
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
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:text-[#071426] hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                  aria-label={t("nav.notifications")}
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-cyan-500" />
                  )}
                </button>

                {isNotificationsOpen && (
                  <div className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-border bg-card text-foreground p-3 shadow-card-hover z-50">
                    <div className="flex items-center justify-between pb-2 border-b border-border">
                      <span className="text-xs font-semibold">{t("nav.notifications")}</span>
                      <button
                        type="button"
                        onClick={() => setNotifications((n) => n.map((item) => ({ ...item, read: true })))}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        {t("nav.mark_all_read")}
                      </button>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {notifications.map((n) => (
                        <div key={n.id} className="rounded-lg bg-secondary/50 p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              {t(n.titleKey)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">{t(n.timeKey)}</span>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-1">{t(n.descKey)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-white/15" />

              {/* SQ Badge & Sign Out */}
              <Link
                href="/settings"
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-[#071426] text-cyan-200 border border-[#071426] dark:bg-[#10294a] dark:border-cyan-400/30 text-[11px] font-semibold tracking-wide hover:opacity-90 transition-opacity"
                title={t("settings.title")}
                aria-label={t("settings.title")}
              >
                SQ
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:text-[#071426] hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
                title={t("nav.signout")}
                aria-label={t("nav.signout")}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Left-Side Navigation Drawer (Opened via Menu Icon) */}
      {isMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setIsMenuOpen(false)}
            aria-hidden="true"
          />

          {/* Left Drawer Panel */}
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white text-[#0b1628] border-r border-slate-200 dark:bg-[#071426] dark:text-white dark:border-white/10 shadow-2xl font-sans">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-white/10">
              <Link
                href="/"
                onClick={() => setIsMenuOpen(false)}
                className="flex items-center gap-2.5"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg overflow-hidden bg-[#071426] dark:bg-[#0d213d] border border-slate-200 dark:border-cyan-400/30">
                  <img
                    src="/img/logo.jpeg"
                    alt={t("brand.full")}
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="font-bold tracking-tight text-base">
                  {t("brand.full")}
                </span>
              </Link>

              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#071426] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white transition-colors"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Section navigation">
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-400">
                {t("nav.navigation")}
              </p>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[#071426] text-white dark:bg-cyan-500/15 dark:text-cyan-300"
                        : "text-slate-700 hover:bg-slate-100 hover:text-[#071426] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t(item.key)}</span>
                  </Link>
                );
              })}
              {userRole === "admin" && (
                <Link
                  href="/audit"
                  onClick={() => setIsMenuOpen(false)}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    pathname.startsWith("/audit")
                      ? "bg-[#071426] text-white dark:bg-cyan-500/15 dark:text-cyan-300"
                      : "text-slate-700 hover:bg-slate-100 hover:text-[#071426] dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <Shield className="h-4 w-4 shrink-0" />
                  <span>{t("nav.audit")}</span>
                </Link>
              )}
            </nav>

            <div className="border-t border-slate-200 dark:border-white/10 p-3 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  setReplayTour(true);
                }}
                className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-primary" />
                <span>{t("nav.replay_onboarding")}</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>{t("nav.signout")}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <OnboardingModal forceOpen={replayTour} onClose={() => setReplayTour(false)} />
    </>
  );
}
