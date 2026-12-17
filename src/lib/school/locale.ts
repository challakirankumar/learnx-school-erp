/* School regional settings (Settings → School information → Regional defaults) applied app-wide.
 * Currency symbol and number grouping, timezone for clocks and timestamps, and interface language for
 * navigation and dates. Values load after sign-in and update immediately after Settings are saved. */
import { create } from "zustand";

export type Regional = { currency: string; timezone: string; language: string };

type CurDef = { code: string; symbol: string; locale: string };
const CURRENCIES: Record<string, CurDef> = {
  INR: { code: "INR", symbol: "₹", locale: "en-IN" },
  USD: { code: "USD", symbol: "$", locale: "en-US" },
  EUR: { code: "EUR", symbol: "€", locale: "en-IE" },
  GBP: { code: "GBP", symbol: "£", locale: "en-GB" },
  AED: { code: "AED", symbol: "AED ", locale: "en-AE" },
  SGD: { code: "SGD", symbol: "S$", locale: "en-SG" },
  NGN: { code: "NGN", symbol: "₦", locale: "en-NG" },
  KES: { code: "KES", symbol: "KSh ", locale: "en-KE" },
  GHS: { code: "GHS", symbol: "GH₵", locale: "en-GH" },
  ZAR: { code: "ZAR", symbol: "R ", locale: "en-ZA" },
};
const LANGS: Record<string, string> = { English: "en", Hindi: "hi", Kannada: "kn", Tamil: "ta", Telugu: "te", Marathi: "mr", "Bilingual (English + Hindi)": "en+hi" };

/** "INR (₹)" → INR definition; "Asia/Kolkata (GMT+5:30)" → "Asia/Kolkata". */
export const parseCurrency = (s?: string) => CURRENCIES[(s || "INR").split(" ")[0].toUpperCase()] || CURRENCIES.INR;
export const parseTimezone = (s?: string) => { const z = (s || "Asia/Kolkata").split(" ")[0]; try { new Intl.DateTimeFormat("en", { timeZone: z }); return z; } catch { return "Asia/Kolkata"; } };
export const parseLanguage = (s?: string) => LANGS[s || "English"] || "en";

let cur = CURRENCIES.INR, tz = "Asia/Kolkata", lang = "en";
const hasWindow = typeof window !== "undefined";
if (hasWindow) {
  try { const saved = JSON.parse(localStorage.getItem("lx-regional") || "null"); if (saved) { cur = parseCurrency(saved.currency); tz = parseTimezone(saved.timezone); lang = parseLanguage(saved.language); } } catch { /* ignore */ }
}

/** Currency symbol, e.g. "₹", "$", "KSh ". */
export const CUR = () => cur.symbol;
/** ISO currency code, e.g. "INR". */
export const CUR_CODE = () => cur.code;
/** Locale for numbers and money (follows the currency's region). */
export const NLOC = () => cur.locale;
/** Locale for dates and month names (follows the interface language; Latin digits). */
export const DLOC = () => (lang === "en" || lang === "en+hi" ? cur.locale : `${lang}-IN-u-nu-latn`);
/** Institution timezone (IANA name). */
export const TZ = () => tz;
/** Interface language code: en, hi, kn, ta, te, mr or en+hi. */
export const LANG = () => lang;

export const useRegional = create<{ version: number; regional: Regional | null }>(() => ({ version: 0, regional: null }));

export function applyRegional(r: Partial<Regional> | null | undefined) {
  if (!r) return;
  const next = { currency: r.currency || "INR (₹)", timezone: r.timezone || "Asia/Kolkata (GMT+5:30)", language: r.language || "English" };
  const changed = parseCurrency(next.currency) !== cur || parseTimezone(next.timezone) !== tz || parseLanguage(next.language) !== lang;
  cur = parseCurrency(next.currency); tz = parseTimezone(next.timezone); lang = parseLanguage(next.language);
  if (hasWindow) {
    try { localStorage.setItem("lx-regional", JSON.stringify(next)); } catch { /* ignore */ }
    document.documentElement.lang = lang === "en+hi" ? "en" : lang;
  }
  useRegional.setState(s => ({ regional: next, version: changed ? s.version + 1 : s.version }));
}

/* ---------- formatting ---------- */
const isDateOnly = (v: any) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** Money in the school currency. */
export const money = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || (n as any) === "" || Number.isNaN(Number(n)) ? "—" : (Number(n) < 0 ? "−" : "") + cur.symbol + Math.abs(Number(n)).toLocaleString(cur.locale, { maximumFractionDigits: digits });
/** Short money for KPI tiles: lakh/crore for rupees, K/M/B for every other currency. */
export const moneyShort = (n: number | null | undefined, sep = " ") => {
  const v = Number(n) || 0, a = Math.abs(v), sg = v < 0 ? "−" : "";
  if (cur.code === "INR") return a >= 1e7 ? `${sg}${cur.symbol}${(a / 1e7).toFixed(2)}${sep}cr` : a >= 1e5 ? `${sg}${cur.symbol}${(a / 1e5).toFixed(1)}${sep}L` : sg + money(a);
  return a >= 1e9 ? `${sg}${cur.symbol}${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${sg}${cur.symbol}${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `${sg}${cur.symbol}${(a / 1e3).toFixed(1)}K` : sg + money(a);
};
/** Date in the school's language; date-only strings are never shifted by the timezone. */
export const fmtDay = (v: any, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => {
  if (v === null || v === undefined || v === "") return "—";
  const d = v instanceof Date ? v : new Date(isDateOnly(v) ? `${v}T00:00:00Z` : v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString(DLOC(), { ...opts, timeZone: isDateOnly(v) ? "UTC" : tz });
};
/** Date + time in the school timezone. */
export const fmtStamp = (v: any, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) => {
  if (v === null || v === undefined || v === "") return "—";
  const d = v instanceof Date ? v : new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(v) ? v.replace(" ", "T") + "Z" : v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString(DLOC(), { ...opts, timeZone: tz });
};
/** Today's date (YYYY-MM-DD) in the school timezone. */
export const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** Hour of day (0–23) in the school timezone. */
export const hourNow = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(new Date())) % 24;

/* ---------- interface language (navigation, header, quick actions) ---------- */
const DICT: Record<string, Record<string, string>> = {
  hi: { Dashboard: "डैशबोर्ड", Admissions: "प्रवेश", Academics: "शैक्षणिक", LMS: "एलएमएस", Students: "छात्र", Staff: "कर्मचारी", Finance: "वित्त", Operations: "संचालन", Communication: "संचार", "AI Center": "एआई केंद्र", Reports: "रिपोर्ट", Administration: "प्रशासन", Settings: "सेटिंग्स", Logout: "लॉग आउट",
    "New enquiry": "नई पूछताछ", "Add student": "छात्र जोड़ें", "Collect fee": "शुल्क जमा करें", "Mark attendance": "उपस्थिति दर्ज करें", "Post announcement": "घोषणा पोस्ट करें", "New lesson plan": "नई पाठ योजना", Back: "वापस", Search: "खोजें", "Quick actions": "त्वरित कार्य", "Good morning": "सुप्रभात", "Good afternoon": "नमस्कार", "Good evening": "शुभ संध्या", "Birthdays today": "आज के जन्मदिन" },
  kn: { Dashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", Admissions: "ಪ್ರವೇಶಗಳು", Academics: "ಶೈಕ್ಷಣಿಕ", LMS: "ಎಲ್‌ಎಂಎಸ್", Students: "ವಿದ್ಯಾರ್ಥಿಗಳು", Staff: "ಸಿಬ್ಬಂದಿ", Finance: "ಹಣಕಾಸು", Operations: "ಕಾರ್ಯಾಚರಣೆ", Communication: "ಸಂವಹನ", "AI Center": "ಎಐ ಕೇಂದ್ರ", Reports: "ವರದಿಗಳು", Administration: "ಆಡಳಿತ", Settings: "ಸೆಟ್ಟಿಂಗ್‌ಗಳು", Logout: "ಲಾಗ್ ಔಟ್",
    "New enquiry": "ಹೊಸ ವಿಚಾರಣೆ", "Add student": "ವಿದ್ಯಾರ್ಥಿ ಸೇರಿಸಿ", "Collect fee": "ಶುಲ್ಕ ಸಂಗ್ರಹಿಸಿ", "Mark attendance": "ಹಾಜರಾತಿ ಗುರುತಿಸಿ", "Post announcement": "ಪ್ರಕಟಣೆ ಹಾಕಿ", "New lesson plan": "ಹೊಸ ಪಾಠ ಯೋಜನೆ", Back: "ಹಿಂದೆ", Search: "ಹುಡುಕಿ", "Quick actions": "ತ್ವರಿತ ಕ್ರಿಯೆಗಳು", "Good morning": "ಶುಭೋದಯ", "Good afternoon": "ಶುಭ ಮಧ್ಯಾಹ್ನ", "Good evening": "ಶುಭ ಸಂಜೆ", "Birthdays today": "ಇಂದಿನ ಹುಟ್ಟುಹಬ್ಬಗಳು" },
  ta: { Dashboard: "முகப்பு", Admissions: "சேர்க்கை", Academics: "கல்வி", LMS: "எல்எம்எஸ்", Students: "மாணவர்கள்", Staff: "பணியாளர்கள்", Finance: "நிதி", Operations: "செயல்பாடுகள்", Communication: "தொடர்பு", "AI Center": "ஏஐ மையம்", Reports: "அறிக்கைகள்", Administration: "நிர்வாகம்", Settings: "அமைப்புகள்", Logout: "வெளியேறு",
    "New enquiry": "புதிய விசாரணை", "Add student": "மாணவரைச் சேர்", "Collect fee": "கட்டணம் வசூல்", "Mark attendance": "வருகை பதிவு", "Post announcement": "அறிவிப்பு வெளியிடு", "New lesson plan": "புதிய பாடத் திட்டம்", Back: "பின்செல்", Search: "தேடு", "Quick actions": "விரைவு செயல்கள்", "Good morning": "காலை வணக்கம்", "Good afternoon": "மதிய வணக்கம்", "Good evening": "மாலை வணக்கம்", "Birthdays today": "இன்றைய பிறந்தநாள்கள்" },
  te: { Dashboard: "డాష్‌బోర్డ్", Admissions: "ప్రవేశాలు", Academics: "విద్యా విభాగం", LMS: "ఎల్‌ఎంఎస్", Students: "విద్యార్థులు", Staff: "సిబ్బంది", Finance: "ఆర్థికం", Operations: "కార్యకలాపాలు", Communication: "సమాచారం", "AI Center": "ఏఐ కేంద్రం", Reports: "నివేదికలు", Administration: "పరిపాలన", Settings: "సెట్టింగ్‌లు", Logout: "లాగ్ అవుట్",
    "New enquiry": "కొత్త విచారణ", "Add student": "విద్యార్థిని చేర్చు", "Collect fee": "ఫీజు వసూలు", "Mark attendance": "హాజరు నమోదు", "Post announcement": "ప్రకటన పోస్ట్", "New lesson plan": "కొత్త పాఠ ప్రణాళిక", Back: "వెనుకకు", Search: "వెతకండి", "Quick actions": "త్వరిత చర్యలు", "Good morning": "శుభోదయం", "Good afternoon": "శుభ మధ్యాహ్నం", "Good evening": "శుభ సాయంత్రం", "Birthdays today": "ఈరోజు పుట్టినరోజులు" },
  mr: { Dashboard: "डॅशबोर्ड", Admissions: "प्रवेश", Academics: "शैक्षणिक", LMS: "एलएमएस", Students: "विद्यार्थी", Staff: "कर्मचारी", Finance: "वित्त", Operations: "कामकाज", Communication: "संवाद", "AI Center": "एआय केंद्र", Reports: "अहवाल", Administration: "प्रशासन", Settings: "सेटिंग्ज", Logout: "लॉग आउट",
    "New enquiry": "नवीन चौकशी", "Add student": "विद्यार्थी जोडा", "Collect fee": "शुल्क जमा करा", "Mark attendance": "हजेरी नोंदवा", "Post announcement": "घोषणा प्रसिद्ध करा", "New lesson plan": "नवीन पाठ नियोजन", Back: "मागे", Search: "शोधा", "Quick actions": "जलद कृती", "Good morning": "सुप्रभात", "Good afternoon": "शुभ दुपार", "Good evening": "शुभ संध्याकाळ", "Birthdays today": "आजचे वाढदिवस" },
};
/** Translate a shell label into the school's interface language (English fallback; bilingual shows both). */
export function t(en: string): string {
  if (lang === "en") return en;
  if (lang === "en+hi") { const h = DICT.hi[en]; return h ? `${en} · ${h}` : en; }
  return DICT[lang]?.[en] || en;
}
