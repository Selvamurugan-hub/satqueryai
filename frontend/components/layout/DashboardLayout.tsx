"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const AUTH_ROUTES = ["/welcome", "/login", "/otp", "/portal-info", "/portal-about"];

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = AUTH_ROUTES.includes(pathname);
  const [isAuthorized, setIsAuthorized] = useState<boolean>(isAuthPage);

  useEffect(() => {
    if (isAuthPage) {
      setIsAuthorized(true);
      return;
    }
    const authRaw = localStorage.getItem("satquery-auth");
    if (!authRaw) {
      setIsAuthorized(false);
      router.replace("/welcome");
    } else {
      setIsAuthorized(true);
    }
  }, [isAuthPage, pathname, router]);

  if (isAuthPage) {
    return <>{children}</>;
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#071426] text-white text-xs font-mono">
        Redirecting to sign in...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Navbar />
      <main className="flex-1 w-full flex flex-col">
        <div className="flex-1 w-full">{children}</div>
        <Footer />
      </main>
    </div>
  );
}
