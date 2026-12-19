"use client";

import React from "react";
import Link from "next/link";
import { useLanguage, type Language } from "@/lib/i18n";

const PORTAL_ABOUT_COPY: Record<Language, any> = {
  en: {
    headerSub: "About & System Reference",
    back: "← Back to Portal",
    docs: "News & Docs",
    login: "Login",
    articleSub: "Earth Observation and Multimodal Remote Sensing Analytics Portal",
    intro:
      "is a web-based geospatial intelligence platform designed to make satellite raster analysis accessible through plain-language questions. Instead of requiring manual GIS workflows, an autonomous task router selects and runs calibrated computer-vision pipelines and returns visual evidence alongside verifiable metrics.",
    s1Title: "1. Supported Modalities",
    s1Items: [
      ["Optical RGB:", "High-resolution true-color satellite imagery."],
      ["Multispectral:", "Vegetation and water indices including VARI and GLI."],
      ["SAR Radar:", "All-weather microwave backscatter denoising and fusion."],
    ],
    s2Title: "2. Core Analytical Pipelines",
    s2Items: [
      ["Change Detection:", "Co-registration, SSIM dissimilarity, and Otsu thresholding."],
      ["Optical + SAR Fusion:", "Speckle filtering and HSV multimodal synthesis."],
      ["Visual Question Answering & Localization:", "Bounding boxes, attention maps, and area statistics."],
      ["PDF Intelligence Reports:", "Automated ReportLab dossier generation."],
    ],
    privacyTitle: "3. Privacy Policy",
    privacyBody:
      "Uploaded satellite rasters, query logs, and generated PDF reports are stored locally within the platform workspace for analysis execution and audit history. No imagery is shared externally without explicit user action.",
    termsTitle: "4. Terms of Use",
    termsBody:
      "SatQuery AI provides automated quantitative metrics and visual overlays for Earth observation research, urban planning, forestry, agriculture, water resources, and disaster assessment. Critical operational decisions should be cross-verified with ground-truth surveys.",
    summaryTitle: "Platform Summary",
    summaryRows: [
      ["Platform", "SatQuery AI"],
      ["Domain", "Remote Sensing"],
      ["Sensors", "Optical, MS, SAR"],
      ["Backend", "FastAPI + OpenCV"],
      ["Frontend", "Next.js 14"],
      ["Reports", "ReportLab PDF"],
    ],
  },
  hi: {
    headerSub: "परिचय और प्रणाली संदर्भ",
    back: "← पोर्टल पर वापस जाएँ",
    docs: "समाचार और दस्तावेज़",
    login: "लॉगिन",
    articleSub: "पृथ्वी अवलोकन और मल्टीमॉडल रिमोट सेंसिंग विश्लेषण पोर्टल",
    intro:
      "एक वेब-आधारित भू-स्थानिक बुद्धिमत्ता प्लेटफ़ॉर्म है जिसे सरल भाषा के प्रश्नों से उपग्रह रास्टर विश्लेषण को आसान बनाने के लिए बनाया गया है। मैनुअल जीआईएस प्रक्रियाओं के बजाय एक स्वायत्त कार्य राउटर सत्यापित कंप्यूटर-विज़न पाइपलाइन चलाता है और दृश्य प्रमाण तथा सटीक मापदंड लौटाता है।",
    s1Title: "1. समर्थित डेटा प्रकार",
    s1Items: [
      ["ऑप्टिकल रंगीन:", "उच्च-रिज़ॉल्यूशन वास्तविक-रंग उपग्रह छवियाँ।"],
      ["मल्टीस्पेक्ट्रल:", "वनस्पति और जल सूचकांक।"],
      ["एसएआर रडार:", "हर मौसम में माइक्रोवेव बैकस्कैटर शोर-शोधन और संलयन।"],
    ],
    s2Title: "2. मुख्य विश्लेषण पाइपलाइन",
    s2Items: [
      ["परिवर्तन पहचान:", "सह-पंजीकरण, संरचनात्मक समानता और ओत्सु थ्रेशोल्डिंग।"],
      ["ऑप्टिकल + एसएआर संलयन:", "स्पेकल फ़िल्टरिंग और रंग संलयन।"],
      ["दृश्य प्रश्नोत्तर और स्थानीयकरण:", "सीमांकन बॉक्स, ध्यान मानचित्र और क्षेत्र सांख्यिकी।"],
      ["पीडीएफ रिपोर्ट:", "स्वचालित रिपोर्ट निर्माण।"],
    ],
    privacyTitle: "3. गोपनीयता नीति",
    privacyBody:
      "अपलोड किए गए उपग्रह रास्टर, प्रश्न लॉग और बनाई गई पीडीएफ रिपोर्ट विश्लेषण और ऑडिट इतिहास के लिए केवल स्थानीय कार्यक्षेत्र में सहेजे जाते हैं। उपयोगकर्ता की स्पष्ट अनुमति के बिना कोई भी छवि बाहर साझा नहीं की जाती है।",
    termsTitle: "4. उपयोग की शर्तें",
    termsBody:
      "SatQuery एआई पृथ्वी अवलोकन अनुसंधान, शहरी नियोजन, वानिकी, कृषि, जल संसाधन और आपदा मूल्यांकन के लिए स्वचालित मात्रात्मक मापदंड और दृश्य ओवरले प्रदान करता है। महत्वपूर्ण निर्णयों की पुष्टि जमीनी सर्वेक्षण से अवश्य की जानी चाहिए।",
    summaryTitle: "प्लेटफ़ॉर्म सारांश",
    summaryRows: [
      ["प्लेटफ़ॉर्म", "SatQuery एआई"],
      ["क्षेत्र", "रिमोट सेंसिंग"],
      ["सेंसर", "ऑप्टिकल, मल्टीस्पेक्ट्रल, एसएआर"],
      ["बैकएंड", "फ़ास्टएपीआई + ओपनसीवी"],
      ["फ़्रंटएंड", "नेक्स्ट.जेएस 14"],
      ["रिपोर्ट", "रिपोर्टलैब पीडीएफ"],
    ],
  },
  te: {
    headerSub: "గురించి మరియు వ్యవస్థ సూచన",
    back: "← పోర్టల్‌కు తిరిగి వెళ్ళండి",
    docs: "వార్తలు & పత్రాలు",
    login: "లాగిన్",
    articleSub: "భూ పరిశీలన మరియు మల్టీమోడల్ రిమోట్ సెన్సింగ్ విశ్లేషణ పోర్టల్",
    intro:
      "అనేది సాధారణ భాషలోని ప్రశ్నల ద్వారా ఉపగ్రహ రాస్టర్ విశ్లేషణను సులభతరం చేయడానికి రూపొందించిన వెబ్ ఆధారిత భౌగోళిక మేధస్సు వేదిక. మాన్యువల్ జీఐఎస్ ప్రక్రియలకు బదులుగా స్వయంప్రతిపత్తి టాస్క్ రౌటర్ ధృవీకరించబడిన కంప్యూటర్-విజన్ పైప్‌లైన్లను అమలు చేసి దృశ్య ఆధారాలు మరియు ఖచ్చితమైన కొలమానాలను అందిస్తుంది.",
    s1Title: "1. మద్దతు ఉన్న డేటా రకాలు",
    s1Items: [
      ["ఆప్టికల్ రంగు:", "అధిక-రిజల్యూషన్ నిజ-రంగు ఉపగ్రహ చిత్రాలు."],
      ["మల్టీస్పెక్ట్రల్:", "వృక్షసంపద మరియు నీటి సూచికలు."],
      ["ఎస్ఏఆర్ రాడార్:", "అన్ని వాతావరణాల్లో మైక్రోవేవ్ బ్యాక్‌స్కాటర్ శుద్ధి మరియు సమ్మేళనం."],
    ],
    s2Title: "2. ప్రధాన విశ్లేషణ పైప్‌లైన్లు",
    s2Items: [
      ["మార్పు గుర్తింపు:", "సహ-నమోదు, నిర్మాణ సారూప్యత మరియు ఓట్సు థ్రెషోల్డింగ్."],
      ["ఆప్టికల్ + ఎస్ఏఆర్ సమ్మేళనం:", "స్పెక్ల్ ఫిల్టరింగ్ మరియు రంగు సమ్మేళనం."],
      ["దృశ్య ప్రశ్నోత్తరాలు & స్థానీకరణ:", "సరిహద్దు బాక్స్‌లు, దృష్టి మ్యాప్‌లు మరియు విస్తీర్ణ గణాంకాలు."],
      ["పీడీఎఫ్ నివేదికలు:", "స్వయంచాలక నివేదిక రూపకల్పన."],
    ],
    privacyTitle: "3. గోప్యతా విధానం",
    privacyBody:
      "అప్‌లోడ్ చేసిన ఉపగ్రహ రాస్టర్లు, ప్రశ్న లాగ్‌లు మరియు రూపొందించిన పీడీఎఫ్ నివేదికలు విశ్లేషణ మరియు ఆడిట్ చరిత్ర కోసం స్థానిక కార్యక్షేత్రంలో మాత్రమే నిల్వ చేయబడతాయి. వినియోగదారు అనుమతి లేకుండా ఏ చిత్రమూ బయటకు పంచుకోబడదు.",
    termsTitle: "4. వినియోగ నిబంధనలు",
    termsBody:
      "SatQuery ఏఐ భూ పరిశీలన పరిశోధన, పట్టణ ప్రణాళిక, అటవీ శాఖ, వ్యవసాయం, నీటి వనరులు మరియు విపత్తు అంచనా కోసం స్వయంచాలక పరిమాణాత్మక కొలమానాలు మరియు దృశ్య ఓవర్‌లేలను అందిస్తుంది. కీలక నిర్ణయాలను క్షేత్రస్థాయి సర్వేలతో తప్పనిసరిగా సరిచూసుకోవాలి.",
    summaryTitle: "వేదిక సారాంశం",
    summaryRows: [
      ["వేదిక", "SatQuery ఏఐ"],
      ["రంగం", "రిమోట్ సెన్సింగ్"],
      ["సెన్సార్లు", "ఆప్టికల్, మల్టీస్పెక్ట్రల్, ఎస్ఏఆర్"],
      ["బ్యాకెండ్", "ఫాస్ట్‌ఏపీఐ + ఓపెన్‌సీవీ"],
      ["ఫ్రంట్‌ఎండ్", "నెక్స్ట్.జేఎస్ 14"],
      ["నివేదికలు", "రిపోర్ట్‌ల్యాబ్ పీడీఎఫ్"],
    ],
  },
};

export default function PortalAboutPage() {
  const { language, t } = useLanguage();
  const c = PORTAL_ABOUT_COPY[language];

  return (
    <div
      className="min-h-screen bg-white text-black"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      <header className="border-b border-neutral-300 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div>
            <Link href="/welcome" className="text-lg font-bold tracking-tight text-black hover:underline">
              {t("brand.full")}
            </Link>
            <p className="text-xs text-neutral-600">{c.headerSub}</p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link href="/welcome" className="text-black hover:underline">
              {c.back}
            </Link>
            <Link href="/portal-info" className="text-black hover:underline">
              {c.docs}
            </Link>
            <Link
              href="/login"
              className="border border-black bg-black px-3.5 py-1.5 text-white hover:bg-neutral-800 transition-colors"
            >
              {c.login}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8 grid grid-cols-1 md:grid-cols-12 gap-8">
        <article className="md:col-span-8 space-y-6">
          <header className="border-b border-neutral-300 pb-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black">
              {t("brand.full")}
            </h1>
            <p className="mt-1 text-xs text-neutral-600">{c.articleSub}</p>
          </header>

          <p className="text-sm leading-relaxed text-neutral-900">
            <strong>{t("brand.full")}</strong> {c.intro}
          </p>

          <section className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">{c.s1Title}</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-neutral-800">
              {c.s1Items.map(([k, v]: [string, string]) => (
                <li key={k}>
                  <strong>{k}</strong> {v}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">{c.s2Title}</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-neutral-800">
              {c.s2Items.map(([k, v]: [string, string]) => (
                <li key={k}>
                  <strong>{k}</strong> {v}
                </li>
              ))}
            </ul>
          </section>

          <section id="privacy" className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">{c.privacyTitle}</h2>
            <p className="text-sm leading-relaxed text-neutral-800">{c.privacyBody}</p>
          </section>

          <section id="terms" className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">{c.termsTitle}</h2>
            <p className="text-sm leading-relaxed text-neutral-800">{c.termsBody}</p>
          </section>
        </article>

        <aside className="md:col-span-4">
          <div className="border border-neutral-300 bg-neutral-50 p-4 text-xs space-y-3">
            <h2 className="text-sm font-bold text-center text-black border-b border-neutral-300 pb-2">
              {c.summaryTitle}
            </h2>
            <dl className="divide-y divide-neutral-200">
              {c.summaryRows.map(([dt, dd]: [string, string]) => (
                <div key={dt} className="py-2 flex justify-between gap-2">
                  <dt className="font-semibold text-neutral-700">{dt}</dt>
                  <dd className="text-right text-black">{dd}</dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </main>
    </div>
  );
}
