"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, User, ArrowRight, Compass } from "lucide-react";
import { loginUser } from "@/lib/api";

const SECTORS = [
  "Disaster management",
  "Forestry",
  "Urban planning",
  "Agriculture",
  "Water resources",
  "Ports and coastal management",
];

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sector, setSector] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setError("Please enter your username.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const data = await loginUser(trimmedUser, password);
      localStorage.setItem("satquery-token", data.access_token);
      localStorage.setItem(
        "satquery-user",
        JSON.stringify({ username: data.username, role: data.role })
      );
      localStorage.setItem(
        "satquery-auth",
        JSON.stringify({ username: data.username, role: data.role, sector: sector || "General" })
      );
      router.push("/");
    } catch (err: any) {
      setError(err.message || "Invalid username or password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-[#0b1628]">
      {/* Left Panel: India Satellite Map & Branding */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden bg-[#071426] p-10 text-white">
        <div
          className="absolute inset-0 bg-cover bg-[center_58%] scale-85 brightness-110 contrast-105 saturate-110"
          style={{ backgroundImage: "url('/img/india.png')" }}
          aria-hidden="true"
        />
        {/* Subtle top & bottom gradient scrims for crisp text readability */}
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#071426]/80 via-transparent to-[#071426]/90"
          aria-hidden="true"
        />

        {/* Top-left Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/img/logo.jpeg"
            alt="SatQuery AI"
            className="h-10 w-10 rounded-xl object-cover border border-white/15"
          />
          <span className="text-xl font-bold tracking-tight text-white">
            SatQuery AI
          </span>
        </div>

        {/* Bottom-left Tagline */}
        <div className="relative z-10 max-w-lg space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Ask questions about satellite imagery
          </h2>
          <p className="text-sm sm:text-base text-slate-200/90">
            Explore scenes and compare changes over time.
          </p>
        </div>
      </div>

      {/* Right Panel: Clean Sign-in Form */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white">
        <div className="mx-auto w-full max-w-sm space-y-7">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/img/logo.jpeg"
              alt="SatQuery AI"
              className="h-9 w-9 rounded-lg object-cover"
            />
            <span className="text-lg font-bold tracking-tight text-[#071426]">
              SatQuery AI
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#071426]">
              Sign in to SatQuery AI
            </h1>
            <p className="text-sm text-slate-500">
              Enter your username and password to receive a verification code.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-xs font-semibold text-[#0b1628]"
              >
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-[#0b1628] placeholder:text-slate-400 focus:border-[#0284c7] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-[#0b1628]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-10 py-2.5 text-sm text-[#0b1628] placeholder:text-slate-400 focus:border-[#0284c7] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sector"
                className="block text-xs font-semibold text-[#0b1628]"
              >
                Select sector
              </label>
              <div className="relative">
                <Compass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <select
                  id="sector"
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className={`w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm focus:border-[#0284c7] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 transition-all ${
                    sector ? "text-[#0b1628]" : "text-slate-400"
                  }`}
                >
                  <option value="" disabled>
                    Choose your sector
                  </option>
                  {SECTORS.map((item) => (
                    <option key={item} value={item} className="text-[#0b1628]">
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#071426] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0d213d] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/40 disabled:opacity-60 transition-colors"
            >
              <span>{isSubmitting ? "Sending OTP..." : "Login"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
