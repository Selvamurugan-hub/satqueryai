import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { Language } from "./i18n";

export type AlertSeverity = "info" | "success" | "warning" | "critical";

export const ALERT_STYLE: Record<
  AlertSeverity,
  { icon: typeof Info; containerClass: string; iconClass: string }
> = {
  info: {
    icon: Info,
    containerClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200",
    iconClass: "text-cyan-600 dark:text-cyan-400",
  },
  success: {
    icon: CheckCircle2,
    containerClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
    iconClass: "text-emerald-600 dark:text-emerald-400",
  },
  warning: {
    icon: AlertTriangle,
    containerClass: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200",
    iconClass: "text-amber-600 dark:text-amber-400",
  },
  critical: {
    icon: AlertCircle,
    containerClass: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200",
    iconClass: "text-rose-600 dark:text-rose-400",
  },
};

export function playAlertTone(severity: AlertSeverity): void {
  if (typeof window === "undefined") return;
  if (localStorage.getItem("satquery-sound") === "false") return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freqs: Record<AlertSeverity, number> = {
      info: 520,
      success: 660,
      warning: 440,
      critical: 310,
    };
    osc.type = severity === "critical" ? "sawtooth" : "sine";
    osc.frequency.value = freqs[severity];
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (severity === "critical" ? 0.32 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (severity === "critical" ? 0.33 : 0.19));
  } catch {
    // Ignore audio context errors in restricted environments
  }
}

const LANG_TO_BCP47: Record<Language, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
};

export function speakText(
  text: string,
  language: Language
): { ok: boolean; fallbackMessage?: string } {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { ok: false, fallbackMessage: "Speech synthesis is not supported in this browser." };
  }
  const synth = window.speechSynthesis;
  const targetLang = LANG_TO_BCP47[language] || "en-IN";

  const pickAndSpeak = () => {
    const voices = synth.getVoices();
    const prefix = targetLang.split("-")[0].toLowerCase();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));

    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = targetLang;
    if (match) utter.voice = match;
    synth.speak(utter);
    return Boolean(match);
  };

  const voices = synth.getVoices();
  if (voices.length === 0) {
    synth.addEventListener("voiceschanged", () => pickAndSpeak(), { once: true });
    pickAndSpeak();
    return { ok: true };
  }

  const found = pickAndSpeak();
  if (!found && language !== "en") {
    const msg =
      language === "hi"
        ? `इस डिवाइस पर ${targetLang} आवाज़ इंस्टॉल नहीं है; ब्राउज़र की डिफ़ॉल्ट आवाज़ उपयोग हो रही है।`
        : language === "te"
        ? `ఈ పరికరంలో ${targetLang} వాయిస్ ఇన్‌స్టాల్ చేయబడలేదు; బ్రౌజర్ డిఫాల్ట్ వాయిస్ ఉపయోగించబడుతోంది.`
        : `No ${targetLang} OS voice installed; using browser default voice.`;
    return {
      ok: true,
      fallbackMessage: msg,
    };
  }
  return { ok: true };
}
