/** Shared normalisation + word lists for Hindi (Devanagari), Hinglish (Roman) and English. */
export function norm(s: string): string {
  return s.normalize("NFC").toLowerCase().replace(/[\u093C\u200C\u200D]/g, "").replace(/\u0901/g, "\u0902");
}
export const words = (s: string): Set<string> => new Set(s.split(/\s+/).filter(Boolean).map(norm));

export function tokenize(text: string): string[] {
  const t = text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/₹/g, " rs ")
    .replace(/\b\d{1,3}(?:,\d{2,3})+\b/g, (m) => m.replace(/,/g, ""));
  return (t.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? []).map(norm);
}

export const HOURS = words("ghante ghanta ghantey ghnte hour hours hrs hr घंटे घंटा घण्टे घण्टा घंटों घंटो");
export const CURRENCY = words("rupaye rupaiye rupay rupya rupaya rupee rupees rupe ruppe rs inr रुपये रुपए रुपया रुपैया रूपये रूपए रुपय रुपयों");
export const PAISE = words("paise paisa paisey पैसे पैसा");
export const DAYS = words("din dino दिन दिनों");
export const WORK = words("kaam kaaam काम");
export const DONE = words("kiya kiye kia किया किये किए");
export const WAGE = words("mazdoori majdoori mazduri majduri dihadi dihaadi wage wages salary मजदूरी मजदुरी दिहाड़ी");
export const AGREED = words("tay tai tey तय milenge milegi milega मिलेंगे मिलेगा मिलेगी");
export const PAY_VERB = words("diye diya dia diyi di dee दिए दिया दिये दी mile mila mili milen मिले मिला मिली paid received");
export const MONEY = new Set([...PAISE, ...CURRENCY, ...words("payment amount rakam रकम पेमेंट")]);
export const BALANCE = words("baaki baki baqi bacha bache bakaya balance outstanding बाकी बचा बचे");
export const QUESTION = words("kitne kitna kitni kya कितने कितना कितनी क्या");
export const HISTORY = words("history hisaab hisab dikhao dikhaiye itihas list हिसाब दिखाओ दिखाइए इतिहास");
export const FUTURE = words("milenge milegi milega karunga karenge मिलेंगे मिलेगा मिलेगी करूंगा करेंगे");
export const MONTHS = words("january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec tarikh tareekh date तारीख जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर");
export const TODAY = words("aaj आज");
export const YESTERDAY = words("kal कल");
export const DAY_BEFORE = words("parso परसों");
export const NO = words("nahi nahin nhi nahee nai नहीं नही नहि no");
export const UNKNOWN_WAGE_HINT = words("pata पता tay tai तय mazdoori मजदूरी wage paise पैसे abhi अभी baad बाद");
export const AMOUNT_TARGET = words("amount rupaye rupees rupaiye paise mazdoori wage rakam रकम रुपये मजदूरी पैसे payment");
export const HOURS_TARGET = HOURS;
