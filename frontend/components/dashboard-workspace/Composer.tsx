"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Mic, MicOff, Paperclip } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

interface ComposerProps {
  query: string;
  setQuery: (q: string) => void;
  onSend: () => void;
  onAddRasterClick: () => void;
  isLoading: boolean;
  suggestions: string[];
  onSuggestionSelect: (text: string) => void;
}

export function Composer({
  query,
  setQuery,
  onSend,
  onAddRasterClick,
  isLoading,
  suggestions,
  onSuggestionSelect,
}: ComposerProps) {
  const { t, language } = useLanguage();
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const win = window as any;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (SpeechRec) {
      setSpeechSupported(true);
      const rec = new SpeechRec();
      rec.lang = language === "hi" ? "hi-IN" : language === "te" ? "te-IN" : "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setQuery(query ? `${query} ${transcript}` : transcript);
        }
      };
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      recognitionRef.current = rec;
    }
  }, [query, setQuery, language]);

  const toggleVoice = () => {
    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setIsListening(true);
      recognitionRef.current.start();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (query.trim() && !isLoading) {
        onSend();
      }
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Suggestion chips row: 3 visible at a time, scroll horizontally for more */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" role="region" aria-label="Suggested prompts">
        {suggestions.map((sq) => (
          <button
            key={sq}
            type="button"
            onClick={() => onSuggestionSelect(sq)}
            disabled={isLoading}
            className="flex-shrink-0 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none disabled:opacity-50"
          >
            {sq}
          </button>
        ))}
      </div>

      {/* Composer card */}
      <div className="rounded-xl border border-input bg-background p-2.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-ring transition-colors motion-reduce:transition-none">
        <textarea
          rows={2}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t("dash.ask_placeholder")}
          disabled={isLoading}
          aria-label={t("dash.ask_placeholder")}
          className="w-full resize-none bg-transparent text-[13px] font-normal text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onAddRasterClick}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none disabled:opacity-50"
          >
            <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{t("dash.add_raster")}</span>
          </button>

          <div className="flex items-center gap-1.5">
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={isListening ? "Stop voice input" : "Start voice input"}
                disabled={isLoading}
                className={`flex h-[30px] w-[30px] items-center justify-center rounded-lg border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isListening
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onSend}
              disabled={!query.trim() || isLoading}
              aria-label="Send query"
              className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
