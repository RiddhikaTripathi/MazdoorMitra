/** Message catalog. "hi" = Devanagari (spoken with a Hindi voice), "hinglish" = Roman script (spoken with an Indian-English voice). */
import type { Field, HistoryItem, LangId, Summary } from "../types.ts";
import { formatDate, addDays, type ErrorCode } from "./pending.ts";

export interface Msgs {
  speechLang: string[]; // preferred TTS locales, in order
  greeting: string; dateWord(date: string, today: string): string;
  readWork(dw: string, hours: string, amt: string): string; readWorkNoWage(dw: string, hours: string): string; readPay(dw: string, amt: string): string;
  ask(field: Field): string; notUnderstood(field: Field): string; askChange: string; askHoursOrAmount: string;
  savedWork: string; savedPay: string; duplicate: string; discarded: string; repeat: string; noSpeech: string;
  help: string; mixed: string; multiDay: string; yesNo: string; unclearNumbers: string; manual: string;
  errDenied: string; errNoMic: string; errUnsupported: string; errNetworkStt: string; ttsFail: string;
  saveFailed(detail: string): string; saveNetwork: string; loadFailed: string; incomplete: string;
  balance(s: Summary): string; workdays(n: number): string; history(items: HistoryItem[]): string;
  fieldError(c: ErrorCode): string;
  ui: Record<string, string>;
}

const hiItem = (i: HistoryItem) => i.type === "work"
  ? `${formatDate(i.date)} को ${i.hours_worked} घंटे काम, ${i.amount_display ?? "मजदूरी दर्ज नहीं"}`
  : `${formatDate(i.date)} को ${i.amount_display} पेमेंट मिला`;
const hgItem = (i: HistoryItem) => i.type === "work"
  ? `${formatDate(i.date)} ko ${i.hours_worked} ghante kaam, ${i.amount_display ?? "mazdoori darj nahi"}`
  : `${formatDate(i.date)} ko ${i.amount_display} payment mila`;

const hi: Msgs = {
  speechLang: ["hi-IN"],
  greeting: "नमस्ते! मैं मज़दूरमित्र हूँ। आप अपना काम और पेमेंट बोलकर रिकॉर्ड कर सकते हैं।",
  dateWord: (d, t) => (d === t ? "आज" : d === addDays(t, -1) ? "कल" : `${formatDate(d)} को`),
  readWork: (dw, h, a) => `${dw} ${h} घंटे काम और ${a} मजदूरी रिकॉर्ड करूँ?`,
  readWorkNoWage: (dw, h) => `${dw} ${h} घंटे काम रिकॉर्ड करूँ? मजदूरी की रकम दर्ज नहीं होगी।`,
  readPay: (dw, a) => `${dw} ${a} पेमेंट मिला। इसे रिकॉर्ड करूँ?`,
  ask: (f) => ({ hours: "कितने घंटे काम किया?", wage: "मजदूरी कितनी तय हुई? अगर पता नहीं तो 'पता नहीं' बोलें।", amount: "कितने रुपये मिले?",
    date: "तारीख साफ़ नहीं सुनाई दी। आज या कल बोलें, या नीचे तारीख चुनें।", any: "क्या बदलना है? घंटे या रुपये बोलें।" }[f]),
  notUnderstood: (f) => `समझ नहीं आया। ${hi.ask(f)}`,
  askChange: "क्या बदलना है? घंटे या रुपये बोलें, जैसे '8 घंटे' या '800 रुपये'।",
  askHoursOrAmount: "यह घंटे हैं या रुपये? जैसे '8 घंटे' या '800 रुपये' बोलें।",
  savedWork: "काम रिकॉर्ड हो गया।", savedPay: "पेमेंट रिकॉर्ड हो गया।",
  duplicate: "यह एंट्री पहले से रिकॉर्ड है। दोबारा नहीं जोड़ी।",
  discarded: "ठीक है, रिकॉर्ड नहीं किया। कुछ सेव नहीं हुआ।",
  repeat: "आवाज़ साफ़ नहीं आई। कृपया दोबारा बोलें। कुछ सेव नहीं हुआ।",
  noSpeech: "कुछ सुनाई नहीं दिया। माइक दबाकर दोबारा बोलें।",
  help: "मैं ये कर सकता हूँ: काम रिकॉर्ड करना, जैसे 'आज 8 घंटे काम किया, 700 रुपये मजदूरी तय हुई'। पेमेंट रिकॉर्ड करना, जैसे 'ठेकेदार ने 500 रुपये दिए'। या पूछना 'मेरे कितने पैसे बाकी हैं'। दोबारा कोशिश करें।",
  mixed: "यह मजदूरी तय हुई है या पेमेंट मिला है? पहले काम रिकॉर्ड करें, फिर पेमेंट बोलें।",
  multiDay: "एक बार में एक ही दिन का काम रिकॉर्ड हो सकता है। आज का काम बोलें।",
  yesNo: "हाँ या नहीं बोलें। बदलने के लिए 'बदलो' बोलें।",
  unclearNumbers: "रकम या घंटे साफ़ नहीं सुनाई दिए। कृपया दोबारा बोलें। कुछ सेव नहीं हुआ।",
  manual: "नीचे बॉक्स में खुद लिख दें, फिर 'सही है' दबाएँ।",
  errDenied: "माइक की इजाज़त बंद है। ब्राउज़र के एड्रेस बार में ताले के निशान पर टैप करके माइक को Allow करें। तब तक नीचे लिखकर बता सकते हैं।",
  errNoMic: "माइक नहीं मिला। माइक जोड़ें या नीचे लिखकर भेजें।",
  errUnsupported: "इस ब्राउज़र में बोलकर लिखना चालू नहीं है। Chrome या Edge इस्तेमाल करें, या नीचे लिखकर भेजें।",
  errNetworkStt: "आवाज़ पहचानने वाली सेवा से कनेक्शन नहीं हुआ। कुछ सेव नहीं हुआ। इंटरनेट देखें या लिखकर भेजें।",
  ttsFail: "आवाज़ में जवाब नहीं सुनाया जा सका। जवाब लिखा हुआ देखें।",
  saveFailed: (d) => `सेव नहीं हुआ: ${d}`,
  saveNetwork: "सर्वर से कनेक्शन नहीं हुआ, इसलिए सेव की पुष्टि नहीं हुई। 'सही है' दोबारा दबाएँ — दोहरी एंट्री नहीं बनेगी।",
  loadFailed: "सर्वर से जानकारी नहीं मिल पाई। कुछ सेव नहीं हुआ।",
  incomplete: "एंट्री में मजदूरी की रकम दर्ज नहीं है, वह हिसाब में शामिल नहीं है।",
  balance: (s) => {
    if (s.balance_status === "no_records") return "अभी आपका कोई काम या पेमेंट रिकॉर्ड नहीं है। पहले अपना काम रिकॉर्ड करें।";
    if (s.balance_status === "no_amounts") return `आपके ${s.incomplete_wage_count} काम रिकॉर्ड हैं, लेकिन मजदूरी की रकम दर्ज नहीं है। इसलिए बाकी पैसे नहीं गिन सकते।`;
    const d = s.display, head = `आपकी रिकॉर्ड की हुई मजदूरी ${d.total_agreed} है। ${d.total_paid} मिले हैं। `;
    const body = s.balance_status === "outstanding" ? `${d.outstanding} बाकी हैं।`
      : s.balance_status === "settled" ? "रिकॉर्ड के हिसाब से कुछ बाकी नहीं है।"
      : `रिकॉर्ड किए गए पेमेंट मजदूरी से ${d.overpaid} ज़्यादा हैं। कृपया अपने रिकॉर्ड दोबारा देखें।`;
    return head + body + (s.incomplete_wage_count ? ` ${s.incomplete_wage_count} काम की ${hi.incomplete}` : "");
  },
  workdays: (n) => (n === 0 ? "अभी कोई काम रिकॉर्ड नहीं है।" : `अब तक ${n} दिन का काम रिकॉर्ड है।`),
  history: (items) => (items.length === 0 ? "अभी कोई रिकॉर्ड नहीं है।"
    : `आखिरी ${items.length} एंट्री नीचे हैं। ` + items.slice(0, 3).map(hiItem).join("। ") + "।"),
  fieldError: (c) => ({ date: "तारीख जाँचें", "hours-missing": "घंटे लिखें", "hours-range": "घंटे 0 से ज़्यादा और 24 तक", "amount-missing": "रकम लिखें", "amount-range": "रकम ₹10,00,000 तक" }[c]),
  ui: {
    today: "आज", yesterday: "कल", tagline: "आपका काम। आपका पैसा। आपकी आवाज़।", greetingTitle: "नमस्ते", language: "भाषा",
    idle: "बोलने के लिए माइक दबाएँ", listening: "सुन रहा हूँ… बोलिए", processing: "समझ रहा हूँ…", saving: "सेव हो रहा है…",
    confirming: "जाँचें और पुष्टि करें", success: "हो गया", error: "दिक्कत आई", stop: "रोकें",
    heard: "आपने कहा", confirmTitle: "क्या यह सही है? सेव से पहले पुष्टि ज़रूरी है।", work: "काम", payment: "पेमेंट",
    date: "तारीख", hours: "घंटे", amountWork: "तय मजदूरी (₹)", amountPay: "मिली रकम (₹)", wageUnknown: "मजदूरी पता नहीं",
    confirm: "सही है, सेव करें", change: "बदलो", cancel: "रद्द करें", replay: "दोबारा सुनें", ttsOff: "आवाज़ उपलब्ध नहीं — जवाब लिखा है।",
    textLabel: "या यहाँ लिखें", textPlaceholder: "जैसे: आज 8 घंटे काम किया, 700 रुपये मजदूरी तय हुई", send: "भेजें", tryTitle: "ऐसे बोलकर देखें",
    cardWorkdays: "रिकॉर्ड किए दिन", cardAgreed: "कुल तय मजदूरी", cardPaid: "कुल मिले पैसे", cardOutstanding: "रिकॉर्ड की गई बाकी रकम",
    overpaid: "मिले पैसे तय मजदूरी से ज़्यादा", incompleteNote: "एंट्री में रकम नहीं है", history: "रिकॉर्ड", noHistory: "अभी कोई रिकॉर्ड नहीं।",
    answer: "जवाब", pendingNote: "सेव नहीं हुआ", loading: "लोड हो रहा है…", retry: "फिर कोशिश करें",
    micHelp: "माइक चालू करने में दिक्कत? नीचे लिखकर भेजें।", unsupported: "इस ब्राउज़र में बोलकर लिखना नहीं चलता। नीचे लिखकर भेजें।",
    footer: "यह सिर्फ आपके खुद दर्ज किए रिकॉर्ड पर आधारित है। यह कानूनी सबूत नहीं है।",
  },
};

const hg: Msgs = {
  speechLang: ["en-IN", "hi-IN"],
  greeting: "Namaste! Main MazdoorMitra hoon. Aap apna kaam aur payment bolkar record kar sakte hain.",
  dateWord: (d, t) => (d === t ? "Aaj" : d === addDays(t, -1) ? "Kal" : `${formatDate(d)} ko`),
  readWork: (dw, h, a) => `${dw} ${h} ghante kaam aur ${a} mazdoori record karun?`,
  readWorkNoWage: (dw, h) => `${dw} ${h} ghante kaam record karun? Mazdoori ka amount darj nahi hoga.`,
  readPay: (dw, a) => `${dw} ${a} payment mila. Ise record karun?`,
  ask: (f) => ({ hours: "Kitne ghante kaam kiya?", wage: "Mazdoori kitni tay hui? Agar pata nahi to 'pata nahi' bolein.", amount: "Kitne rupaye mile?",
    date: "Tareekh saaf nahi sunai di. Aaj ya kal bolein, ya neeche tareekh chunein.", any: "Kya badalna hai? Ghante ya rupaye bolein." }[f]),
  notUnderstood: (f) => `Samajh nahi aaya. ${hg.ask(f)}`,
  askChange: "Kya badalna hai? Ghante ya rupaye bolein, jaise '8 ghante' ya '800 rupaye'.",
  askHoursOrAmount: "Ye ghante hain ya rupaye? Jaise '8 ghante' ya '800 rupaye' bolein.",
  savedWork: "Kaam record ho gaya.", savedPay: "Payment record ho gayi.",
  duplicate: "Ye entry pehle se record hai. Dobara nahi jodi.",
  discarded: "Theek hai, record nahi kiya. Kuch save nahi hua.",
  repeat: "Aawaz saaf nahi aayi. Kripya dobara bolein. Kuch save nahi hua.",
  noSpeech: "Kuch sunai nahi diya. Mic dabakar dobara bolein.",
  help: "Main ye kar sakta hoon: kaam record karna, jaise 'aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui'. Payment record karna, jaise 'thekedar ne 500 rupaye diye'. Ya poochna 'mere kitne paise baaki hain'. Dobara koshish karein.",
  mixed: "Ye mazdoori tay hui hai ya payment mila hai? Pehle kaam record karein, phir payment bolein.",
  multiDay: "Ek baar mein ek hi din ka kaam record ho sakta hai. Aaj ka kaam bolein.",
  yesNo: "Haan ya nahi bolein. Badalne ke liye 'badlo' bolein.",
  unclearNumbers: "Amount ya ghante saaf nahi sunai diye. Kripya dobara bolein. Kuch save nahi hua.",
  manual: "Neeche box mein khud likh dijiye, phir 'Sahi hai' dabayein.",
  errDenied: "Mic ki permission band hai. Browser ke address bar mein taale ke nishan par tap karke Microphone ko Allow karein. Tab tak neeche likhkar bata sakte hain.",
  errNoMic: "Microphone nahi mila. Mic jodein ya neeche likhkar bhejein.",
  errUnsupported: "Is browser mein bolkar likhna chalu nahi hai. Chrome ya Edge use karein, ya neeche likhkar bhejein.",
  errNetworkStt: "Aawaz pehchanne wali service se connection nahi hua. Kuch save nahi hua. Internet check karein ya likhkar bhejein.",
  ttsFail: "Aawaz mein jawab nahi sunaya ja saka. Jawab likha hua dekhein.",
  saveFailed: (d) => `Save nahi hua: ${d}`,
  saveNetwork: "Server se connection nahi hua, isliye save ki pushti nahi hui. 'Sahi hai' dobara dabayein — duplicate entry nahi banegi.",
  loadFailed: "Server se jaankari nahi mil paayi. Kuch save nahi hua.",
  incomplete: "entry mein mazdoori ka amount darj nahi hai, wo hisaab mein shaamil nahi hai.",
  balance: (s) => s.spoken_hi, // exact sentence from the backend summary API
  workdays: (n) => (n === 0 ? "Abhi koi kaam record nahi hai." : `Ab tak ${n} din ka kaam record hai.`),
  history: (items) => (items.length === 0 ? "Abhi koi record nahi hai."
    : `Aakhri ${items.length} entries neeche hain. ` + items.slice(0, 3).map(hgItem).join(". ") + "."),
  fieldError: (c) => ({ date: "Tareekh check karein", "hours-missing": "Ghante likhein", "hours-range": "Ghante 0 se zyada aur 24 tak", "amount-missing": "Amount likhein", "amount-range": "Amount ₹10,00,000 tak" }[c]),
  ui: {
    today: "Aaj", yesterday: "Kal", tagline: "Your Work. Your Money. Your Voice.", greetingTitle: "Namaste", language: "Bhasha",
    idle: "Bolne ke liye mic dabayein", listening: "Sun raha hoon… boliye", processing: "Samajh raha hoon…", saving: "Save ho raha hai…",
    confirming: "Check karke confirm karein", success: "Ho gaya", error: "Dikkat aayi", stop: "Roken",
    heard: "Aapne kaha", confirmTitle: "Kya ye sahi hai? Save se pehle confirm zaroori hai.", work: "Kaam", payment: "Payment",
    date: "Tareekh", hours: "Ghante", amountWork: "Tay mazdoori (₹)", amountPay: "Mili raqam (₹)", wageUnknown: "Mazdoori pata nahi",
    confirm: "Sahi hai, save karein", change: "Badlo", cancel: "Cancel", replay: "Dobara sunein", ttsOff: "Aawaz available nahi — jawab likha hai.",
    textLabel: "Ya yahan likhein", textPlaceholder: "Jaise: aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui", send: "Bhejein", tryTitle: "Aise bolkar dekhein",
    cardWorkdays: "Recorded workdays", cardAgreed: "Total tay mazdoori", cardPaid: "Total mile paise", cardOutstanding: "Recorded outstanding balance",
    overpaid: "Mile paise tay mazdoori se zyada", incompleteNote: "entry mein amount nahi", history: "Records", noHistory: "Abhi koi record nahi.",
    answer: "Jawab", pendingNote: "Abhi save nahi hua", loading: "Load ho raha hai…", retry: "Phir koshish karein",
    micHelp: "Mic mein dikkat? Neeche likhkar bhejein.", unsupported: "Is browser mein bolkar likhna nahi chalta. Neeche likhkar bhejein.",
    footer: "Ye sirf aapke khud darj kiye records par based hai. Ye legal proof nahi hai.",
  },
};

export const T: Record<LangId, Msgs> = { hi, hinglish: hg };

/** Text sent to speechSynthesis: "₹1,200" -> "1200 rupaye" (a TTS voice may not read the ₹ sign). */
export function forSpeech(text: string, lang: LangId): string {
  return text.replace(/₹([\d,]+(?:\.\d+)?)/g, (_m, n: string) => n.replace(/,/g, "") + (lang === "hi" ? " रुपये" : " rupaye"));
}
