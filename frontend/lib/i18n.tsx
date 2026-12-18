"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Language = "en" | "hi" | "ta";

const DICTIONARY: Record<Language, Record<string, string>> = {
  en: {
    "nav.dashboard": "Dashboard",
    "nav.explore": "Explore",
    "nav.intelligence": "Cross-Sensor",
    "nav.memory": "Earth Memory",
    "nav.analyze": "Analysis Studio",
    "nav.history": "History",
    "nav.reports": "Reports",
    "nav.settings": "Settings",
    "nav.about": "About & Architecture",
    "settings.title": "Settings & Integrations",
    "settings.subtitle": "Configure workspace preferences, live satellite provider health, and API keys.",
    "settings.tab.profile": "Profile",
    "settings.tab.preferences": "Preferences",
    "settings.tab.sources": "Data Sources",
    "settings.tab.notifications": "Notifications",
    "settings.tab.integrations": "Integrations",
    "settings.tab.api": "API Access",
    "settings.theme": "Theme",
    "settings.language": "Interface Language",
    "settings.save": "Save Preferences",
    "settings.recheck": "Re-check",
  },
  hi: {
    "nav.dashboard": "डैशबोर्ड",
    "nav.explore": "अन्वेषण",
    "nav.intelligence": "क्रॉस-सेंसर",
    "nav.memory": "अर्थ मेमोरी",
    "nav.analyze": "विश्लेषण स्टूडियो",
    "nav.history": "इतिहास",
    "nav.reports": "रिपोर्ट",
    "nav.settings": "सेटिंग्स",
    "nav.about": "परिचय और संरचना",
    "settings.title": "सेटिंग्स और एकीकरण",
    "settings.subtitle": "कार्यक्षेत्र प्राथमिकताएँ, सैटेलाइट प्रदाता स्थिति और API कुंजियाँ प्रबंधित करें।",
    "settings.tab.profile": "प्रोफ़ाइल",
    "settings.tab.preferences": "प्राथमिकताएँ",
    "settings.tab.sources": "डेटा स्रोत",
    "settings.tab.notifications": "सूचनाएँ",
    "settings.tab.integrations": "एकीकरण",
    "settings.tab.api": "API पहुँच",
    "settings.theme": "थीम",
    "settings.language": "इंटरफ़ेस भाषा",
    "settings.save": "प्राथमिकताएँ सहेजें",
    "settings.recheck": "पुनः जाँचें",
  },
  ta: {
    "nav.dashboard": "முகப்பு",
    "nav.explore": "ஆய்வு",
    "nav.intelligence": "குறுக்கு-சென்சார்",
    "nav.memory": "பூமி நினைவகம்",
    "nav.analyze": "பகுப்பாய்வு கூடம்",
    "nav.history": "வரலாறு",
    "nav.reports": "அறிக்கைகள்",
    "nav.settings": "அமைப்புகள்",
    "nav.about": "கட்டமைப்பு",
    "settings.title": "அமைப்புகள் & இணைப்புகள்",
    "settings.subtitle": "விருப்பங்கள், செயற்கைக்கோள் வழங்குநர் நிலை மற்றும் API விசைகளை நிர்வகிக்கவும்.",
    "settings.tab.profile": "சுயவிவரம்",
    "settings.tab.preferences": "விருப்பங்கள்",
    "settings.tab.sources": "தரவு மூலங்கள்",
    "settings.tab.notifications": "அறிவிப்புகள்",
    "settings.tab.integrations": "இணைப்புகள்",
    "settings.tab.api": "API அணுகல்",
    "settings.theme": "தீம்",
    "settings.language": "இடைமுக மொழி",
    "settings.save": "விருப்பங்களை சேமி",
    "settings.recheck": "மீண்டும் சரிபார்",
  },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en");

  useEffect(() => {
    const saved = localStorage.getItem("satquery-lang") as Language | null;
    if (saved === "en" || saved === "hi" || saved === "ta") {
      setLanguageState(saved);
    }
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem("satquery-lang", lang);
  };

  const t = (key: string): string => {
    return DICTIONARY[language]?.[key] || DICTIONARY.en[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: "en" as Language,
      setLanguage: () => {},
      t: (key: string) => DICTIONARY.en[key] || key,
    };
  }
  return ctx;
}
