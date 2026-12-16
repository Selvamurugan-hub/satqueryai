"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, RotateCw } from "lucide-react";

const DEFAULT_OTP = "123456";
const OTP_TIMEOUT_SECONDS = 30;

export default function OtpVerificationPage() {
  const router = useRouter();
  const [username, setUsername] = useState<string>("analyst");
  const [sector, setSector] = useState<string>("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [secondsLeft, setSecondsLeft] = useState<number>(OTP_TIMEOUT_SECONDS);
  const [error, setError] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Read pending username from sessionStorage and focus first OTP box
  useEffect(() => {
    const raw = sessionStorage.getItem("satquery-pending-user");
    if (!raw) {
      router.replace("/login");
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.username) setUsername(parsed.username);
      if (parsed?.sector) setSector(parsed.sector);
    } catch {
      router.replace("/login");
      return;
    }
    inputRefs.current[0]?.focus();
  }, [router]);

  // 30-second countdown timer
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const handleChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      setDigits(next);
      return;
    }

    // Support pasting or multi-char entry
    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6 - index && i < clean.length; i++) {
        next[index + i] = clean[i];
      }
      setDigits(next);
      setError(null);
      const focusIdx = Math.min(index + clean.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    setError(null);

    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setError(null);
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleResend = () => {
    if (secondsLeft > 0) return;
    setDigits(["", "", "", "", "", ""]);
    setSecondsLeft(OTP_TIMEOUT_SECONDS);
    setError(null);
    setResendNotice("A new 6-digit verification code has been sent.");
    inputRefs.current[0]?.focus();
  };

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const code = digits.join("");
    if (code.length < 6) {
      setError("Please enter all 6 digits of the verification code.");
      return;
    }
    if (secondsLeft <= 0) {
      setError("Verification code expired. Please click Resend code.");
      return;
    }
    if (code !== DEFAULT_OTP) {
      setError("Invalid verification code. Please enter 123456.");
      return;
    }

    setError(null);
    setIsVerifying(true);
    localStorage.setItem(
      "satquery-auth",
      JSON.stringify({ username, sector, authenticatedAt: Date.now() })
    );
    sessionStorage.removeItem("satquery-pending-user");
    router.push("/");
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-[#0b1628]">
      {/* Left Panel: India Satellite Map & Branding */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden bg-[#071426] p-10 text-white">
        <div
          className="absolute inset-0 bg-cover bg-center brightness-110 contrast-105 saturate-110"
          style={{ backgroundImage: "url('/img/india.png')" }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#071426]/80 via-transparent to-[#071426]/90"
          aria-hidden="true"
        />

        {/* Top-left Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/img/logo.png"
            alt="SatQuery AI"
            className="h-10 w-10 rounded-xl object-contain bg-[#071426]/60 p-1 border border-white/15"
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

      {/* Right Panel: 6-Digit OTP Verification */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white">
        <div className="mx-auto w-full max-w-sm space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src="/img/logo.png"
              alt="SatQuery AI"
              className="h-9 w-9 rounded-lg object-contain bg-[#071426] p-1"
            />
            <span className="text-lg font-bold tracking-tight text-[#071426]">
              SatQuery AI
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#071426]">
              Verify your account
            </h1>
            <p className="text-sm text-slate-500">
              Enter the 6-digit code sent for{" "}
              <span className="font-semibold text-[#071426]">{username}</span>
            </p>
          </div>

          <form onSubmit={handleVerify} className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-[#0b1628]">
                  Verification code
                </label>
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    secondsLeft <= 10 ? "text-rose-600" : "text-[#0284c7]"
                  }`}
                >
                  {secondsLeft > 0 ? `00:${String(secondsLeft).padStart(2, "0")}` : "Expired"}
                </span>
              </div>

              <div className="grid grid-cols-6 gap-2.5" onPaste={handlePaste}>
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    aria-label={`OTP digit ${idx + 1}`}
                    className="h-12 w-full rounded-lg border border-slate-300 bg-white text-center text-lg font-bold text-[#071426] tabular-nums focus:border-[#0284c7] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/25 transition-all"
                  />
                ))}
              </div>

              <p className="text-[11px] text-slate-400">
                Default demo OTP: <span className="font-mono font-semibold text-slate-600">123456</span>
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                {error}
              </div>
            )}

            {resendNotice && !error && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                {resendNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#071426] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0d213d] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/40 disabled:opacity-60 transition-colors"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{isVerifying ? "Verifying..." : "Verify and sign in"}</span>
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <div className="text-slate-500">
                Didn&apos;t get a code?{" "}
                {secondsLeft > 0 ? (
                  <span className="font-medium text-slate-400 tabular-nums">
                    Resend in {secondsLeft}s
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    className="inline-flex items-center gap-1 font-semibold text-[#0284c7] hover:underline"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Resend code</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => router.push("/login")}
                className="font-semibold text-[#0284c7] hover:underline"
              >
                Change account
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
