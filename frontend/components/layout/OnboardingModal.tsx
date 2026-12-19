"use client";

import React, { useEffect, useState } from "react";
import { X, Sparkles, ArrowRight, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

const STORAGE_KEY = "satquery-onboarding-done";

interface OnboardingModalProps {
  forceOpen?: boolean;
  onClose?: () => void;
}

export function OnboardingModal({ forceOpen = false, onClose }: OnboardingModalProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  const steps = [
    { title: t("onboard.step1.title"), body: t("onboard.step1.body") },
    { title: t("onboard.step2.title"), body: t("onboard.step2.body") },
    { title: t("onboard.step3.title"), body: t("onboard.step3.body") },
    { title: t("onboard.step4.title"), body: t("onboard.step4.body") },
    { title: t("onboard.step5.title"), body: t("onboard.step5.body") },
  ];

  useEffect(() => {
    if (forceOpen) {
      setStep(0);
      setOpen(true);
      return;
    }
    const done = localStorage.getItem(STORAGE_KEY);
    if (!done) {
      setOpen(true);
    }
  }, [forceOpen]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const finish = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setOpen(false);
    onClose?.();
  };

  if (!open) return null;

  const current = steps[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Sparkles className="h-4 w-4" />
            <span>{t("brand.full")} ({step + 1}/{steps.length})</span>
          </span>
          <button
            type="button"
            onClick={finish}
            aria-label={t("onboard.skip")}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h2 id="onboarding-title" className="text-base font-bold text-foreground">
            {current.title}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {current.body}
          </p>
        </div>

        <div className="flex items-center gap-1.5 pt-1">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full ${
                i <= step ? "bg-primary" : "bg-muted"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={finish}
            className="min-h-[44px] px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {t("onboard.skip")}
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-secondary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t("onboard.back")}</span>
              </button>
            )}
            {step < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <span>{t("onboard.next")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <span>{t("onboard.done")}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
