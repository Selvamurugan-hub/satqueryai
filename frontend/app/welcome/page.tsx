"use client";

import React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useLanguage, type Language } from "@/lib/i18n";

const EarthGlobe = dynamic(
  () => import("@/components/welcome/EarthGlobe").then((m) => m.EarthGlobe),
  { ssr: false }
);

const WELCOME_COPY: Record<Language, any> = {
  en: {
    topSub1: "Intelligent Earth Observation",
    topSub2: "Satellite Image Analytics Portal",
    about: "About",
    login: "Login",
    readMore: "Read More",
    capabilitiesTitle: "Platform Capabilities",
    highlights: [
      "Optical, Multispectral & SAR Radar Analysis",
      "Bi-Temporal Change Detection (SSIM & Otsu)",
      "Interactive Before/After Split Comparison",
      "Downloadable Scientific PDF Reports",
    ],
    modalitiesBar: "Optical • Multispectral • SAR Radar",
    heroTitle: "Understand Earth from Space",
    heroSub: "Ask. Analyze. Discover.",
    cards: [
      {
        title: "Satellite Imagery",
        description: "Explore optical, multispectral and SAR data.",
        borderColor: "border-orange-500/75 hover:border-orange-400",
      },
      {
        title: "Natural Language Queries",
        description: "Ask questions and understand satellite imagery.",
        borderColor: "border-amber-400/75 hover:border-amber-300",
      },
      {
        title: "Geospatial Insights",
        description: "Visualize evidence and meaningful analytics.",
        borderColor: "border-rose-400/75 hover:border-rose-300",
      },
    ],
    newsTitle: "News & Events",
    news: [
      { title: "Cross-Sensor Optical + SAR Fusion Engine v2.0 Released", slug: "cross-sensor-fusion" },
      { title: "Earth Memory Temporal Indexing for Multi-Year Raster Change", slug: "earth-memory" },
      { title: "Live STAC Satellite Catalog Search & AOI Map Selection", slug: "stac-catalog" },
      { title: "Automated PDF Intelligence Reports with Visual Evidence", slug: "pdf-reports" },
      { title: "Natural Language VQA & Object Grounding Pipeline Active", slug: "vqa-grounding" },
    ],
    privacy: "Privacy Policy",
    terms: "Terms of Use",
  },
  hi: {
    topSub1: "बुद्धिमान पृथ्वी अवलोकन",
    topSub2: "सैटेलाइट छवि विश्लेषण पोर्टल",
    about: "परिचय",
    login: "लॉगिन",
    readMore: "और पढ़ें",
    capabilitiesTitle: "प्लेटफ़ॉर्म क्षमताएँ",
    highlights: [
      "ऑप्टिकल, मल्टीस्पेक्ट्रल और एसएआर रडार विश्लेषण",
      "दो-तिथि परिवर्तन पहचान (समानता और ओत्सु)",
      "इंटरैक्टिव पहले/बाद विभाजित तुलना",
      "डाउनलोड करने योग्य वैज्ञानिक पीडीएफ रिपोर्ट",
    ],
    modalitiesBar: "ऑप्टिकल • मल्टीस्पेक्ट्रल • एसएआर रडार",
    heroTitle: "अंतरिक्ष से पृथ्वी को समझें",
    heroSub: "पूछें। विश्लेषण करें। खोजें।",
    cards: [
      {
        title: "सैटेलाइट छवियाँ",
        description: "ऑप्टिकल, मल्टीस्पेक्ट्रल और एसएआर डेटा देखें।",
        borderColor: "border-orange-500/75 hover:border-orange-400",
      },
      {
        title: "प्राकृतिक भाषा प्रश्न",
        description: "प्रश्न पूछें और उपग्रह छवियों को समझें।",
        borderColor: "border-amber-400/75 hover:border-amber-300",
      },
      {
        title: "भू-स्थानिक निष्कर्ष",
        description: "दृश्य प्रमाण और सार्थक विश्लेषण देखें।",
        borderColor: "border-rose-400/75 hover:border-rose-300",
      },
    ],
    newsTitle: "समाचार और कार्यक्रम",
    news: [
      { title: "क्रॉस-सेंसर ऑप्टिकल + एसएआर संलयन इंजन 2.0 जारी", slug: "cross-sensor-fusion" },
      { title: "बहु-वर्षीय परिवर्तन के लिए अर्थ मेमोरी समयबद्ध अनुक्रमण", slug: "earth-memory" },
      { title: "लाइव स्टैक उपग्रह सूची खोज और मानचित्र क्षेत्र चयन", slug: "stac-catalog" },
      { title: "दृश्य प्रमाण के साथ स्वचालित पीडीएफ रिपोर्ट", slug: "pdf-reports" },
      { title: "प्राकृतिक भाषा प्रश्नोत्तर और वस्तु पहचान सक्रिय", slug: "vqa-grounding" },
    ],
    privacy: "गोपनीयता नीति",
    terms: "उपयोग की शर्तें",
  },
  te: {
    topSub1: "తెలివైన భూ పరిశీలన",
    topSub2: "ఉపగ్రహ చిత్ర విశ్లేషణ పోర్టల్",
    about: "గురించి",
    login: "లాగిన్",
    readMore: "మరింత చదవండి",
    capabilitiesTitle: "వేదిక సామర్థ్యాలు",
    highlights: [
      "ఆప్టికల్, మల్టీస్పెక్ట్రల్ & ఎస్ఏఆర్ రాడార్ విశ్లేషణ",
      "రెండు-తేదీల మార్పు గుర్తింపు (సారూప్యత & ఓట్సు)",
      "ఇంటరాక్టివ్ ముందు/తరువాత విభజించిన పోలిక",
      "డౌన్‌లోడ్ చేయగల శాస్త్రీయ పీడీఎఫ్ నివేదికలు",
    ],
    modalitiesBar: "ఆప్టికల్ • మల్టీస్పెక్ట్రల్ • ఎస్ఏఆర్ రాడార్",
    heroTitle: "అంతరిక్షం నుండి భూమిని అర్థం చేసుకోండి",
    heroSub: "అడగండి. విశ్లేషించండి. కనుగొనండి.",
    cards: [
      {
        title: "ఉపగ్రహ చిత్రాలు",
        description: "ఆప్టికల్, మల్టీస్పెక్ట్రల్ మరియు ఎస్ఏఆర్ డేటాను అన్వేషించండి.",
        borderColor: "border-orange-500/75 hover:border-orange-400",
      },
      {
        title: "సహజ భాషా ప్రశ్నలు",
        description: "ప్రశ్నలు అడిగి ఉపగ్రహ చిత్రాలను అర్థం చేసుకోండి.",
        borderColor: "border-amber-400/75 hover:border-amber-300",
      },
      {
        title: "భౌగోళిక అంతర్దృష్టులు",
        description: "దృశ్య ఆధారాలు మరియు అర్థవంతమైన విశ్లేషణను చూడండి.",
        borderColor: "border-rose-400/75 hover:border-rose-300",
      },
    ],
    newsTitle: "వార్తలు & కార్యక్రమాలు",
    news: [
      { title: "క్రాస్-సెన్సార్ ఆప్టికల్ + ఎస్ఏఆర్ సమ్మేళన ఇంజిన్ 2.0 విడుదల", slug: "cross-sensor-fusion" },
      { title: "బహుళ-సంవత్సరాల మార్పుల కోసం ఎర్త్ మెమొరీ అనుక్రమణ", slug: "earth-memory" },
      { title: "ప్రత్యక్ష స్టాక్ ఉపగ్రహ జాబితా శోధన & మ్యాప్ ప్రాంత ఎంపిక", slug: "stac-catalog" },
      { title: "దృశ్య ఆధారాలతో స్వయంచాలక పీడీఎఫ్ నివేదికలు", slug: "pdf-reports" },
      { title: "సహజ భాషా ప్రశ్నోత్తరాలు & వస్తు గుర్తింపు సక్రియం", slug: "vqa-grounding" },
    ],
    privacy: "గోప్యతా విధానం",
    terms: "వినియోగ నిబంధనలు",
  },
};

export default function WelcomePage() {
  const { language, setLanguage, t } = useLanguage();
  const c = WELCOME_COPY[language];

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden bg-[#050b18] text-white flex flex-col"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 25%, rgba(56, 189, 248, 0.14), transparent 45%), radial-gradient(circle at 85% 45%, rgba(234, 88, 12, 0.18), transparent 45%), radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.2), #050b18 85%)",
        }}
        aria-hidden="true"
      />

      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <ellipse
          cx="720"
          cy="470"
          rx="540"
          ry="170"
          transform="rotate(-18 720 470)"
          stroke="url(#orbitGrad)"
          strokeWidth="1.5"
        />
        <defs>
          <linearGradient id="orbitGrad" x1="180" y1="470" x2="1260" y2="470" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#fb923c" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      <header className="relative z-20 w-full border-t-2 border-orange-500 border-b border-white/10 bg-[#070e1f]/85 backdrop-blur-md">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div>
              <p className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
                {t("brand.full")}
              </p>
            </div>
            <span className="h-8 w-[1.5px] bg-sky-400/80" aria-hidden="true" />
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-slate-100 leading-snug">{c.topSub1}</p>
              <p className="text-xs text-slate-300/95 leading-snug">{c.topSub2}</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center rounded-md border border-white/20 bg-white/5 p-0.5 text-[11px] font-semibold">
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
                  className={`rounded px-2 py-0.5 transition-colors ${
                    language === item.code ? "bg-orange-500 text-white" : "text-slate-200 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <Link
              href="/portal-about"
              className="text-sm font-medium text-slate-200 hover:text-white underline underline-offset-4 transition-colors"
            >
              {c.about}
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-orange-400/80 bg-transparent px-5 py-1.5 text-sm font-medium text-white hover:bg-orange-500/20 hover:border-orange-300 transition-colors"
            >
              {c.login}
            </Link>
          </div>
        </div>
      </header>

      <main className="relative flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8">
        <div className="absolute inset-0 z-0 flex items-center justify-center">
          <div className="w-full h-full max-w-[980px] max-h-[760px]">
            <EarthGlobe />
          </div>
        </div>

        <div className="relative z-10 w-full max-w-[1400px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-end">
          <div className="xl:col-span-3 order-2 xl:order-1 xl:self-end">
            <div className="inline-block">
              <Link
                href="/portal-info"
                className="inline-block rounded-none bg-amber-500/85 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-black hover:bg-amber-400/90 transition-colors"
              >
                {c.readMore}
              </Link>
            </div>
            <div className="rounded-none border border-white/45 bg-white/75 backdrop-blur-md p-5 text-black shadow-lg h-[305px] flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-black border-b border-black/15 pb-2.5 mb-4">
                  {c.capabilitiesTitle}
                </h2>
                <ul className="space-y-3 text-xs text-neutral-900 list-disc pl-4">
                  {c.highlights.map((item: string) => (
                    <li key={item} className="leading-relaxed">
                      <Link href="/portal-info" className="hover:underline">
                        {item}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="pt-4 border-t border-black/10 text-[11px] font-medium text-neutral-700">
                {c.modalitiesBar}
              </p>
            </div>
          </div>

          <div className="xl:col-span-6 order-1 xl:order-2 xl:self-center text-center pointer-events-none space-y-6 py-4">
            <div className="space-y-2">
              <h1
                className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]"
                style={{ fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
              >
                {c.heroTitle}
              </h1>
              <p
                className="text-base sm:text-xl font-medium text-slate-100 drop-shadow-[0_2px_16px_rgba(0,0,0,0.85)]"
                style={{ fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
              >
                {c.heroSub}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pointer-events-auto max-w-3xl mx-auto pt-4">
              {c.cards.map((card: any) => (
                <div
                  key={card.title}
                  className={`rounded-lg border ${card.borderColor} bg-[#071124]/65 backdrop-blur-md p-3.5 text-left shadow-md transition-all duration-200 hover:bg-[#09162e]/80`}
                >
                  <h2 className="text-xs sm:text-sm font-bold tracking-tight text-white leading-snug">
                    {card.title}
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-200/90 leading-snug">
                    {card.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="xl:col-span-3 order-3 xl:self-end flex flex-col">
            <div className="flex justify-start -ml-6 sm:-ml-10 mb-1 pointer-events-none select-none bg-transparent">
              <img
                src="/img/satellite.png"
                alt={c.topSub1}
                className="h-28 sm:h-36 w-auto object-contain mix-blend-screen drop-shadow-[0_8px_24px_rgba(56,189,248,0.4)]"
              />
            </div>
            <div className="rounded-none border border-white/45 bg-white/75 backdrop-blur-md text-black shadow-lg overflow-hidden">
              <div className="border-b border-black/15 bg-white/60 px-4 py-2.5">
                <span className="inline-block text-xs font-bold text-black">{c.newsTitle}</span>
              </div>
              <div className="relative h-[265px] overflow-hidden px-4 py-3">
                <div className="animate-news-marquee">
                  <ul className="space-y-3.5 text-xs text-neutral-900 list-disc pl-4 pb-3.5">
                    {c.news.map((item: any, idx: number) => (
                      <li key={`a-${item.slug}-${idx}`} className="leading-relaxed">
                        <Link href={`/portal-info#${item.slug}`} className="hover:underline">
                          {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <ul className="space-y-3.5 text-xs text-neutral-900 list-disc pl-4 pb-3.5" aria-hidden="true">
                    {c.news.map((item: any, idx: number) => (
                      <li key={`b-${item.slug}-${idx}`} className="leading-relaxed">
                        <Link href={`/portal-info#${item.slug}`} className="hover:underline" tabIndex={-1}>
                          {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-20 w-full border-t-2 border-orange-500 bg-[#070e1f]/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-200">
          <p>{t("brand.copyright")}</p>
          <div className="flex items-center gap-4">
            <Link href="/portal-about#privacy" className="hover:text-white underline underline-offset-4">
              {c.privacy}
            </Link>
            <span className="text-slate-500">|</span>
            <Link href="/portal-about#terms" className="hover:text-white underline underline-offset-4">
              {c.terms}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
