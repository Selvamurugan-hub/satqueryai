"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, User, ArrowRight, Compass } from "lucide-react";
import { loginUser } from "@/lib/api";
import { OrbitalLoader } from "@/components/auth/OrbitalLoader";

const SECTORS = [
  "Disaster management",
  "Forestry",
  "Urban planning",
  "Agriculture",
  "Water resources",
  "Ports and coastal management",
];

interface FieldErrors {
  username?: string;
  password?: string;
  sector?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sector, setSector] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = username.trim();
    const nextErrors: FieldErrors = {};

    if (!trimmedUser) {
      nextErrors.username = "Username is required.";
    }
    if (!password) {
      nextErrors.password = "Password is required.";
    }
    if (!sector) {
      nextErrors.sector = "Please select a sector.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("Please complete all required fields before signing in.");
      return;
    }

    setFieldErrors({});
    setError(null);
    setIsSubmitting(true);

    try {
      const data = await loginUser(trimmedUser, password);
      localStorage.setItem("satquery-token", data.access_token);
      localStorage.setItem(
        "satquery-user",
        JSON.stringify({ username: data.username, role: data.role })
      );
      sessionStorage.setItem(
        "satquery-pending-user",
        JSON.stringify({
          username: data.username,
          role: data.role,
          sector,
          startedAt: Date.now(),
        })
      );
      setTimeout(() => {
        router.push("/otp");
      }, 1200);
    } catch (err: any) {
      setError(err.message || "Invalid username or password.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="relative min-h-screen w-full flex items-center justify-center px-4 py-10 overflow-hidden bg-[#071426]"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      {/* Full-Screen Satellite Background Image */}
      <div
        className="absolute inset-0 bg-cover bg-center brightness-105 contrast-105"
        style={{ backgroundImage: "url('/img/India_login.png')" }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-[#050d1a]/35 backdrop-blur-[1px]"
        aria-hidden="true"
      />

      {isSubmitting ? (
        <OrbitalLoader label="Sending verification code..." />
      ) : (
        /* Centered Sharp-Cornered Login Box */
        <div className="relative z-10 w-full max-w-[440px] rounded-none bg-white px-7 py-8 sm:px-9 sm:py-10 text-[#0b1628] shadow-2xl border border-slate-200">
          {/* Top Accent Line */}
          <div className="mx-auto mb-5 h-0.5 w-16 bg-teal-600" aria-hidden="true" />

          <div className="text-center space-y-2 mb-6">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#071426]">
              Sign in to SatQuery AI
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Enter your username and password to receive a verification code.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="username"
                className="block text-xs font-bold text-[#0b1628]"
              >
                Username <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <User
                  className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${
                    fieldErrors.username ? "text-rose-500" : "text-slate-400"
                  }`}
                />
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUsername(val);
                    if (fieldErrors.username) {
                      setFieldErrors((prev) => ({ ...prev, username: undefined }));
                    }
                    if (error && val.trim() && password && sector) {
                      setError(null);
                    }
                  }}
                  placeholder="Enter your username"
                  className={`w-full rounded-none border bg-white pl-9 pr-3.5 py-2.5 text-sm text-[#0b1628] placeholder:text-slate-400 focus:outline-none focus:ring-1 transition-colors ${
                    fieldErrors.username
                      ? "border-rose-500 focus:border-rose-600 focus:ring-rose-500"
                      : "border-slate-300 focus:border-[#0284c7] focus:ring-[#0284c7]"
                  }`}
                />
              </div>
              {fieldErrors.username && (
                <p className="text-[11px] font-semibold text-rose-600">
                  {fieldErrors.username}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="block text-xs font-bold text-[#0b1628]"
              >
                Password <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Lock
                  className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${
                    fieldErrors.password ? "text-rose-500" : "text-slate-400"
                  }`}
                />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPassword(val);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                    if (error && username.trim() && val && sector) {
                      setError(null);
                    }
                  }}
                  placeholder="Enter your password"
                  className={`w-full rounded-none border bg-white pl-9 pr-10 py-2.5 text-sm text-[#0b1628] placeholder:text-slate-400 focus:outline-none focus:ring-1 transition-colors ${
                    fieldErrors.password
                      ? "border-rose-500 focus:border-rose-600 focus:ring-rose-500"
                      : "border-slate-300 focus:border-[#0284c7] focus:ring-[#0284c7]"
                  }`}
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
              {fieldErrors.password && (
                <p className="text-[11px] font-semibold text-rose-600">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sector"
                className="block text-xs font-bold text-[#0b1628]"
              >
                Select sector <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Compass
                  className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none ${
                    fieldErrors.sector ? "text-rose-500" : "text-slate-400"
                  }`}
                />
                <select
                  id="sector"
                  value={sector}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSector(val);
                    if (fieldErrors.sector) {
                      setFieldErrors((prev) => ({ ...prev, sector: undefined }));
                    }
                    if (error && username.trim() && password && val) {
                      setError(null);
                    }
                  }}
                  className={`w-full rounded-none border bg-white pl-9 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-1 transition-colors ${
                    fieldErrors.sector
                      ? "border-rose-500 focus:border-rose-600 focus:ring-rose-500"
                      : "border-slate-300 focus:border-[#0284c7] focus:ring-[#0284c7]"
                  } ${sector ? "text-[#0b1628]" : "text-slate-400"}`}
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
              {fieldErrors.sector && (
                <p className="text-[11px] font-semibold text-rose-600">
                  {fieldErrors.sector}
                </p>
              )}
            </div>

            {error && (
              <div className="rounded-none border border-rose-400 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 rounded-none bg-[#071426] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#0d213d] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/40 disabled:opacity-60 transition-colors"
            >
              <span>{isSubmitting ? "Sending OTP..." : "Login"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
