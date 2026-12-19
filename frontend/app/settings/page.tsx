"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BellOff,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Key,
  Laptop,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Satellite,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useTheme, Theme } from "@/lib/theme";
import { useLanguage, Language } from "@/lib/i18n";
import {
  clearAllAnalyses,
  createApiKey,
  fetchApiKeys,
  fetchAppSettings,
  fetchIntegrationsStatus,
  fetchSystemStatus,
  revokeApiKey,
  updateAppSettings,
} from "@/lib/api";
import {
  ApiKeyCreatedResponse,
  ApiKeyItem,
  AppSettings,
  IntegrationStatusItem,
  SystemStatus,
} from "@/types";

type TabKey = "profile" | "preferences" | "sources" | "notifications" | "integrations" | "api";

const SETTINGS_COPY: Record<Language, any> = {
  en: {
    saved: "Settings saved.",
    saveFailed: "Failed to save settings.",
    checkIntegrationsErr: "Could not check integration endpoints.",
    keyCreateErr: "Could not create API key.",
    keyRevoked: "API key revoked.",
    keyRevokeErr: "Failed to revoke API key.",
    historyCleared: "Analysis history cleared.",
    historyClearErr: "Failed to clear history.",
    profileTitle: "Operator Profile & Identity",
    displayName: "Display Name",
    save: "Save",
    saving: "Saving...",
    telemetryTitle: "Backend Telemetry",
    refresh: "Refresh",
    versionLabel: "VERSION",
    dbLabel: "DATABASE RECORDS",
    analysesWord: "Analyses",
    rastersWord: "Rasters",
    loadingTelemetry: "Loading telemetry...",
    clearHistoryTitle: "Clear Analysis History",
    clearHistoryDesc:
      "Remove historical analysis logs from the local database. Uploaded and STAC-imported image assets remain intact.",
    themeLight: "Light",
    themeLightSub: "Daylight lab",
    themeDark: "Dark",
    themeDarkSub: "Earth Intelligence OS",
    themeAuto: "Auto (System)",
    themeAutoSub: "Follows OS setting",
    langDesc:
      "Translates the entire interface, prompts, and analysis responses between English, Hindi, and Telugu.",
    defaultCloud: "Default Max Cloud Cover",
    defaultAoi: "Default AOI Side",
    maxKm: "max 15 km",
    sourcesTitle: "Enabled Near-Real-Time Data Sources",
    sourcesDesc:
      "Toggle which near-real-time satellite collections are active for STAC search & ingestion workflows.",
    enabled: "ENABLED",
    disabled: "DISABLED",
    notifTitle: "Arrives with Earth Watchdog",
    notifDesc:
      "Automated AOI monitoring alerts, change-threshold webhooks, and email digests are disabled in this build and will arrive with the Earth Watchdog module.",
    notifBadge: "Module Disabled",
    integTitle: "Live Upstream Provider Health",
    integDesc:
      "Verified via 3 s live HTTP probes (60 s cache). Status is only green when the upstream check succeeds.",
    latencyLabel: "Latency",
    checkedLabel: "Checked",
    connectedOk: "Connected (OK)",
    apiCreateTitle: "Create API Key",
    apiCreateDescPrefix: "Keys are stored as SHA-256 hashes. When",
    apiCreateDescMid: "pass the key in the",
    apiCreateDescEnd: "header.",
    apiPlaceholder: "Key label (e.g. Demo Client)",
    generateKey: "Generate Key",
    colLabel: "Label",
    colPrefix: "Prefix",
    colCreated: "Created",
    colStatus: "Status",
    colAction: "Action",
    revoked: "REVOKED",
    active: "ACTIVE",
    revoke: "Revoke",
    noKeys: "No API keys generated yet.",
    copyModalTitle: "Copy Your New API Key",
    copyModalDesc1: "This full key is displayed",
    copyModalOnce: "once",
    copyModalDesc2: "Store it securely now — you will only see its prefix",
    copyModalDesc3: "later.",
    copied: "Copied",
    copy: "Copy",
    done: "Done",
    revokeModalTitle: "Revoke API Key?",
    revokeModalDesc:
      "Any clients authenticating with this key will immediately receive HTTP 403 when enforcement is enabled.",
    cancel: "Cancel",
    confirmRevoke: "Confirm Revoke",
    clearModalTitle: "Clear All Analysis History?",
    clearModalDesc:
      "This deletes all saved analysis records from SQLite. This action cannot be undone.",
    clearing: "Clearing...",
    clearHistoryBtn: "Clear History",
    sources: {
      "sentinel-2-l2a": {
        name: "Sentinel-2 L2A (Earth Search AWS)",
        desc: "10 m–20 m near-real-time optical/multispectral imagery with SCL cloud mask.",
      },
      "sentinel-1-rtc": {
        name: "Sentinel-1 RTC (Microsoft Planetary Computer)",
        desc: "All-weather C-band SAR backscatter (VV / VH) radiometrically terrain corrected.",
      },
      "landsat-c2-l2": {
        name: "USGS Landsat Collection 2 L2 (Planetary Computer)",
        desc: "30 m multispectral historical & near-real-time thermal/optical catalog.",
      },
      "nasa-gibs": {
        name: "NASA GIBS (WMTS)",
        desc: "Global Imagery Browse Services reference layers.",
      },
      "copernicus-cdse": {
        name: "ESA Copernicus Data Space (CDSE STAC)",
        desc: "European Space Agency catalog metadata endpoint.",
      },
    },
  },
  hi: {
    saved: "सेटिंग्स सहेजी गईं।",
    saveFailed: "सेटिंग्स सहेजने में विफल।",
    checkIntegrationsErr: "एकीकरण एंडपॉइंट की जाँच नहीं हो सकी।",
    keyCreateErr: "एपीआई कुंजी नहीं बनाई जा सकी।",
    keyRevoked: "एपीआई कुंजी रद्द कर दी गई।",
    keyRevokeErr: "एपीआई कुंजी रद्द करने में विफल।",
    historyCleared: "विश्लेषण इतिहास साफ़ कर दिया गया।",
    historyClearErr: "इतिहास साफ़ करने में विफल।",
    profileTitle: "ऑपरेटर प्रोफ़ाइल और पहचान",
    displayName: "प्रदर्शन नाम",
    save: "सहेजें",
    saving: "सहेजा जा रहा है...",
    telemetryTitle: "बैकएंड टेलीमेट्री",
    refresh: "ताज़ा करें",
    versionLabel: "संस्करण",
    dbLabel: "डेटाबेस रिकॉर्ड",
    analysesWord: "विश्लेषण",
    rastersWord: "रास्टर",
    loadingTelemetry: "टेलीमेट्री लोड हो रही है...",
    clearHistoryTitle: "विश्लेषण इतिहास साफ़ करें",
    clearHistoryDesc:
      "स्थानीय डेटाबेस से पुराने विश्लेषण रिकॉर्ड हटाएँ। अपलोड और स्टैक से आयातित छवियाँ सुरक्षित रहेंगी।",
    themeLight: "हल्का",
    themeLightSub: "दिन की प्रयोगशाला",
    themeDark: "गहरा",
    themeDarkSub: "पृथ्वी बुद्धिमत्ता प्रणाली",
    themeAuto: "स्वतः (सिस्टम)",
    themeAutoSub: "डिवाइस सेटिंग के अनुसार",
    langDesc:
      "पूरे इंटरफ़ेस, सुझावों और विश्लेषण उत्तरों को अंग्रेज़ी, हिन्दी और तेलुगु में बदलता है।",
    defaultCloud: "डिफ़ॉल्ट अधिकतम बादल आवरण",
    defaultAoi: "डिफ़ॉल्ट रुचि क्षेत्र भुजा",
    maxKm: "अधिकतम 15 कि.मी.",
    sourcesTitle: "सक्रिय डेटा स्रोत",
    sourcesDesc:
      "स्टैक खोज और इनजेशन के लिए कौन-से उपग्रह संग्रह सक्रिय हैं, यह चुनें।",
    enabled: "सक्रिय",
    disabled: "निष्क्रिय",
    notifTitle: "अर्थ वॉचडॉग के साथ उपलब्ध होगा",
    notifDesc:
      "स्वचालित रुचि क्षेत्र अलर्ट, परिवर्तन वेबहुक और ईमेल सारांश इस संस्करण में बंद हैं और अर्थ वॉचडॉग मॉड्यूल के साथ आएँगे।",
    notifBadge: "मॉड्यूल बंद",
    integTitle: "प्रदाता स्वास्थ्य स्थिति",
    integDesc:
      "3 सेकंड की लाइव जाँच (60 सेकंड कैश) द्वारा सत्यापित। जाँच सफल होने पर ही स्थिति हरी दिखती है।",
    latencyLabel: "विलंब",
    checkedLabel: "जाँचा गया",
    connectedOk: "जुड़ा हुआ (ठीक)",
    apiCreateTitle: "एपीआई कुंजी बनाएँ",
    apiCreateDescPrefix: "कुंजियाँ सुरक्षित हैश के रूप में सहेजी जाती हैं। जब",
    apiCreateDescMid: "तो कुंजी को",
    apiCreateDescEnd: "हेडर में भेजें।",
    apiPlaceholder: "कुंजी लेबल (जैसे डेमो क्लाइंट)",
    generateKey: "कुंजी बनाएँ",
    colLabel: "लेबल",
    colPrefix: "उपसर्ग",
    colCreated: "निर्मित",
    colStatus: "स्थिति",
    colAction: "क्रिया",
    revoked: "रद्द",
    active: "सक्रिय",
    revoke: "रद्द करें",
    noKeys: "अभी तक कोई एपीआई कुंजी नहीं बनाई गई है।",
    copyModalTitle: "अपनी नई एपीआई कुंजी कॉपी करें",
    copyModalDesc1: "यह पूरी कुंजी केवल",
    copyModalOnce: "एक बार",
    copyModalDesc2: "दिखाई जाती है। इसे अभी सुरक्षित सहेजें — बाद में केवल उपसर्ग",
    copyModalDesc3: "दिखाई देगा।",
    copied: "कॉपी हो गया",
    copy: "कॉपी करें",
    done: "पूर्ण",
    revokeModalTitle: "एपीआई कुंजी रद्द करें?",
    revokeModalDesc:
      "प्रवर्तन सक्रिय होने पर इस कुंजी का उपयोग करने वाले क्लाइंट को तुरंत पहुँच अस्वीकृति मिलेगी।",
    cancel: "रद्द करें",
    confirmRevoke: "रद्द करने की पुष्टि करें",
    clearModalTitle: "सारा विश्लेषण इतिहास साफ़ करें?",
    clearModalDesc:
      "यह स्थानीय डेटाबेस से सभी सहेजे गए विश्लेषण रिकॉर्ड हटा देता है। यह क्रिया वापस नहीं ली जा सकती।",
    clearing: "साफ़ किया जा रहा है...",
    clearHistoryBtn: "इतिहास साफ़ करें",
    sources: {
      "sentinel-2-l2a": {
        name: "सेंटिनल-2 एल2ए (अर्थ सर्च)",
        desc: "क्लाउड मास्क के साथ 10–20 मी. ऑप्टिकल/मल्टीस्पेक्ट्रल उपग्रह छवियाँ।",
      },
      "sentinel-1-rtc": {
        name: "सेंटिनल-1 आरटीसी (प्लैनेटरी कंप्यूटर)",
        desc: "हर मौसम में काम करने वाला सी-बैंड एसएआर रडार डेटा।",
      },
      "landsat-c2-l2": {
        name: "लैंडसैट कलेक्शन 2 एल2",
        desc: "30 मी. मल्टीस्पेक्ट्रल ऐतिहासिक और थर्मल/ऑप्टिकल सूची।",
      },
      "nasa-gibs": {
        name: "नासा गिब्स (डब्ल्यूएमटीएस)",
        desc: "वैश्विक छवि संदर्भ परतें।",
      },
      "copernicus-cdse": {
        name: "कोपरनिकस डेटा स्पेस (स्टैक)",
        desc: "यूरोपीय अंतरिक्ष एजेंसी सूची मेटाडेटा सेवा।",
      },
    },
  },
  te: {
    saved: "సెట్టింగ్‌లు సేవ్ చేయబడ్డాయి.",
    saveFailed: "సెట్టింగ్‌లను సేవ్ చేయలేకపోయాము.",
    checkIntegrationsErr: "అనుసంధాన సేవలను తనిఖీ చేయలేకపోయాము.",
    keyCreateErr: "ఏపీఐ కీని రూపొందించలేకపోయాము.",
    keyRevoked: "ఏపీఐ కీ రద్దు చేయబడింది.",
    keyRevokeErr: "ఏపీఐ కీని రద్దు చేయలేకపోయాము.",
    historyCleared: "విశ్లేషణ చరిత్ర తొలగించబడింది.",
    historyClearErr: "చరిత్రను తొలగించలేకపోయాము.",
    profileTitle: "ఆపరేటర్ ప్రొఫైల్ మరియు గుర్తింపు",
    displayName: "ప్రదర్శన పేరు",
    save: "సేవ్ చేయండి",
    saving: "సేవ్ అవుతోంది...",
    telemetryTitle: "బ్యాకెండ్ టెలిమెట్రీ",
    refresh: "రిఫ్రెష్",
    versionLabel: "వెర్షన్",
    dbLabel: "డేటాబేస్ రికార్డులు",
    analysesWord: "విశ్లేషణలు",
    rastersWord: "రాస్టర్లు",
    loadingTelemetry: "టెలిమెట్రీ లోడ్ అవుతోంది...",
    clearHistoryTitle: "విశ్లేషణ చరిత్రను శుభ్రం చేయండి",
    clearHistoryDesc:
      "స్థానిక డేటాబేస్ నుండి పాత విశ్లేషణ రికార్డులను తొలగించండి. అప్‌లోడ్ మరియు స్టాక్ చిత్రాలు భద్రంగా ఉంటాయి.",
    themeLight: "లైట్",
    themeLightSub: "పగటి ల్యాబ్",
    themeDark: "డార్క్",
    themeDarkSub: "భూ మేధస్సు వ్యవస్థ",
    themeAuto: "స్వయం (సిస్టమ్)",
    themeAutoSub: "పరికర సెట్టింగ్ ప్రకారం",
    langDesc:
      "మొత్తం ఇంటర్‌ఫేస్, సూచనలు మరియు విశ్లేషణ సమాధానాలను ఆంగ్లం, హిందీ మరియు తెలుగు మధ్య మారుస్తుంది.",
    defaultCloud: "డిఫాల్ట్ గరిష్ట మేఘావృతం",
    defaultAoi: "డిఫాల్ట్ ఆసక్తి ప్రాంత భుజం",
    maxKm: "గరిష్టంగా 15 కి.మీ.",
    sourcesTitle: "సక్రియ డేటా వనరులు",
    sourcesDesc:
      "స్టాక్ శోధన మరియు సేకరణ కోసం ఏ ఉపగ్రహ సేకరణలు సక్రియంగా ఉండాలో ఎంచుకోండి.",
    enabled: "సక్రియం",
    disabled: "నిష్క్రియం",
    notifTitle: "ఎర్త్ వాచ్‌డాగ్‌తో వస్తుంది",
    notifDesc:
      "స్వయంచాలక హెచ్చరికలు, మార్పు వెబ్‌హుక్‌లు మరియు ఈమెయిల్ సారాంశాలు ఈ బిల్డ్‌లో నిలిపివేయబడ్డాయి మరియు ఎర్త్ వాచ్‌డాగ్ మాడ్యూల్‌తో వస్తాయి.",
    notifBadge: "మాడ్యూల్ నిలిపివేయబడింది",
    integTitle: "ప్రదాత ఆరోగ్య స్థితి",
    integDesc:
      "3 సెకన్ల ప్రత్యక్ష తనిఖీ (60 సెకన్ల క్యాష్) ద్వారా ధృవీకరించబడింది. తనిఖీ విజయవంతమైతేనే ఆకుపచ్చ రంగు కనిపిస్తుంది.",
    latencyLabel: "ఆలస్యం",
    checkedLabel: "తనిఖీ సమయం",
    connectedOk: "అనుసంధానించబడింది (సరిగ్గా ఉంది)",
    apiCreateTitle: "ఏపీఐ కీని రూపొందించండి",
    apiCreateDescPrefix: "కీలు సురక్షిత హ్యాష్‌గా నిల్వ చేయబడతాయి.",
    apiCreateDescMid: "సక్రియంగా ఉన్నప్పుడు కీని",
    apiCreateDescEnd: "హెడర్‌లో పంపండి.",
    apiPlaceholder: "కీ లేబుల్ (ఉదా. డెమో క్లయింట్)",
    generateKey: "కీ రూపొందించండి",
    colLabel: "లేబుల్",
    colPrefix: "ఉపసర్గ",
    colCreated: "సృష్టించిన సమయం",
    colStatus: "స్థితి",
    colAction: "చర్య",
    revoked: "రద్దు చేయబడింది",
    active: "సక్రియం",
    revoke: "రద్దు చేయి",
    noKeys: "ఇంకా ఏపీఐ కీలు రూపొందించబడలేదు.",
    copyModalTitle: "మీ కొత్త ఏపీఐ కీని కాపీ చేయండి",
    copyModalDesc1: "ఈ పూర్తి కీ కేవలం",
    copyModalOnce: "ఒక్కసారి మాత్రమే",
    copyModalDesc2: "కనిపిస్తుంది. దీన్ని ఇప్పుడే భద్రపరచండి — తర్వాత ఉపసర్గ మాత్రమే",
    copyModalDesc3: "కనిపిస్తుంది.",
    copied: "కాపీ అయింది",
    copy: "కాపీ చేయి",
    done: "పూర్తయింది",
    revokeModalTitle: "ఏపీఐ కీని రద్దు చేయాలా?",
    revokeModalDesc:
      "అమలు సక్రియంగా ఉన్నప్పుడు ఈ కీని ఉపయోగించే క్లయింట్‌లకు వెంటనే యాక్సెస్ తిరస్కరించబడుతుంది.",
    cancel: "రద్దు",
    confirmRevoke: "రద్దు నిర్ధారించండి",
    clearModalTitle: "మొత్తం విశ్లేషణ చరిత్రను తొలగించాలా?",
    clearModalDesc:
      "ఇది స్థానిక డేటాబేస్ నుండి సేవ్ చేసిన అన్ని విశ్లేషణ రికార్డులను తొలగిస్తుంది. ఈ చర్యను వెనక్కి తీసుకోలేరు.",
    clearing: "తొలగిస్తోంది...",
    clearHistoryBtn: "చరిత్ర తొలగించండి",
    sources: {
      "sentinel-2-l2a": {
        name: "సెంటినెల్-2 ఎల్2ఏ (ఎర్త్ సెర్చ్)",
        desc: "క్లౌడ్ మాస్క్‌తో 10–20 మీ. ఆప్టికల్/మల్టీస్పెక్ట్రల్ ఉపగ్రహ చిత్రాలు.",
      },
      "sentinel-1-rtc": {
        name: "సెంటినెల్-1 ఆర్‌టీసీ (ప్లానెటరీ కంప్యూటర్)",
        desc: "అన్ని వాతావరణాల్లో పనిచేసే సి-బ్యాండ్ ఎస్ఏఆర్ రాడార్ డేటా.",
      },
      "landsat-c2-l2": {
        name: "ల్యాండ్‌శాట్ కలెక్షన్ 2 ఎల్2",
        desc: "30 మీ. మల్టీస్పెక్ట్రల్ చారిత్రక మరియు థర్మల్/ఆప్టికల్ జాబితా.",
      },
      "nasa-gibs": {
        name: "నాసా గిబ్స్ (డబ్ల్యూఎంటీఎస్)",
        desc: "ప్రపంచ చిత్ర సూచన పొరలు.",
      },
      "copernicus-cdse": {
        name: "కోపర్నికస్ డేటా స్పేస్ (స్టాక్)",
        desc: "యూరోపియన్ అంతరిక్ష సంస్థ మెటాడేటా సేవ.",
      },
    },
  },
};

const DATA_SOURCE_IDS = [
  "sentinel-2-l2a",
  "sentinel-1-rtc",
  "landsat-c2-l2",
  "nasa-gibs",
  "copernicus-cdse",
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const c = SETTINGS_COPY[language];

  const [activeTab, setActiveTab] = useState<TabKey>("profile");
  const [appSettings, setAppSettings] = useState<AppSettings>({
    display_name: "Earth Observation Specialist",
    language: "en",
    theme: "light",
    default_cloud_max: 30,
    default_aoi_km: 8,
    enabled_sources: ["sentinel-2-l2a", "sentinel-1-rtc"],
  });

  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [isLoadingIntegrations, setIsLoadingIntegrations] = useState(false);

  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [createdKeyModal, setCreatedKeyModal] = useState<ApiKeyCreatedResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [revokeConfirmId, setRevokeConfirmId] = useState<string | null>(null);

  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async () => {
    fetchSystemStatus().then(setSystemStatus).catch(() => {});
    fetchAppSettings()
      .then((s) => {
        setAppSettings(s);
        if (s.theme === "light" || s.theme === "dark" || s.theme === "auto") {
          setTheme(s.theme);
        }
        if (s.language === "en" || s.language === "hi" || s.language === "te") {
          setLanguage(s.language);
        }
      })
      .catch(() => {});
    fetchApiKeys().then(setApiKeys).catch(() => {});
    loadIntegrations(false);
  };

  const loadIntegrations = async (refresh: boolean) => {
    setIsLoadingIntegrations(true);
    try {
      const items = await fetchIntegrationsStatus(refresh);
      setIntegrations(items);
    } catch (err: any) {
      showToast("error", err.message || c.checkIntegrationsErr);
    } finally {
      setIsLoadingIntegrations(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    setIsSaving(true);
    try {
      const next = await updateAppSettings(patch);
      setAppSettings(next);
      if (patch.theme) setTheme(patch.theme as Theme);
      if (patch.language) setLanguage(patch.language as Language);
      showToast("success", c.saved);
    } catch (err: any) {
      showToast("error", err.message || c.saveFailed);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleSource = (id: string) => {
    const exists = appSettings.enabled_sources.includes(id);
    const updated = exists
      ? appSettings.enabled_sources.filter((s) => s !== id)
      : [...appSettings.enabled_sources, id];
    setAppSettings((prev) => ({ ...prev, enabled_sources: updated }));
    handleSaveSettings({ enabled_sources: updated });
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyLabel.trim()) return;
    setIsCreatingKey(true);
    try {
      const created = await createApiKey(newKeyLabel.trim());
      setCreatedKeyModal(created);
      setCopiedKey(false);
      setNewKeyLabel("");
      const keys = await fetchApiKeys();
      setApiKeys(keys);
    } catch (err: any) {
      showToast("error", err.message || c.keyCreateErr);
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      await revokeApiKey(id);
      setRevokeConfirmId(null);
      setApiKeys(await fetchApiKeys());
      showToast("success", c.keyRevoked);
    } catch (err: any) {
      showToast("error", err.message || c.keyRevokeErr);
    }
  };

  const handleClearHistory = async () => {
    setIsClearing(true);
    try {
      await clearAllAnalyses();
      setShowClearModal(false);
      showToast("success", c.historyCleared);
      fetchSystemStatus().then(setSystemStatus).catch(() => {});
    } catch (err: any) {
      showToast("error", err.message || c.historyClearErr);
    } finally {
      setIsClearing(false);
    }
  };

  const TABS: Array<{ key: TabKey; label: string; icon: any }> = [
    { key: "profile", label: t("settings.tab.profile"), icon: User },
    { key: "preferences", label: t("settings.tab.preferences"), icon: Sliders },
    { key: "sources", label: t("settings.tab.sources"), icon: Database },
    { key: "notifications", label: t("settings.tab.notifications"), icon: BellOff },
    { key: "integrations", label: t("settings.tab.integrations"), icon: Satellite },
    { key: "api", label: t("settings.tab.api"), icon: Key },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
          <Settings className="h-6 w-6 text-cyan-600 dark:text-cyan-400" />
          <span>{t("settings.title")}</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">{t("settings.subtitle")}</p>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border p-3 text-xs font-semibold ${
            toast.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-500" />
            )}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-soft">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                active
                  ? "bg-[#071426] text-cyan-300 border border-cyan-500/30 shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROFILE */}
      {activeTab === "profile" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <User className="h-4 w-4 text-cyan-500" />
              {c.profileTitle}
            </h2>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#071426] border border-cyan-400/30 text-cyan-300 font-bold text-lg flex-shrink-0">
                SQ
              </div>
              <div className="flex-1 max-w-md space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  {c.displayName}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={appSettings.display_name}
                    onChange={(e) =>
                      setAppSettings((prev) => ({ ...prev, display_name: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isSaving || !appSettings.display_name.trim()}
                    onClick={() => handleSaveSettings({ display_name: appSettings.display_name })}
                    className="rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
                  >
                    {c.save}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Server className="h-4 w-4 text-cyan-500" />
                {c.telemetryTitle}
              </h2>
              <button
                type="button"
                onClick={() => fetchSystemStatus().then(setSystemStatus).catch(() => {})}
                className="flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{c.refresh}</span>
              </button>
            </div>
            {systemStatus ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1">
                  <span className="text-muted-foreground text-[10px]">{c.versionLabel}</span>
                  <p className="font-bold text-foreground">v{systemStatus.version} ({systemStatus.status})</p>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1">
                  <span className="text-muted-foreground text-[10px]">{c.dbLabel}</span>
                  <p className="font-bold text-foreground">
                    {systemStatus.database_records.analyses} {c.analysesWord} &bull; {systemStatus.database_records.images} {c.rastersWord}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{c.loadingTelemetry}</p>
            )}
          </div>

          <div className="rounded-xl border border-rose-500/30 bg-card p-6 space-y-3 shadow-soft">
            <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <Trash2 className="h-4 w-4" />
              {c.clearHistoryTitle}
            </h2>
            <p className="text-xs text-muted-foreground">{c.clearHistoryDesc}</p>
            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 className="h-4 w-4" />
              <span>{c.clearHistoryTitle}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: PREFERENCES */}
      {activeTab === "preferences" && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-6 shadow-soft">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-foreground">{t("settings.theme")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
              {[
                { key: "light" as Theme, label: c.themeLight, sub: c.themeLightSub, icon: Sun },
                { key: "dark" as Theme, label: c.themeDark, sub: c.themeDarkSub, icon: Moon },
                { key: "auto" as Theme, label: c.themeAuto, sub: c.themeAutoSub, icon: Laptop },
              ].map((opt) => {
                const Icon = opt.icon;
                const selected = theme === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setTheme(opt.key);
                      setAppSettings((prev) => ({ ...prev, theme: opt.key }));
                      handleSaveSettings({ theme: opt.key });
                    }}
                    className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                      selected
                        ? "border-cyan-500 bg-cyan-500/10 ring-2 ring-cyan-500/20"
                        : "border-border bg-secondary/30 hover:bg-secondary"
                    }`}
                  >
                    <Icon className="h-5 w-5 text-cyan-500" />
                    <div>
                      <p className="text-xs font-bold text-foreground">{opt.label}</p>
                      <p className="text-[10px] text-muted-foreground">{opt.sub}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-border">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Globe className="h-4 w-4 text-cyan-500" />
              {t("settings.language")}
            </h2>
            <p className="text-xs text-muted-foreground">{c.langDesc}</p>
            <div className="grid grid-cols-3 gap-3 max-w-md">
              {[
                { code: "en" as Language, label: "English" },
                { code: "hi" as Language, label: "हिन्दी" },
                { code: "te" as Language, label: "తెలుగు" },
              ].map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setLanguage(lang.code);
                    setAppSettings((prev) => ({ ...prev, language: lang.code }));
                    handleSaveSettings({ language: lang.code });
                  }}
                  className={`rounded-xl border py-2.5 px-3 text-xs font-bold transition-all ${
                    language === lang.code
                      ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                      : "border-border bg-secondary/30 text-foreground hover:bg-secondary"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl pt-2 border-t border-border">
            <label className="flex items-center justify-between rounded-xl border border-border bg-secondary/20 px-3 py-2.5 text-xs font-semibold text-foreground cursor-pointer">
              <span>{t("settings.sound")}</span>
              <input
                type="checkbox"
                defaultChecked={typeof window !== "undefined" ? localStorage.getItem("satquery-sound") !== "false" : true}
                onChange={(e) => localStorage.setItem("satquery-sound", e.target.checked ? "true" : "false")}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-border bg-secondary/20 px-3 py-2.5 text-xs font-semibold text-foreground cursor-pointer">
              <span>{t("settings.voice")}</span>
              <input
                type="checkbox"
                defaultChecked={typeof window !== "undefined" ? localStorage.getItem("satquery-voice-auto") === "true" : false}
                onChange={(e) => localStorage.setItem("satquery-voice-auto", e.target.checked ? "true" : "false")}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl pt-2 border-t border-border">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {c.defaultCloud} ({appSettings.default_cloud_max}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={appSettings.default_cloud_max}
                onChange={(e) =>
                  setAppSettings((prev) => ({ ...prev, default_cloud_max: Number(e.target.value) }))
                }
                className="w-full accent-cyan-600"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {c.defaultAoi} ({appSettings.default_aoi_km} km, {c.maxKm})
              </label>
              <input
                type="range"
                min={1}
                max={15}
                value={appSettings.default_aoi_km}
                onChange={(e) =>
                  setAppSettings((prev) => ({ ...prev, default_aoi_km: Number(e.target.value) }))
                }
                className="w-full accent-cyan-600"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={() =>
              handleSaveSettings({
                default_cloud_max: appSettings.default_cloud_max,
                default_aoi_km: appSettings.default_aoi_km,
              })
            }
            className="rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700 disabled:opacity-50"
          >
            {isSaving ? c.saving : t("settings.save")}
          </button>
        </div>
      )}

      {/* TAB 3: DATA SOURCES */}
      {activeTab === "sources" && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
          <div>
            <h2 className="text-sm font-bold text-foreground">{c.sourcesTitle}</h2>
            <p className="text-xs text-muted-foreground mt-1">{c.sourcesDesc}</p>
          </div>

          <div className="divide-y divide-border">
            {DATA_SOURCE_IDS.map((id) => {
              const src = c.sources[id];
              const enabled = appSettings.enabled_sources.includes(id);
              return (
                <div key={id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-foreground">{src.name}</p>
                    <p className="text-[11px] text-muted-foreground">{src.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleSource(id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-mono font-bold border transition-all ${
                      enabled
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                        : "border-border bg-secondary text-muted-foreground"
                    }`}
                  >
                    {enabled ? c.enabled : c.disabled}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS */}
      {activeTab === "notifications" && (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-3 shadow-soft">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
            <BellOff className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-bold text-foreground">{c.notifTitle}</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">{c.notifDesc}</p>
          <span className="inline-block rounded-full border border-border bg-secondary px-3 py-1 text-[10px] font-mono text-muted-foreground uppercase">
            {c.notifBadge}
          </span>
        </div>
      )}

      {/* TAB 5: INTEGRATIONS */}
      {activeTab === "integrations" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">{c.integTitle}</h2>
              <p className="text-xs text-muted-foreground">{c.integDesc}</p>
            </div>
            <button
              type="button"
              disabled={isLoadingIntegrations}
              onClick={() => loadIntegrations(true)}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingIntegrations ? "animate-spin" : ""}`} />
              <span>{t("settings.recheck")}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations.map((item) => {
              const badgeClass =
                item.status === "ok"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : item.status === "degraded"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400";
              return (
                <div
                  key={item.name}
                  className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-4 shadow-soft"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground font-mono truncate">{item.provider}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">
                      {c.latencyLabel}: {item.latency_ms} ms &bull; {c.checkedLabel}:{" "}
                      {new Date(item.checked_at).toLocaleTimeString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-mono font-bold uppercase flex-shrink-0 ${badgeClass}`}
                  >
                    {item.status === "ok" ? c.connectedOk : item.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: API ACCESS */}
      {activeTab === "api" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Key className="h-4 w-4 text-cyan-500" />
                {c.apiCreateTitle}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {c.apiCreateDescPrefix} <code className="font-mono">ENFORCE_API_KEY=true</code>, {c.apiCreateDescMid}{" "}
                <code className="font-mono">X-API-Key</code> {c.apiCreateDescEnd}
              </p>
            </div>

            <form onSubmit={handleCreateKey} className="flex flex-col sm:flex-row gap-2 max-w-lg">
              <input
                type="text"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder={c.apiPlaceholder}
                className="flex-1 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isCreatingKey || !newKeyLabel.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white hover:from-teal-700 hover:to-cyan-700 disabled:opacity-50"
              >
                {isCreatingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{c.generateKey}</span>
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-secondary/40 text-[10px] font-mono uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">{c.colLabel}</th>
                  <th className="px-4 py-3">{c.colPrefix}</th>
                  <th className="px-4 py-3">{c.colCreated}</th>
                  <th className="px-4 py-3">{c.colStatus}</th>
                  <th className="px-4 py-3 text-right">{c.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {apiKeys.length > 0 ? (
                  apiKeys.map((k) => (
                    <tr key={k.id}>
                      <td className="px-4 py-3 font-semibold text-foreground">{k.label}</td>
                      <td className="px-4 py-3 font-mono text-cyan-600 dark:text-cyan-400">{k.prefix}...</td>
                      <td className="px-4 py-3 font-mono text-muted-foreground">
                        {new Date(k.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                            k.revoked
                              ? "bg-rose-500/10 text-rose-500 border border-rose-500/30"
                              : "bg-emerald-500/10 text-emerald-500 border border-emerald-500/30"
                          }`}
                        >
                          {k.revoked ? c.revoked : c.active}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!k.revoked && (
                          <button
                            type="button"
                            onClick={() => setRevokeConfirmId(k.id)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                          >
                            {c.revoke}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      {c.noKeys}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Copy-Once API Key Modal */}
      {createdKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-cyan-500/30 bg-card p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                {c.copyModalTitle}
              </h3>
              <button type="button" onClick={() => setCreatedKeyModal(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {c.copyModalDesc1} <strong>{c.copyModalOnce}</strong>. {c.copyModalDesc2} (<code className="font-mono">{createdKeyModal.prefix}...</code>) {c.copyModalDesc3}
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 p-3">
              <code className="flex-1 text-xs font-mono text-foreground break-all">{createdKeyModal.api_key}</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdKeyModal.api_key);
                  setCopiedKey(true);
                }}
                className="rounded-md bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1"
              >
                {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey ? c.copied : c.copy}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCreatedKeyModal(null)}
              className="w-full rounded-lg bg-secondary py-2 text-xs font-bold text-foreground hover:bg-secondary/80"
            >
              {c.done}
            </button>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {revokeConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-foreground">{c.revokeModalTitle}</h3>
            <p className="text-xs text-muted-foreground">{c.revokeModalDesc}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeConfirmId(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                onClick={() => handleRevokeKey(revokeConfirmId)}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                {c.confirmRevoke}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear History Confirmation Modal */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-foreground">{c.clearModalTitle}</h3>
            <p className="text-xs text-muted-foreground">{c.clearModalDesc}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={handleClearHistory}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isClearing ? c.clearing : c.clearHistoryBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
