"use client";

import React from "react";
import Link from "next/link";
import { useLanguage, type Language } from "@/lib/i18n";

const PORTAL_INFO_COPY: Record<Language, any> = {
  en: {
    headerSub: "Knowledge Base • News, Events & Platform Documentation",
    back: "← Back to Portal",
    about: "About",
    login: "Login",
    contents: "Contents",
    title: "SatQuery AI — News, Events & Capabilities",
    from: "From SatQuery AI Earth Observation Documentation",
    intro:
      "is an interactive vision-language platform for analyzing optical, multispectral, and Synthetic Aperture Radar (SAR) satellite imagery through natural language queries. Below are the latest platform updates and core analytical modules.",
    sections: [
      {
        id: "cross-sensor-fusion",
        title: "Cross-Sensor Optical + SAR Fusion Engine",
        summary:
          "Combines optical multispectral imagery with Synthetic Aperture Radar (SAR) backscatter intensity to maintain visibility through cloud cover and identify metallic or structural targets.",
        details: [
          "Speckle noise suppression using bilateral and Lee-equivalent spatial filtering.",
          "HSV multimodal synthesis preserving optical spectral hue alongside radar surface roughness.",
          "Automatic alignment and quantitative backscatter distribution telemetry.",
        ],
      },
      {
        id: "earth-memory",
        title: "Earth Memory Temporal Indexing",
        summary:
          "Indexes historical satellite analyses and regional observations to support multi-year comparison, trend tracking, and rapid retrieval across uploaded rasters.",
        details: [
          "Bi-temporal co-registration with inverted Structural Similarity (SSIM) change maps.",
          "Otsu adaptive thresholding and morphological filtering to isolate real land-cover transitions.",
          "Categorizes vegetation clearing, vegetation gain, and urban expansion.",
        ],
      },
      {
        id: "stac-catalog",
        title: "Live STAC Satellite Catalog Search & AOI Selection",
        summary:
          "Allows analysts to select an Area of Interest (AOI) on an interactive map and query SpatioTemporal Asset Catalog (STAC) collections directly from the portal.",
        details: [
          "Supports bounding-box and city-level AOI selection.",
          "Filters scenes by cloud cover, date range, and sensor modality.",
          "Integrates discovered imagery directly into the Analysis Studio.",
        ],
      },
      {
        id: "pdf-reports",
        title: "Automated PDF Intelligence Reports",
        summary:
          "Generates structured, downloadable PDF dossiers containing query metadata, natural-language summaries, quantitative metrics, and side-by-side visual evidence.",
        details: [
          "Produced automatically after every completed analysis.",
          "Includes verifiable signal-to-noise, SSIM, and coverage statistics.",
          "Archived in the Reports and History sections for auditability.",
        ],
      },
      {
        id: "vqa-grounding",
        title: "Natural Language VQA & Object Grounding",
        summary:
          "Translates plain-English questions about satellite scenes into targeted computer-vision pipelines with pixel-level bounding boxes and confidence rationales.",
        details: [
          "Autonomous Task Router classifies intent across change detection, fusion, VQA, and localization.",
          "Outputs bounding boxes, attention maps, and vegetation/water spectral indices (VARI, GLI).",
          "Designed for zero-hallucination, metric-backed responses.",
        ],
      },
    ],
  },
  hi: {
    headerSub: "ज्ञान आधार • समाचार, कार्यक्रम और प्लेटफ़ॉर्म दस्तावेज़",
    back: "← पोर्टल पर वापस जाएँ",
    about: "परिचय",
    login: "लॉगिन",
    contents: "विषय सूची",
    title: "SatQuery एआई — समाचार, कार्यक्रम और क्षमताएँ",
    from: "SatQuery एआई पृथ्वी अवलोकन दस्तावेज़ से",
    intro:
      "प्राकृतिक भाषा प्रश्नों के माध्यम से ऑप्टिकल, मल्टीस्पेक्ट्रल और एसएआर रडार उपग्रह छवियों का विश्लेषण करने के लिए एक इंटरैक्टिव प्लेटफ़ॉर्म है। नीचे नवीनतम अपडेट और मुख्य विश्लेषण मॉड्यूल दिए गए हैं।",
    sections: [
      {
        id: "cross-sensor-fusion",
        title: "क्रॉस-सेंसर ऑप्टिकल + एसएआर संलयन इंजन",
        summary:
          "बादलों के पार स्पष्ट देखने और संरचनात्मक लक्ष्यों की पहचान करने के लिए ऑप्टिकल मल्टीस्पेक्ट्रल डेटा को एसएआर रडार तीव्रता के साथ जोड़ता है।",
        details: [
          "द्विपक्षीय और ली-समतुल्य स्थानिक फ़िल्टरिंग से स्पेकल शोर में कमी।",
          "रडार सतह खुरदुरेपन के साथ ऑप्टिकल रंग बनाए रखने वाला संलयन।",
          "स्वचालित संरेखण और मात्रात्मक बैकस्कैटर वितरण टेलीमेट्री।",
        ],
      },
      {
        id: "earth-memory",
        title: "अर्थ मेमोरी समयबद्ध अनुक्रमण",
        summary:
          "बहु-वर्षीय तुलना, प्रवृत्ति ट्रैकिंग और त्वरित खोज के लिए ऐतिहासिक उपग्रह विश्लेषणों को अनुक्रमित करता है।",
        details: [
          "संरचनात्मक समानता परिवर्तन मानचित्रों के साथ सह-पंजीकरण।",
          "वास्तविक भूमि-आवरण परिवर्तनों को अलग करने के लिए ओत्सु थ्रेशोल्डिंग।",
          "वनस्पति कमी, वृद्धि और शहरी विस्तार का वर्गीकरण।",
        ],
      },
      {
        id: "stac-catalog",
        title: "लाइव स्टैक उपग्रह सूची खोज और क्षेत्र चयन",
        summary:
          "विश्लेषकों को मानचित्र पर रुचि क्षेत्र चुनने और सीधे स्टैक संग्रह खोजने की सुविधा देता है।",
        details: [
          "सीमांकन बॉक्स और शहर-स्तरीय क्षेत्र चयन का समर्थन।",
          "बादल आवरण, तिथि सीमा और सेंसर के आधार पर दृश्य फ़िल्टर।",
          "खोजी गई छवियों को सीधे विश्लेषण स्टूडियो में लाना।",
        ],
      },
      {
        id: "pdf-reports",
        title: "स्वचालित पीडीएफ रिपोर्ट",
        summary:
          "प्रश्न मेटाडेटा, सारांश, मात्रात्मक मापदंड और दृश्य प्रमाण के साथ डाउनलोड करने योग्य पीडीएफ रिपोर्ट बनाता है।",
        details: [
          "हर पूर्ण विश्लेषण के बाद स्वतः तैयार।",
          "सत्यापित संकेत, समानता और क्षेत्रफल आँकड़े शामिल।",
          "ऑडिट के लिए रिपोर्ट और इतिहास अनुभाग में संग्रहीत।",
        ],
      },
      {
        id: "vqa-grounding",
        title: "प्राकृतिक भाषा प्रश्नोत्तर और वस्तु पहचान",
        summary:
          "सरल भाषा के प्रश्नों को पिक्सेल-स्तरीय सीमांकन बॉक्स और विश्वसनीयता कारणों के साथ कंप्यूटर-विज़न पाइपलाइन में बदलता है।",
        details: [
          "स्वायत्त कार्य राउटर आशय को पहचानकर सही विश्लेषण चुनता है।",
          "सीमांकन बॉक्स, ध्यान मानचित्र और वनस्पति/जल सूचकांक आउटपुट।",
          "सटीक और मापदंड-आधारित उत्तरों के लिए डिज़ाइन किया गया।",
        ],
      },
    ],
  },
  te: {
    headerSub: "జ్ఞాన కేంద్రం • వార్తలు, కార్యక్రమాలు మరియు పత్రాలు",
    back: "← పోర్టల్‌కు తిరిగి వెళ్ళండి",
    about: "గురించి",
    login: "లాగిన్",
    contents: "విషయ సూచిక",
    title: "SatQuery ఏఐ — వార్తలు, కార్యక్రమాలు మరియు సామర్థ్యాలు",
    from: "SatQuery ఏఐ భూ పరిశీలన పత్రాల నుండి",
    intro:
      "అనేది సహజ భాషా ప్రశ్నల ద్వారా ఆప్టికల్, మల్టీస్పెక్ట్రల్ మరియు ఎస్ఏఆర్ రాడార్ ఉపగ్రహ చిత్రాలను విశ్లేషించడానికి ఇంటరాక్టివ్ వేదిక. క్రింద తాజా నవీకరణలు మరియు ప్రధాన విశ్లేషణ మాడ్యూల్స్ ఉన్నాయి.",
    sections: [
      {
        id: "cross-sensor-fusion",
        title: "క్రాస్-సెన్సార్ ఆప్టికల్ + ఎస్ఏఆర్ సమ్మేళన ఇంజిన్",
        summary:
          "మేఘాల గుండా స్పష్టంగా చూడటానికి మరియు నిర్మాణ లక్ష్యాలను గుర్తించడానికి ఆప్టికల్ డేటాను ఎస్ఏఆర్ రాడార్ తీవ్రతతో కలుపుతుంది.",
        details: [
          "ద్విపార్శ్వ మరియు లీ-సమానమైన స్థానిక ఫిల్టరింగ్‌తో స్పెక్ల్ శబ్దం తగ్గింపు.",
          "రాడార్ ఉపరితల కఠినత్వంతో పాటు ఆప్టికల్ రంగును నిలుపుకునే సమ్మేళనం.",
          "స్వయంచాలక అమరిక మరియు పరిమాణాత్మక బ్యాక్‌స్కాటర్ టెలిమెట్రీ.",
        ],
      },
      {
        id: "earth-memory",
        title: "ఎర్త్ మెమొరీ కాలక్రమ అనుక్రమణ",
        summary:
          "బహుళ-సంవత్సరాల పోలిక, ధోరణి ట్రాకింగ్ మరియు వేగవంతమైన శోధన కోసం చారిత్రక ఉపగ్రహ విశ్లేషణలను సూచిక చేస్తుంది.",
        details: [
          "నిర్మాణ సారూప్యత మార్పు మ్యాప్‌లతో సహ-నమోదు.",
          "నిజమైన భూ-వినియోగ మార్పులను వేరు చేయడానికి ఓట్సు థ్రెషోల్డింగ్.",
          "వృక్షసంపద నష్టం, వృద్ధి మరియు పట్టణ విస్తరణ వర్గీకరణ.",
        ],
      },
      {
        id: "stac-catalog",
        title: "ప్రత్యక్ష స్టాక్ ఉపగ్రహ జాబితా శోధన & ప్రాంత ఎంపిక",
        summary:
          "విశ్లేషకులు మ్యాప్‌లో ఆసక్తి ప్రాంతాన్ని ఎంచుకుని నేరుగా స్టాక్ సేకరణలను శోధించడానికి అనుమతిస్తుంది.",
        details: [
          "సరిహద్దు బాక్స్ మరియు నగర-స్థాయి ప్రాంత ఎంపికకు మద్దతు.",
          "మేఘావృతం, తేదీ పరిధి మరియు సెన్సార్ ఆధారంగా దృశ్య ఫిల్టర్లు.",
          "కనుగొన్న చిత్రాలను నేరుగా విశ్లేషణ స్టూడియోలో చేర్చడం.",
        ],
      },
      {
        id: "pdf-reports",
        title: "స్వయంచాలక పీడీఎఫ్ నివేదికలు",
        summary:
          "ప్రశ్న మెటాడేటా, సారాంశాలు, పరిమాణాత్మక కొలమానాలు మరియు దృశ్య ఆధారాలతో డౌన్‌లోడ్ చేయగల పీడీఎఫ్ నివేదికలను రూపొందిస్తుంది.",
        details: [
          "ప్రతి పూర్తయిన విశ్లేషణ తర్వాత స్వయంచాలకంగా రూపొందించబడుతుంది.",
          "ధృవీకరించబడిన సంకేత, సారూప్యత మరియు విస్తీర్ణ గణాంకాలు ఉంటాయి.",
          "ఆడిట్ కోసం నివేదికలు మరియు చరిత్ర విభాగాలలో నిల్వ చేయబడుతుంది.",
        ],
      },
      {
        id: "vqa-grounding",
        title: "సహజ భాషా ప్రశ్నోత్తరాలు & వస్తు గుర్తింపు",
        summary:
          "సాధారణ భాషలోని ప్రశ్నలను పిక్సెల్-స్థాయి సరిహద్దు బాక్స్‌లు మరియు విశ్వసనీయత కారణాలతో కంప్యూటర్-విజన్ పైప్‌లైన్లుగా మారుస్తుంది.",
        details: [
          "స్వయంప్రతిపత్తి టాస్క్ రౌటర్ ఉద్దేశ్యాన్ని గుర్తించి సరైన విశ్లేషణను ఎంచుకుంటుంది.",
          "సరిహద్దు బాక్స్‌లు, దృష్టి మ్యాప్‌లు మరియు వృక్ష/నీటి సూచిక అవుట్‌పుట్.",
          "ఖచ్చితమైన మరియు కొలమాన-ఆధారిత సమాధానాల కోసం రూపొందించబడింది.",
        ],
      },
    ],
  },
};

export default function PortalInfoPage() {
  const { language, t } = useLanguage();
  const c = PORTAL_INFO_COPY[language];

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
            <Link href="/portal-about" className="text-black hover:underline">
              {c.about}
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
        <aside className="md:col-span-4">
          <div className="border border-neutral-300 bg-neutral-50 p-4 sticky top-6">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-neutral-300 pb-2 mb-3">
              {c.contents}
            </h2>
            <ol className="space-y-2 text-xs text-neutral-800 list-decimal pl-4">
              {c.sections.map((sec: any) => (
                <li key={sec.id}>
                  <a href={`#${sec.id}`} className="hover:underline">
                    {sec.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </aside>

        <article className="md:col-span-8 space-y-8">
          <header className="border-b border-neutral-300 pb-4">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black">
              {c.title}
            </h1>
            <p className="mt-2 text-xs text-neutral-600">{c.from}</p>
          </header>

          <p className="text-sm leading-relaxed text-neutral-900">
            <strong>{t("brand.full")}</strong> {c.intro}
          </p>

          {c.sections.map((sec: any) => (
            <section key={sec.id} id={sec.id} className="space-y-3 pt-2 border-t border-neutral-200">
              <h2 className="text-lg font-bold text-black">{sec.title}</h2>
              <p className="text-sm leading-relaxed text-neutral-800">{sec.summary}</p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-neutral-800">
                {sec.details.map((d: string) => (
                  <li key={d} className="leading-relaxed">
                    {d}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
