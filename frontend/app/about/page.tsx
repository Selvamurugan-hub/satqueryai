"use client";

import React from "react";
import { Satellite, Layers, ShieldCheck, Cpu, GitBranch, Code2 } from "lucide-react";
import { useLanguage, type Language } from "@/lib/i18n";

const ABOUT_COPY: Record<Language, any> = {
  en: {
    badge: "Earth Observation • Multimodal Remote Sensing Platform",
    title: "SatQuery AI Architecture & Specifications",
    subtitle:
      "An interactive vision-language assistant for multimodal remote sensing image analysis through natural language text queries. Built to turn complex satellite rasters into actionable, explainable intelligence without generic chatbot hallucinations.",
    missionTitle: "Platform Overview & Core Mission",
    missionTitleLabel: "Title:",
    missionTitleText:
      "SatQuery AI – An Interactive Vision-Language Assistant for Multimodal Remote Sensing Image Analysis through Text Queries.",
    missionCoreLabel: "Core Mission:",
    missionCoreText:
      "Remote sensing imagery (Optical, Multispectral, SAR Radar) holds immense value for disaster response, agriculture, urban planning, and environmental surveillance. However, conventional GIS software requires complex manual workflows. SatQuery AI bridges this gap with an Agentic Vision-Language Architecture that interprets human language, selects the appropriate specialized remote sensing pipeline, and generates visual evidence with verified scientific metrics.",
    pipelineTitle: "End-to-End Agentic Execution Pipeline",
    steps: [
      { tag: "STEP 1: INGEST", title: "Query & Rasters", desc: "Optical, SAR, Multispectral, or temporal pairs." },
      { tag: "STEP 2: ROUTE", title: "Agent Router", desc: "Task classifier routes query intent to specialized tool." },
      { tag: "STEP 3: EXECUTE", title: "Tool Registry", desc: "SSIM, Otsu thresholding, HSV fusion, or deep models." },
      { tag: "STEP 4: EVIDENCE", title: "Visual Overlays", desc: "Difference maps, attention maps, and bounding boxes." },
      { tag: "STEP 5: DOSSIER", title: "PDF Report", desc: "Structured natural language synthesis with telemetry." },
    ],
    toolsTitle: "Specialized Remote Sensing Analytical Tools",
    tools: [
      {
        dot: "bg-amber-500",
        name: "Change Detection Analyzer",
        desc: "Co-registration alignment, Structural Similarity Index (SSIM) dissimilarity maps, absolute radiometric differencing, Otsu adaptive thresholding, and morphological cluster classification (urban, vegetation loss, vegetation gain).",
      },
      {
        dot: "bg-cyan-500",
        name: "Optical + SAR Analyzer",
        desc: "Speckle reduction (Lee-proxy bilateral filtering), dynamic log-scale calibration, backscatter signature extraction (specular water vs double-bounce urban), and HSV cross-modality color fusion.",
      },
      {
        dot: "bg-emerald-500",
        name: "Single Image Analyzer",
        desc: "Radiometric band statistics, dynamic range profiling, Visible Atmospherically Resistant Index (VARI) green biomass calculation, and Sobel/Canny structural edge density analysis.",
      },
      {
        dot: "bg-cyan-500",
        name: "VQA & Localization Analyzer",
        desc: "Spatial query parsing, target feature grounding, spatial contour bounding boxes with pixel coordinates, attention maps, and factual question answering.",
      },
    ],
    adapterTitle: "Model Adapter Extension Architecture",
    adapterDesc:
      "The backend implements an abstract AnalysisTool interface. This allows seamless plug-and-play integration of pretrained remote-sensing deep neural networks (e.g. ChangeFormer for bi-temporal segmentation, RemoteCLIP for zero-shot VQA, SAM-RS for foundation model segmentation):",
    stackTitle: "Production Technology Stack",
    stack: [
      { label: "FRONTEND", title: "Next.js 14+ (App Router)", desc: "React 18, TypeScript, Tailwind, Framer Motion" },
      { label: "BACKEND", title: "FastAPI & Python 3.9+", desc: "Pydantic, Uvicorn, SQLite" },
      { label: "COMPUTER VISION", title: "OpenCV, NumPy, SciPy", desc: "Scikit-Image, Pillow, Matplotlib" },
      { label: "REPORTING & DEPLOY", title: "ReportLab & Docker", desc: "Docker Compose, Multi-stage builds" },
    ],
  },
  hi: {
    badge: "पृथ्वी अवलोकन • मल्टीमॉडल रिमोट सेंसिंग प्लेटफ़ॉर्म",
    title: "SatQuery एआई संरचना और विशेषताएँ",
    subtitle:
      "प्राकृतिक भाषा के प्रश्नों द्वारा मल्टीमॉडल रिमोट सेंसिंग छवि विश्लेषण के लिए एक इंटरैक्टिव विज़न-लैंग्वेज सहायक। बिना किसी भ्रामक अनुमान के जटिल उपग्रह रास्टर को सत्यापित और उपयोगी जानकारी में बदलता है।",
    missionTitle: "प्लेटफ़ॉर्म अवलोकन और मुख्य उद्देश्य",
    missionTitleLabel: "शीर्षक:",
    missionTitleText:
      "SatQuery एआई – पाठ प्रश्नों के माध्यम से मल्टीमॉडल रिमोट सेंसिंग छवि विश्लेषण के लिए एक इंटरैक्टिव सहायक।",
    missionCoreLabel: "मुख्य उद्देश्य:",
    missionCoreText:
      "रिमोट सेंसिंग छवियाँ (ऑप्टिकल, मल्टीस्पेक्ट्रल, एसएआर रडार) आपदा प्रबंधन, कृषि, शहरी नियोजन और पर्यावरण निगरानी के लिए अत्यंत उपयोगी हैं। SatQuery एआई मानवीय भाषा को समझकर सही विश्लेषण पाइपलाइन चुनता है और सत्यापित वैज्ञानिक मापदंडों के साथ दृश्य प्रमाण प्रदान करता है।",
    pipelineTitle: "संपूर्ण स्वायत्त निष्पादन पाइपलाइन",
    steps: [
      { tag: "चरण 1: इनजेस्ट", title: "प्रश्न और रास्टर", desc: "ऑप्टिकल, एसएआर, मल्टीस्पेक्ट्रल या समयबद्ध जोड़े।" },
      { tag: "चरण 2: रूट", title: "एजेंट राउटर", desc: "प्रश्न के आशय के अनुसार सही उपकरण चुनता है।" },
      { tag: "चरण 3: निष्पादन", title: "उपकरण रजिस्ट्री", desc: "संरचनात्मक समानता, ओत्सु थ्रेशोल्डिंग, संलयन या गहन मॉडल।" },
      { tag: "चरण 4: प्रमाण", title: "दृश्य ओवरले", desc: "अंतर मानचित्र, ध्यान मानचित्र और सीमांकन बॉक्स।" },
      { tag: "चरण 5: दस्तावेज़", title: "पीडीएफ रिपोर्ट", desc: "टेलीमेट्री के साथ संरचित प्राकृतिक भाषा सारांश।" },
    ],
    toolsTitle: "विशेष रिमोट सेंसिंग विश्लेषण उपकरण",
    tools: [
      {
        dot: "bg-amber-500",
        name: "परिवर्तन पहचान विश्लेषक",
        desc: "सह-पंजीकरण संरेखण, संरचनात्मक समानता मानचित्र, रेडियोमेट्रिक अंतर, ओत्सु थ्रेशोल्डिंग और समूह वर्गीकरण (शहरी, वनस्पति कमी और वृद्धि)।",
      },
      {
        dot: "bg-cyan-500",
        name: "ऑप्टिकल + एसएआर विश्लेषक",
        desc: "स्पेकल शोर कम करना, लॉग-स्केल कैलिब्रेशन, बैकस्कैटर पहचान (जल बनाम शहरी संरचना) और रंग संलयन।",
      },
      {
        dot: "bg-emerald-500",
        name: "एकल छवि विश्लेषक",
        desc: "बैंड सांख्यिकी, गतिशील सीमा प्रोफ़ाइलिंग, वनस्पति सूचकांक गणना और संरचनात्मक किनारा घनत्व विश्लेषण।",
      },
      {
        dot: "bg-cyan-500",
        name: "दृश्य प्रश्नोत्तर और स्थानीयकरण विश्लेषक",
        desc: "स्थानिक प्रश्न विश्लेषण, लक्ष्य पहचान, पिक्सेल निर्देशांक के साथ सीमांकन बॉक्स और तथ्यात्मक उत्तर।",
      },
    ],
    adapterTitle: "मॉडल एडाप्टर विस्तार संरचना",
    adapterDesc:
      "बैकएंड एक अमूर्त विश्लेषण उपकरण इंटरफ़ेस लागू करता है, जिससे पूर्व-प्रशिक्षित रिमोट सेंसिंग डीप न्यूरल नेटवर्क (जैसे परिवर्तन पहचान, शून्य-शॉट प्रश्नोत्तर और विभाजन मॉडल) को आसानी से जोड़ा जा सकता है:",
    stackTitle: "प्रौद्योगिकी स्टैक",
    stack: [
      { label: "फ़्रंटएंड", title: "नेक्स्ट.जेएस 14+ (ऐप राउटर)", desc: "रिएक्ट 18, टाइपस्क्रिप्ट, टेलविंड, फ्रेमर मोशन" },
      { label: "बैकएंड", title: "फ़ास्टएपीआई और पायथन 3.9+", desc: "पाइडैंटिक, यूविकॉर्न, एसक्यूलाइट" },
      { label: "कंप्यूटर विज़न", title: "ओपनसीवी, नम्पाई, साइपाई", desc: "साइकिट-इमेज, पिलो, मैटप्लॉटलिब" },
      { label: "रिपोर्टिंग और तैनाती", title: "रिपोर्टलैब और डॉकर", desc: "डॉकर कंपोज़, मल्टी-स्टेज बिल्ड" },
    ],
  },
  te: {
    badge: "భూ పరిశీలన • మల్టీమోడల్ రిమోట్ సెన్సింగ్ వేదిక",
    title: "SatQuery ఏఐ నిర్మాణం మరియు లక్షణాలు",
    subtitle:
      "సాధారణ భాషలోని ప్రశ్నల ద్వారా మల్టీమోడల్ రిమోట్ సెన్సింగ్ చిత్ర విశ్లేషణ కోసం ఇంటరాక్టివ్ సహాయకుడు. ఎలాంటి తప్పుడు ఊహలు లేకుండా సంక్లిష్ట ఉపగ్రహ రాస్టర్లను ధృవీకరించబడిన సమాచారంగా మారుస్తుంది.",
    missionTitle: "వేదిక అవలోకనం మరియు ప్రధాన లక్ష్యం",
    missionTitleLabel: "శీర్షిక:",
    missionTitleText:
      "SatQuery ఏఐ – టెక్స్ట్ ప్రశ్నల ద్వారా మల్టీమోడల్ రిమోట్ సెన్సింగ్ చిత్ర విశ్లేషణకు ఇంటరాక్టివ్ సహాయకుడు.",
    missionCoreLabel: "ప్రధాన లక్ష్యం:",
    missionCoreText:
      "రిమోట్ సెన్సింగ్ చిత్రాలు (ఆప్టికల్, మల్టీస్పెక్ట్రల్, ఎస్ఏఆర్ రాడార్) విపత్తు నిర్వహణ, వ్యవసాయం, పట్టణ ప్రణాళిక మరియు పర్యావరణ పర్యవేక్షణకు ఎంతో విలువైనవి. SatQuery ఏఐ మానవ భాషను అర్థం చేసుకుని సరైన విశ్లేషణ విధానాన్ని ఎంచుకుని ధృవీకరించబడిన శాస్త్రీయ కొలమానాలతో దృశ్య ఆధారాలను అందిస్తుంది.",
    pipelineTitle: "సమగ్ర స్వయంప్రతిపత్తి అమలు పైప్‌లైన్",
    steps: [
      { tag: "దశ 1: సేకరణ", title: "ప్రశ్న & రాస్టర్లు", desc: "ఆప్టికల్, ఎస్ఏఆర్, మల్టీస్పెక్ట్రల్ లేదా కాలక్రమ జతలు." },
      { tag: "దశ 2: రూటింగ్", title: "ఏజెంట్ రౌటర్", desc: "ప్రశ్న ఉద్దేశ్యం ప్రకారం సరైన సాధనాన్ని ఎంచుకుంటుంది." },
      { tag: "దశ 3: అమలు", title: "సాధనాల రిజిస్ట్రీ", desc: "నిర్మాణ సారూప్యత, ఓట్సు థ్రెషోల్డింగ్, సమ్మేళనం లేదా డీప్ మోడళ్లు." },
      { tag: "దశ 4: ఆధారం", title: "దృశ్య ఓవర్‌లేలు", desc: "తేడా మ్యాప్‌లు, దృష్టి మ్యాప్‌లు మరియు సరిహద్దు బాక్స్‌లు." },
      { tag: "దశ 5: నివేదిక", title: "పీడీఎఫ్ నివేదిక", desc: "టెలిమెట్రీతో కూడిన సహజ భాషా సారాంశం." },
    ],
    toolsTitle: "ప్రత్యేక రిమోట్ సెన్సింగ్ విశ్లేషణ సాధనాలు",
    tools: [
      {
        dot: "bg-amber-500",
        name: "మార్పు గుర్తింపు విశ్లేషకం",
        desc: "సహ-నమోదు అమరిక, నిర్మాణ సారూప్యత మ్యాప్‌లు, రేడియోమెట్రిక్ తేడా, ఓట్సు థ్రెషోల్డింగ్ మరియు సమూహ వర్గీకరణ (పట్టణ, వృక్షసంపద నష్టం మరియు వృద్ధి).",
      },
      {
        dot: "bg-cyan-500",
        name: "ఆప్టికల్ + ఎస్ఏఆర్ విశ్లేషకం",
        desc: "స్పెక్ల్ శబ్దం తగ్గింపు, లాగ్-స్కేల్ కాలిబ్రేషన్, బ్యాక్‌స్కాటర్ గుర్తింపు (నీరు మరియు పట్టణ నిర్మాణాలు) మరియు రంగు సమ్మేళనం.",
      },
      {
        dot: "bg-emerald-500",
        name: "ఒకే చిత్ర విశ్లేషకం",
        desc: "బ్యాండ్ గణాంకాలు, డైనమిక్ రేంజ్ ప్రొఫైలింగ్, వృక్షసంపద సూచిక గణన మరియు నిర్మాణ అంచు సాంద్రత విశ్లేషణ.",
      },
      {
        dot: "bg-cyan-500",
        name: "దృశ్య ప్రశ్నోత్తరాలు & స్థానీకరణ విశ్లేషకం",
        desc: "స్థానిక ప్రశ్న విశ్లేషణ, లక్ష్య గుర్తింపు, పిక్సెల్ కోఆర్డినేట్లతో సరిహద్దు బాక్స్‌లు మరియు వాస్తవిక సమాధానాలు.",
      },
    ],
    adapterTitle: "మోడల్ అడాప్టర్ విస్తరణ నిర్మాణం",
    adapterDesc:
      "బ్యాకెండ్ అమూర్త విశ్లేషణ సాధన ఇంటర్‌ఫేస్‌ను అమలు చేస్తుంది, దీనివల్ల ముందుగా శిక్షణ పొందిన రిమోట్ సెన్సింగ్ డీప్ న్యూరల్ నెట్‌వర్క్‌లను సులభంగా అనుసంధానించవచ్చు:",
    stackTitle: "సాంకేతిక స్టాక్",
    stack: [
      { label: "ఫ్రంట్‌ఎండ్", title: "నెక్స్ట్.జేఎస్ 14+ (యాప్ రౌటర్)", desc: "రియాక్ట్ 18, టైప్‌స్క్రిప్ట్, టైల్‌విండ్, ఫ్రేమర్ మోషన్" },
      { label: "బ్యాకెండ్", title: "ఫాస్ట్‌ఏపీఐ & పైథాన్ 3.9+", desc: "పైడాంటిక్, యూవికార్న్, ఎస్‌క్యూలైట్" },
      { label: "కంప్యూటర్ విజన్", title: "ఓపెన్‌సీవీ, నమ్‌పై, సైపై", desc: "సైకిట్-ఇమేజ్, పిల్లో, మ్యాట్‌ప్లాట్‌లిబ్" },
      { label: "నివేదికలు & డిప్లాయ్", title: "రిపోర్ట్‌ల్యాబ్ & డాకర్", desc: "డాకర్ కంపోజ్, మల్టీ-స్టేజ్ బిల్డ్స్" },
    ],
  },
};

export default function AboutPage() {
  const { language } = useLanguage();
  const c = ABOUT_COPY[language];

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      <div className="space-y-3">
        <div className="inline-flex items-center space-x-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-mono font-semibold text-primary">
          <Satellite className="h-3.5 w-3.5" />
          <span>{c.badge}</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          {c.title}
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-3xl">
          {c.subtitle}
        </p>
      </div>

      <div className="rounded-xl border border-primary/30 bg-gradient-to-br from-card via-card to-primary/5 p-6 space-y-3 shadow-soft">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          {c.missionTitle}
        </h2>
        <div className="text-xs text-foreground/90 space-y-2 leading-relaxed">
          <p>
            <strong>{c.missionTitleLabel}</strong> {c.missionTitleText}
          </p>
          <p className="text-muted-foreground">
            <strong>{c.missionCoreLabel}</strong> {c.missionCoreText}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <GitBranch className="h-5 w-5 text-primary" />
          {c.pipelineTitle}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2 text-xs font-mono">
          {c.steps.map((s: any, idx: number) => (
            <div
              key={idx}
              className="rounded-xl border border-border bg-secondary/40 p-3.5 space-y-1.5 shadow-sm"
            >
              <span className="text-primary font-bold block text-[10px]">{s.tag}</span>
              <p className="text-foreground font-bold">{s.title}</p>
              <p className="text-[11px] text-muted-foreground font-sans">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Layers className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
          {c.toolsTitle}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {c.tools.map((tool: any, idx: number) => (
            <div key={idx} className="rounded-xl border border-border bg-card p-5 space-y-2 shadow-soft">
              <div className="flex items-center space-x-2">
                <span className={`h-2 w-2 rounded-full ${tool.dot}`} />
                <h3 className="font-bold text-foreground">{tool.name}</h3>
              </div>
              <p className="text-muted-foreground leading-relaxed">{tool.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Code2 className="h-5 w-5 text-primary" />
          {c.adapterTitle}
        </h2>
        <p className="text-xs text-muted-foreground leading-relaxed">{c.adapterDesc}</p>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 font-mono text-[11px] text-slate-200 overflow-x-auto shadow-inner">
          <pre>{`class DeepLearningChangeDetectionAdapter(AnalysisTool):
    name = "ChangeFormer_V2"
    is_baseline = False

    def can_handle(self, task_type: str) -> bool:
        return task_type == "CHANGE_DETECTION"

    def execute(self, inputs: Dict[str, Any], parameters: Dict[str, Any]) -> Dict[str, Any]:
        # 1. Forward pass through PyTorch Transformer weights
        # 2. Output high-resolution semantic change mask
        # 3. Compute verified statistical confidence
        return { ... }`}</pre>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Cpu className="h-5 w-5 text-primary" />
          {c.stackTitle}
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
          {c.stack.map((st: any, idx: number) => (
            <div key={idx} className="space-y-1">
              <span className="text-muted-foreground text-[10px]">{st.label}</span>
              <p className="font-bold text-foreground">{st.title}</p>
              <p className="text-muted-foreground font-sans text-[11px]">{st.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
