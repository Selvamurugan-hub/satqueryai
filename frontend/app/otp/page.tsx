"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";
import { OrbitalLoader } from "@/components/auth/OrbitalLoader";
import { useLanguage, type Language } from "@/lib/i18n";

const DEFAULT_OTP = "123456";
const OTP_TIMEOUT_SECONDS = 30;

const OTP_COPY: Record<Language, any> = {
  en: {
    back: "Back to sign in",
    sending: "Sending verification code...",
    verifyingLoader: "Verifying account...",
    resendSent: "A new 6-digit verification code has been sent.",
    errIncomplete: "Please enter all 6 digits of the verification code.",
    errExpired: "Verification code expired. Please click Resend code.",
    errInvalid: "Invalid verification code. Please enter 123456.",
    title: "Verify your identity",
    subtitlePrefix: "Enter the 6-digit verification code sent for",
    codeLabel: "Verification code",
    expired: "Expired",
    demoOtp: "Default demo OTP:",
    verifying: "Verifying...",
    submit: "Verify & continue",
    didntGet: "Didn't receive the code?",
    resendIn: "Resend in",
    resend: "Resend code",
    changeAccount: "Change account",
  },
  hi: {
    back: "साइन इन पर वापस जाएँ",
    sending: "सत्यापन कोड भेजा जा रहा है...",
    verifyingLoader: "खाता सत्यापित हो रहा है...",
    resendSent: "एक नया 6-अंकीय सत्यापन कोड भेजा गया है।",
    errIncomplete: "कृपया सत्यापन कोड के सभी 6 अंक दर्ज करें।",
    errExpired: "सत्यापन कोड समाप्त हो गया है। कृपया पुनः भेजें पर क्लिक करें।",
    errInvalid: "अमान्य सत्यापन कोड। कृपया 123456 दर्ज करें।",
    title: "अपनी पहचान सत्यापित करें",
    subtitlePrefix: "इसके लिए भेजा गया 6-अंकीय सत्यापन कोड दर्ज करें:",
    codeLabel: "सत्यापन कोड",
    expired: "समाप्त",
    demoOtp: "डिफ़ॉल्ट डेमो कोड:",
    verifying: "सत्यापित हो रहा है...",
    submit: "सत्यापित करें और आगे बढ़ें",
    didntGet: "कोड नहीं मिला?",
    resendIn: "पुनः भेजें",
    resend: "कोड पुनः भेजें",
    changeAccount: "खाता बदलें",
  },
  te: {
    back: "సైన్ ఇన్‌కు తిరిగి వెళ్ళండి",
    sending: "ధృవీకరణ కోడ్ పంపబడుతోంది...",
    verifyingLoader: "ఖాతా ధృవీకరించబడుతోంది...",
    resendSent: "కొత్త 6-అంకెల ధృవీకరణ కోడ్ పంపబడింది.",
    errIncomplete: "దయచేసి ధృవీకరణ కోడ్ యొక్క మొత్తం 6 అంకెలను నమోదు చేయండి.",
    errExpired: "ధృవీకరణ కోడ్ గడువు ముగిసింది. దయచేసి మళ్లీ పంపండిపై క్లిక్ చేయండి.",
    errInvalid: "తప్పు ధృవీకరణ కోడ్. దయచేసి 123456 నమోదు చేయండి.",
    title: "మీ గుర్తింపును ధృవీకరించండి",
    subtitlePrefix: "దీని కోసం పంపిన 6-అంకెల ధృవీకరణ కోడ్ నమోదు చేయండి:",
    codeLabel: "ధృవీకరణ కోడ్",
    expired: "గడువు ముగిసింది",
    demoOtp: "డిఫాల్ట్ డెమో కోడ్:",
    verifying: "ధృవీకరిస్తోంది...",
    submit: "ధృవీకరించి కొనసాగండి",
    didntGet: "కోడ్ అందలేదా?",
    resendIn: "మళ్లీ పంపండి",
    resend: "కోడ్ మళ్లీ పంపండి",
    changeAccount: "ఖాతా మార్చండి",
  },
};

export default function OtpVerificationPage() {
  const { language } = useLanguage();
  const c = OTP_COPY[language];
  const router = useRouter();
  const [username, setUsername] = useState<string>("analyst1");
  const [role, setRole] = useState<string>("analyst");
  const [sector, setSector] = useState<string>("General");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [secondsLeft, setSecondsLeft] = useState<number>(OTP_TIMEOUT_SECONDS);
  const [error, setError] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [isResending, setIsResending] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const raw = sessionStorage.getItem("satquery-pending-user");
    if (!raw) {
      router.replace("/login");
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.username) setUsername(parsed.username);
      if (parsed?.role) setRole(parsed.role);
      if (parsed?.sector) setSector(parsed.sector);
    } catch {
      router.replace("/login");
      return;
    }
    inputRefs.current[0]?.focus();
  }, [router]);

  useEffect(() => {
    if (secondsLeft <= 0 || isResending) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, isResending]);

  const handleChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      setDigits(next);
      return;
    }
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
    if (index < 5) inputRefs.current[index + 1]?.focus();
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
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setDigits(next);
    setError(null);
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleResend = () => {
    if (secondsLeft > 0 || isResending) return;
    setIsResending(true);
    setError(null);
    setResendNotice(null);

    setTimeout(() => {
      setDigits(["", "", "", "", "", ""]);
      setSecondsLeft(OTP_TIMEOUT_SECONDS);
      setIsResending(false);
      setResendNotice(c.resendSent);
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
    }, 1200);
  };

  const handleChangeAccount = () => {
    sessionStorage.removeItem("satquery-pending-user");
    localStorage.removeItem("satquery-token");
    localStorage.removeItem("satquery-user");
    localStorage.removeItem("satquery-auth");
    router.replace("/login");
  };

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const code = digits.join("");
    if (code.length < 6) {
      setError(c.errIncomplete);
      return;
    }
    if (secondsLeft <= 0) {
      setError(c.errExpired);
      return;
    }
    if (code !== DEFAULT_OTP) {
      setError(c.errInvalid);
      return;
    }

    setError(null);
    setIsVerifying(true);
    localStorage.setItem(
      "satquery-auth",
      JSON.stringify({ username, role, sector, authenticatedAt: Date.now() })
    );
    sessionStorage.removeItem("satquery-pending-user");
    router.replace("/");
  };

  return (
    <div
      className="relative min-h-screen w-full flex items-center justify-center px-4 py-10 overflow-hidden bg-[#071426]"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      <div
        className="absolute inset-0 bg-cover bg-center brightness-105 contrast-105"
        style={{ backgroundImage: "url('/img/India_login.png')" }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-[#050d1a]/35 backdrop-blur-[1px]"
        aria-hidden="true"
      />

      {isResending ? (
        <OrbitalLoader label={c.sending} />
      ) : isVerifying ? (
        <OrbitalLoader label={c.verifyingLoader} />
      ) : (
        <div className="relative z-10 w-full max-w-[460px] rounded-none bg-white px-7 py-7 sm:px-9 sm:py-8 text-[#0b1628] shadow-2xl border border-slate-200">
          <div className="mb-4">
            <button
              type="button"
              onClick={handleChangeAccount}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#071426] hover:text-[#0284c7] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{c.back}</span>
            </button>
          </div>

          <div className="text-center space-y-2 mb-6">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#071426]">
              {c.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {c.subtitlePrefix}{" "}
              <span className="font-bold text-[#071426]">{username}</span>.
            </p>
          </div>

          <form onSubmit={handleVerify} className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-[#0b1628]">{c.codeLabel}</label>
                <span
                  className={`text-xs font-mono font-bold tabular-nums ${
                    secondsLeft <= 10 ? "text-rose-600" : "text-teal-700"
                  }`}
                >
                  {secondsLeft > 0 ? `00:${String(secondsLeft).padStart(2, "0")}` : c.expired}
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
                    aria-label={`${c.codeLabel} ${idx + 1}`}
                    className="h-12 w-full rounded-none border border-slate-300 bg-white text-center text-lg font-bold text-[#071426] tabular-nums focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 transition-colors"
                  />
                ))}
              </div>

              <p className="text-[11px] text-slate-500">
                {c.demoOtp}{" "}
                <span className="font-mono font-bold text-[#071426]">123456</span>
              </p>
            </div>

            {error && (
              <div className="rounded-none border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
                {error}
              </div>
            )}

            {resendNotice && !error && (
              <div className="rounded-none border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                {resendNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full flex items-center justify-center gap-2 rounded-none bg-[#071426] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#0d213d] focus:outline-none focus:ring-2 focus:ring-[#0284c7]/40 disabled:opacity-60 transition-colors"
            >
              <span>{isVerifying ? c.verifying : c.submit}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <div className="text-slate-600">
                {c.didntGet}{" "}
                {secondsLeft > 0 ? (
                  <span className="font-medium text-slate-400 tabular-nums">
                    {c.resendIn} {secondsLeft}s
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 underline underline-offset-2 hover:text-teal-800"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>{c.resend}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleChangeAccount}
                className="font-semibold text-[#0284c7] hover:underline"
              >
                {c.changeAccount}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
