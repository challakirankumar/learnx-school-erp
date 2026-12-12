// LearnX AI Command Centre — "understands anything" layer (Task 88, on top of Edition 10).
//
// Deterministic helpers used by the conversation route (cc6), the gateway layer (cc9) and the
// visitor / MCP route (cc7) AROUND the existing interpretation chain. Nothing here replaces the
// rules or the model gateway — it widens what reaches them, repairs what the keyword rules drop,
// and makes sure a person is never left with a dead-end "I didn't catch that":
//
//   sloppyFix(text)               — typo-tolerant second attempt for the rules: lowercase words that
//                                   are one typing slip away from exactly ONE command word are
//                                   corrected ("shw pnding fees of clas 8" → "shw pending fees of
//                                   class 8"). Ordinary words are never rewritten ("last week"
//                                   stays "last week"): the caller always tries the sentence as
//                                   typed first and uses this only when the rules did not catch it.
//   tidy(text)                    — politeness, fillers and money symbols removed ("could you
//                                   please show ₹2,500…" → "show 2,500…"). Leading words only:
//                                   a dictated message or reason keeps every word.
//   smallTalk(text, {role})       — greetings, thanks, "who are you": answered like a person.
//   cancelIntent / goAheadIntent  — "cancel", "never mind", "forget it" / "yes", "go ahead".
//   looksLikeQuestion(text)       — "how much…", "kitna…" — a question is never a write.
//   isPureFollowUp(text)          — true only for a bare "print this" / "download it as excel":
//                                   a phrase that also names school work ("the list of kids who
//                                   haven't paid in 8B") is a command, never a follow-up.
//   splitCommandFollowUp(text)    — one message, a command + a follow-up: "day book for October,
//                                   then print it" → { head, tail }.
//   splitCommands(text)           — one message, several commands: "who is absent today and what
//                                   about pending fees for class 8" → { segments, rest }.
//   refineFollowUp(text, lastCall)— "and for class 9?", "what about yesterday?" → the SAME command
//                                   with one detail changed, with no model call at all.
//   droppedFacts / repairArgs     — what the keyword rules ignored in the sentence (a period, a
//                                   class, a channel) put back where the command's schema allows.
//   findPeriod / resolveDayWords /
//   settleDates                   — "yesterday", "last monday", "last week", "October" → real
//                                   dates, computed once, deterministically, never by the model.
//   didYouMean(text, tools, defOf)— when nothing matched: the 3 closest commands from the
//                                   person's own Capability Profile, as tappable suggestions.
//
// All pure functions — no DB writes, no clocks (the caller passes `today`); safe for any user or
// visitor. The period and class parsers are injected, so this file stays free of the database.

/* ── the vocabulary the deterministic rules actually match (typos map onto these) ── */
const VOCAB = new Set(("day fees fee pay paid unpaid pending dues due defaulter defaulters outstanding collected collection collect expense expenses voucher vouchers receipt receipts reminder reminders remind payment payments concession concession admission admissions enquiry enquiries inquiry inquiries seats seat vacant vacancies vacancy absent absentee absentees register convert application applications attendance absent absentees present marked unmarked mark exam exams test tests marks scores score results result hall tickets ticket seating timetable re-exam retest performance publish publish leave leaves balance approve reject substitution substitute cover staff teacher teachers student students principal parents parent whatsapp message notify inform share print download export save send generate create show list find search open verify genuine circular circulars notice letter certificate certificates bonafide character study briefing morning today yesterday tomorrow week weeks month months term class classes grade section school campus route routes buses bus delay driver vehicle permit fitness insurance library book books issue lend overdue return documents document vault reports report excel spreadsheet money spent spend account accounts cash cheque online narration party head mode amount total share link salary salaries salary attendance brief fee payments paymentlink").split(/\s+/));
// Ordinary words that happen to sit one typing slip from a command word ("last"→"list", "over"→
// "cover", "part"→"party", "better"→"letter"). Generated from the English prose of this repository
// and the public-domain word lists bundled with textblob: bun scripts/t88/build_keep.mjs --write
let KEEP = new Set(("say all how us had few absences absentia absently absinthe abuses approver appwove arty ashare assent assented assurance attendants bagration ball barked barks bases bead beating beats bending better bool boom booms boors boos boots breeding bridging brie brimming bringing brooks bushes busies busses busts calories camps carpus circulate clams claps clash clashes clasp classy clauses claws clays cleave clover collective collector comer conception concert conclusion concussion confession congestion connected connection convection convent conversion cooks core cores corrected correction cove coves covet cower crass crate crease cremate cues dash dave decay defaulted demander deport detest dhow dies diver doute dover drier drive driven drives drover duds duplication duplications dyes eating eats eave eaves ebooks eject ending endurance enquire excesses exhort expanse expanses expel expended expert extort fault feathers feats federate feds fending fess fest fine fins fond fund fuses galaxies gall garde garments geeks generals generaux germ glade glass glasses grace grad grader grads grady grande grape grate grave graze greate grief grieving halo hare hear heating heats heave heaves hermit honey hook hooks hover implication implications infirm inline inquire inquires inquiring issuer jests kink kooks laid larks lass lasses latter lease leases leathers leiter lens litter loaves looks lost lotter lover lust macked maladies mares marker market marm marred mars marts maryed masked masks massage meats mending moaning mods monei monkey monument monuments more mosey moth moths mount mourning mouth mouths mover muses narrating narrative nests node nook nooks novice oink ommission over paie paint pair parentis parity parked parks parry part parte partly parts pasty patent patents patients patty pend penning pent pests picket pickets pigments pink pint point precepts presente preset pretest prevent principes principle princpal receives recounts reexam registry relay remanded remarked remission remissions rending replication resect resent resisted resistor resort resorts rest rests retort retorts rickets river rote rouge rouse rout routers rover safe sage salaried savary scares scent scope scopes scorers scorn sealing seals seams sear searing sears seas sects seek seeks sens sent sets setter setting shade shake shale shame shape sharer shark sharp shave shod shoe shores skating slats snare snore snow sore sores spare spats sped speed spore spores sprint staf starch stare stating stats stiff store stores stud studs stuff sturdy substituting suction sues swat sweating sweats swore tending tents testis testy text texts thicket thickets ticked ticker tissue toady tomowwow tonal trade uncorked unearned unharmed unmanned unmapped unmarred unmasked unpacked unsaid upmarket uses vacanices vagaries variation vending verily verity vesicle vests vult warty wave weave weaves weceipt weeds weturn wicket wickets witness yall yesteday yeterday").split(/\s+/));
const STOP = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "for", "on", "is", "it", "this", "that", "please", "me", "my", "our", "who", "what", "which", "how", "much", "many", "can", "do", "did", "with", "about", "are", "was", "were", "you", "your", "want", "need", "give", "show", "get", "all", "from", "by", "at", "be", "there", "their", "his", "her", "its", "will", "would", "should", "kindly", "just", "also", "then"]);

/** Damerau–Levenshtein distance, capped at `max` (early exit). */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1), prev = new Array(b.length + 1), cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i; let rowMin = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 2] === b[j - 1] && a[i - 1] === b[j - 2]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) { prev2[j] = prev[j]; prev[j] = cur[j]; }
  }
  return prev[b.length];
}

let NAME_WORDS = null; // cached lowercase name words from the DB — never "correct" a name
export function _setNameWords(words) { NAME_WORDS = new Set(words.map((w) => w.toLowerCase())); }
/** tooling only (scripts/t88/build_keep.mjs): regenerate the protection list with it switched off */
export function _setKeep(words) { KEEP = words ? new Set(words) : new Set(); }

// keys that sit next to each other on a QWERTY keyboard — a "typing slip" for the short command words
const KEYS = { q: "wa", w: "qeas", e: "wrsd", r: "etdf", t: "ryfg", y: "tugh", u: "yihj", i: "uojk", o: "ipkl", p: "ol", a: "qwsz", s: "qweadxz", d: "wersfxc", f: "ertdgcv", g: "rtyfhvb", h: "tyugjbn", j: "yuihknm", k: "uiojlm", l: "iopk", z: "asx", x: "zsdc", c: "xdfv", v: "cfgb", b: "vghn", n: "bhjm", m: "njk" };
const beside = (a, b) => (KEYS[a] ?? "").includes(b);
const firstDiff = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
/** Is turning `w` into `v` (one edit) a classic typing slip — two letters swapped, a neighbouring
 *  key, or a doubled letter typed once / twice? Anything else is a different WORD, not a typo. */
function typingSlip(w, v) {
  const i = firstDiff(w, v);
  if (w.length === v.length) {
    if (i + 1 < w.length && w[i] === v[i + 1] && w[i + 1] === v[i] && w.slice(i + 2) === v.slice(i + 2)) return true;  // "fees" typed "fese"
    return beside(w[i], v[i]);
  }
  if (w.length === v.length + 1) return w[i] === w[i + 1];        // "pending" typed "pending" with a double letter
  // v is one letter longer and dropping that letter gives exactly w: "clas"→"class",
  // "bok"→"book", "dy"→"day" — a dropped keystroke, never a substitution
  return v.length === w.length + 1 && (v.slice(0, i) + v.slice(i + 1)) === w;
}
const INFLECTIONS = ["ies", "ing", "es", "ed", "s", "d"];
/** "grades", "approved", "creating" are left exactly as typed: they are plain inflections of a
 *  vocabulary word, and every rule accepts both forms. */
const inflected = (w) => INFLECTIONS.some((tail) => w.endsWith(tail) && VOCAB.has(tail === "ies" ? w.slice(0, -3) + "y" : w.slice(0, -tail.length)));

/** Typo-tolerant second attempt for the rules. Only all-lowercase ASCII words of ≥ 2 chars that are
 *  not vocabulary, not an inflection of one, not a protected ordinary word, not a known name.
 *  Long command words (≥ 5 letters) take one edit (two when the word has ≥ 8 letters) when exactly
 *  one candidate fits; short ones (fee, cash, exam, mark, dues…) only a classic typing slip. */
export function sloppyFix(raw) {
  const text = String(raw ?? "");
  if (!/[a-z]/.test(text)) return text;                       // digits/other scripts: nothing to fix
  const nameWords = NAME_WORDS;
  return text.replace(/\b[a-z]{2,}\b/g, (w) => {
    if (VOCAB.has(w) || KEEP.has(w) || nameWords?.has(w) || inflected(w)) return w;
    const max = w.length;
    let best = null, ties = 0, slip = null;
    for (const v of VOCAB) {
      // two edits only between equally long words of 8+ letters ("attendence"); otherwise one
      const edits = v.length >= 8 && v.length === max ? 2 : 1;
      if (v.length < 5 && Math.abs(v.length - w.length) > 1) continue;
      if (Math.abs(v.length - w.length) > edits) continue;
      if (editDistance(w, v, edits) > edits) continue;
      if (v.length >= 5) { if (!best) { best = v; ties = 1; } else ties++; }
      else if (typingSlip(w, v)) { if (slip && slip !== v) slip = "?"; else slip = v; }
    }
    if (best && ties === 1) return best;                       // ambiguous corrections are skipped
    return slip && slip !== "?" ? slip : w;
  });
}

/* ── tidy: what a person types or dictates, minus politeness, fillers and money symbols ────── */
// Leading words only. Nothing inside the sentence is ever touched, so a dictated message,
// narration or reason keeps every word ("…saying thanks" stays "…saying thanks").
const LEAD = /^(?:(?:please|pls|plz|kindly|can you|could you|would you|will you|can u|could u|hey|hi|hello|ok(?:ay)? so|so|umm+|uhh+|hmm+|err+|ah+|i want(?: you)? to|i need(?: you)? to|i need|i would like(?: you)? to|i'd like(?: you)? to|i wanna|help me(?: to)?|get me|give me|let me(?: have| see)?|can i get|may i get|can i have|may i have|i wish to)\s+)+/i;
const MONEY = [[/((?:^|\s))(?:rs|rupees|rupee|inr)\.?\s*(\d[\d,]*)/gi, "$1$2"], [/₹\s*/g, ""], [/\b(\d[\d,]*)\s*(?:rs|rupees|rupee|inr)\b/gi, "$1"]];
export function tidy(raw) {
  let t = String(raw ?? "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3 && LEAD.test(t); i++) t = t.replace(LEAD, "");
  for (const [re, to] of MONEY) t = t.replace(re, to);
  return t.trim();
}

/* ── small talk: anchored short messages only, so commands are never hijacked ── */
const HELLO = /^(?:hi|hii+|hey+|hello+|helo+|yo|namaste|namaskar|hola|salaam|salam|good (?:evening|afternoon)|bonjour)[!.,\s]*$/i;
const THANKS = /^(?:thanks?|thank you|thankyou|thx|ty|shukriya|dhanyavaad|dhanyawad|gracias|merci|great|nice|awesome|good job|well done|perfect|ok|okay|okayy|k|cool|done)[!.,\s]*$/i;
const BYE = /^(?:bye|goodbye|see you|see ya|good night|all the best|take care)[!.,\s]*$/i;
const WHO = /^(?:who|what) are you[?!.\\s]*$|are you (?:a |an )?(?:bot|robot|human|ai|real|machine)[?!.\\s]*$|who made you[?!.\\s]*$|what is this(?: app| thing| assistant| command centre)?[?!.\\s]*$/i;
const ARE_YOU = /^(?:are|is) (?:you|it) (?:there|working|alive|online|available)[?!.\\s]*$/i;
const STAFF_EXAMPLES = ["Day book for this month", "Who is absent today?", "Pending fees for Class 8", "My day"];
const PARENT_EXAMPLES = ["My child's report card", "Admission process", "Fees for Class 3"];
const VISITOR_EXAMPLES = ["Admission process", "Seats in Class 3", "Campus visit timings", "Verify a report card"];
export function smallTalk(text, { role = "staff" } = {}) {
  const t = String(text ?? "").trim();
  if (!t || t.length > 40 || (t.match(/\s/g) ?? []).length > 4) return null;   // short, chat-like messages only
  const examples = /parent|guardian/i.test(role) ? PARENT_EXAMPLES : /visitor|public/i.test(role) ? VISITOR_EXAMPLES : STAFF_EXAMPLES;
  const suggestions = examples.map((x) => ({ text: x, label: x }));
  if (HELLO.test(t)) return { kind: "hello", text: "Hello! I'm the LearnX Command Centre — I get school work done from plain words: ask, check, print, remind, record. Try one of these:", suggestions };
  if (THANKS.test(t)) return { kind: "thanks", text: "Happy to help. Anything else for your school today?", suggestions: suggestions.slice(0, 2) };
  if (BYE.test(t)) return { kind: "bye", text: "Goodbye! Every change you approved is on the proof ledger, and your documents stay in the vault.", suggestions: [] };
  if (WHO.test(t)) return { kind: "who", text: "I'm the LearnX AI Command Centre — the safe way to run this school from one chat box. I understand plain English (and Hindi, Kannada or Arabic), plan every write, show a preview, and keep proof of every step. I never execute anything without your approval.", suggestions };
  if (ARE_YOU.test(t)) return { kind: "here", text: "Yes — I'm here and listening. What would you like done?", suggestions: suggestions.slice(0, 2) };
  return null;
}

/* ── cancel / go ahead: whole short messages only ─────────────────────────────────────────── */
const CANCEL = /^(?:(?:please|pls)\s+)?(?:(?:no wait|wait|oops|oh no|actually|hmm)[,!\s]+)?(?:cancel(?:\s+(?:it|that|this))?|stop(?:\s+(?:it|that))?|never ?mind|forget (?:it|that|this)|leave it|skip(?: it| that)?|abort|don'?t|do not|don'?t do (?:it|that)|dont do it|no thanks|not now|nothing|ruko|रुको|na hi|nahi chahiye|ಬೇಡ|الغاء)[!.,\s]*$/i;
const GO_AHEAD = /^(?:yes|yep|yeah|yup|sure|go ahead|go for it|do it|confirm|approved?|looks good|send it|submit|proceed|yes please|yes do it|yes go ahead|ok(?:ay)? do it|ok(?:ay)? go ahead|please do it|haan|हाँ|हां|ho gaya|ಸರಿ|نعم|تمام)[!.,\s]*$/i;
/* A person pads a yes or a cancel with reassurance: "go ahead, it is fine", "cancel it please",
 * "yes, I have checked it". Those words are pure politeness — a CLOSED set with no school-work
 * vocabulary — so they may be stripped before the whole-message test. "go ahead and print the
 * report cards for KG 1" is never a go-ahead: "and print the report cards for KG 1" survives
 * the strip and fails the anchored test, so it is interpreted like any other command. */
const PAD_TAIL = /\b(?:yes|yeah|yep|please|pls|plz|kindly|thanks|thank you|thankyou|thx|ok|okay|k|now|ya|no problem|it(?:'?s| is| was)? (?:fine|ok|okay|good|great|correct|right|fine by me|approved)|(?:that|this|it) (?:looks?|seems?|appears?) (?:good|fine|ok|okay|great|right|correct|fine to me)|that(?:'?s| is| was)? (?:fine|ok|okay|good|great|correct|right|approved)|this(?:'?s| is)? (?:fine|ok|okay|good|correct|right)|looks? good|i(?:'| ha)?ve? (?:checked|seen|verified|read) (?:it|this|that|them)|i (?:checked|saw|verified|read) (?:it|this|that|them)|i agree|fine|good|great|correct|right|alright|all right|sounds good|that works|go ahead|go for it|go on|do it|confirm(?:ed)?|approved|submit(?:ted)?|send it|proceed)\b/gi;
const GO_HEAD_WORD = /\b(?:yes|yep|yeah|yup|sure|go ahead|go for it|do it|confirm|approv(?:e|ed|al)|looks good|send it|submit|proceed|haan|हाँ|हां)\b/i;
const CANCEL_HEAD_WORD = /\b(?:cancel|stop|abort|never ?mind|nevermind|forget|leave it|skip|don'?t|do not|ruko|रुको|nahi chahiye|नहीं चाहिए|ಬೇಡ|الغاء)\b/i;
const normMsg = (t) => String(t ?? "").toLowerCase().replace(/[!?;:()]+/g, " ").replace(/[’"]/g, "'").replace(/\s+/g, " ").trim();
const stripPad = (t) => { let s = normMsg(t), prev; do { prev = s; s = s.replace(PAD_TAIL, " ").replace(/,/g, " ").replace(/\s+/g, " ").trim(); } while (s !== prev); return s; };
export const cancelIntent = (text) => { const t = normMsg(text); if (CANCEL.test(t)) return true; if (!CANCEL_HEAD_WORD.test(t)) return false; const s = stripPad(t); return s === "" || CANCEL.test(s); };
export const goAheadIntent = (text) => { const t = normMsg(text); if (GO_AHEAD.test(t)) return true; if (!GO_HEAD_WORD.test(t)) return false; const s = stripPad(t); return s === "" || GO_AHEAD.test(s); };
/** "how much…", "which…", "kitna…" — a question asks for an answer; it is never a write. */
const QUESTION = /^\s*(?:how (?:much|many|long|far|about|do|did|is|are|was|were|many)|what|which|who|whom|whose|when|where|why|is |are |was |were |did |does |do |has |have |can i |could i |may i |kitna|kitni|kitne|कितन|कौन|कोण|क्या|कब|कहा|ಎಷ್ಟು|ಯಾವುದು|ಯಾರು|ಎಲ್ಲಿ|ಏನು|كم|ماذا|متى|أين|هل |كيف)/i;
export const looksLikeQuestion = (text) => QUESTION.test(tidy(text));

/* ── follow-ups must be PURE phrases: "print this", "download it as excel" ────────────────── */
// Everything a bare follow-up may say. Whatever is left over is school work ("the list of kids
// who haven't paid in 8B", "the report cards for KG 1", "the day book for October") — a command.
const FU_WORDS = /\b(?:please|pls|kindly|can you|could you|would you|will you|can|could|would|will|you|print|printout|print preview|reprint|download|export|save|convert|share|email|e-?mail|whatsapp|forward|mail|send|give|get|let|open|show|see|view|display|preview|it|its|this|that|these|them|the|a|an|as|in|to|into|of|again|now|also|one|two|both|all|file|copy|copies|sheet|pdf|excel|xlsx|xls|csv|spreadsheet|document|doc|receipt|voucher|report|answer|result|table|circular|certificate|statement|link|too|with|for|parent|parents|guardian|guardians|mother|father|mom|dad|teacher|teachers|office|principal|accounts|me|us|him|her|everyone|back|up|here|there)\b/gi;
export function isPureFollowUp(text) {
  const left = String(text ?? "").replace(/[.,!?;:'"-]+/g, " ").replace(/\d+/g, " ").replace(FU_WORDS, " ").replace(/\s+/g, " ").trim();
  return left === "";
}

/* "9B instead", "same for class 9", "and yesterday?", "only last week": a message that only changes
 * a detail of the request just made — it names no school work of its own. Only such a message is
 * shown the previous call, so a fresh request can never inherit an old class or an old day. */
const DF_HEAD = /^(?:(?:and|also|then|next|now|please|pls|ok(?:ay)?|but|what about|how about|what of|same for|instead|rather|only|just|change (?:it |that )?to|make (?:it|that)|switch to|now for)\s+)+/i;
const DF_TAIL = /(?:\s+(?:instead|rather|please|pls|then|now|only|that day))+\s*$/i;
const DF_WORK = /\b(?:fees?|dues?|pending|defaulter\w*|absent\w*|attendance|present|report\w*|remind\w*|print\w*|download\w*|export|send|message|msg|exam\w*|leave|timetable|seat\w*|admission\w*|enquir\w*|receipt\w*|voucher\w*|expense\w*|document\w*|library|book\w*|result\w*|salary|payslip\w*|circular\w*|certificate\w*|bonafide|bus\w*|route\w*|transport|collect\w*|paid?|pay|mark\w*|score\w*|register\w*|create|generate|share|verify|briefing|day book|cash book|my day|enrol\w*|hall ticket\w*|substitut\w*|concession\w*|link\w*|staff|teacher\w*|student\w*|parent\w*|notif\w*|inform|notice)\b/i;
export function isDetailFollowUp(text) {
  const t = tidy(text).replace(/[.!]+$/, "").replace(/\?+$/, "").trim().replace(DF_HEAD, "").replace(DF_TAIL, "").trim();
  return !!t && wordCount(t) <= 4 && !DF_WORK.test(t);
}

/* ── one message, a command + a follow-up: "<command>, then print/download/share it" ───────── */
const TAIL_VERB = /(?:re-?print|print(?:\s+out|\s+preview)?|download|export|save|share|email|e-?mail|whatsapp|forward|mail|convert)/i;
const SPLIT = new RegExp(`^(.{8,}?)[,;]?\\s+(?:and\\s+then|then|after\\s+that|and\\s+also|also|and)\\s+((?:please\\s+|pls\\s+|kindly\\s+)?${TAIL_VERB.source}\\b.{0,60})$`, "i");
const REF = /\b(this|it|that|these|them)\b/i;
const BARE = /^\s*(?:please\s+|pls\s+|kindly\s+)?(?:re-?print|print(?:\s+out)?|download|export|save|share|convert)(?:\s+(?:it|this|that|as|to|in|into|a|an|pdf|excel|xlsx|csv|file|copy|sheet))?[!.\s]*$/i;
/** Split "…, then print it" → { head, tail } when the tail is genuinely a follow-up (a pronoun or
 *  a bare print/download/share + format). Returns null when the tail looks like a real command
 *  (e.g. "then print report cards for KG 1") or there is no tail at all. */
export function splitCommandFollowUp(text) {
  const t = String(text ?? "").trim().replace(/[.!]+$/, "");
  const m = t.match(SPLIT);
  if (!m) return null;
  const head = m[1].trim(), tail = m[2].trim();
  if (!head || !tail) return null;
  const tailIsFollowUp = REF.test(tail) || BARE.test(tail);
  if (!tailIsFollowUp) return null;                    // a real command in the tail — leave the whole message to the chain
  return { head, tail };
}

/* ── one message, several commands: "who is absent today and what are the pending fees of 8B" ─ */
// A boundary starts a new command only when what follows looks like one. After a WEAK separator
// ("and", "also", "plus", a comma) the next part must start with a verb or a question word — and
// never with a capitalised name — so "remind class 8 and 9 parents", "print report cards and hall
// tickets" and "collect 500 from Riya and Mark" are never cut. After a STRONG one ("then", "after
// that", ";", a new line) a command noun is enough: "day book for October then pending fees for
// class 8".
const VERB_START = /^(?:re-?print|print|show|list|get|find|who|what|which|where|when|how|is there|are there|are any|is any|download|export|save|share|send|remind|create|collect|record|mark|run|generate|make|prepare|issue|register|apply|approve|reject|schedule|arrange|assign|transfer|convert|cancel|update|verify|check|give|tell|open|start|book|set up|notify|inform|publish|enter|rate|request|swap|add|remove|draft|compute|calculate|work out|split|distribute|take|put|post|search|build|tell me|let me see|let me have|i want|i need)\b/i;
const NOUN_START = /^(?:day book|cash book|pending fees|my day|daily brief(?:ing)?|fee collection|attendance|absentees?|timetable|leave balance|seats?|admissions?|enquir(?:y|ies)|report cards?|hall tickets?|seating(?: plan)?|substitutes?|library|overdue|compliance|payment links?|concession|salary|payslips?|bonafide|certificates?|circulars?|vehicles?|routes?|buses|receipts?|vouchers?|defaulters?|dues|expenses?|staff attendance|new admissions)\b/i;
const CMD_SEP = /\s*(;+|\n+|\b(?:and\s+then|then|after\s+that|and\s+also)\b|\b(?:and|also|plus)\b|,)\s*/gi;
const STRONG_SEP = /^[;\n]|then|after\s+that|and\s+also/i;
// a sentence that carries free text (a message, a reason, a circular wording) is never cut
const FREE_TEXT = /[:“"‘']|\bsay(?:ing|s)?\b|\bmessage\b|\bmsg\b|\bnote\b|\bnarration\b|\btitled?\b|\bwording\b|\bthat (?:the|there|tomorrow|today|school|exam|classes|we|I)\b/i;
const wordCount = (s) => (String(s).trim().match(/\S+/g) ?? []).length;
// the wording of a message (after "saying", in quotes, after a colon, "that …") is never cut; the
// bare nouns "message" / "msg" / "note" only require that the next request starts with a question
const WORDING_FREE = new RegExp(FREE_TEXT.source.replace(/\b(?:message|msg|note)\b\|/g, ""), "i");
const QUESTION_START = /^(?:who|which|what|where|when|how many|how much|is there|are there|are any|is any)\b/i;
/** → { segments: […2–4], rest: [the ones beyond 4] } or null when the message is one command. */
export function splitCommands(text) {
  const t = String(text ?? "").trim();
  if (t.length < 14 || WORDING_FREE.test(t)) return null;
  const guarded = FREE_TEXT.test(t);
  const bounds = []; // { end, nextStart, strong }
  CMD_SEP.lastIndex = 0;
  let m;
  while ((m = CMD_SEP.exec(t))) {
    if (m.index === 0 || m.index + m[0].length >= t.length) { if (!m[0].length) CMD_SEP.lastIndex++; continue; } // leading / trailing separator
    bounds.push({ end: m.index, nextStart: m.index + m[0].length, strong: STRONG_SEP.test(m[1]) });
  }
  if (!bounds.length) return null;
  const cuts = []; let start = 0;
  for (const b of bounds) {
    const next = t.slice(b.nextStart).trim();
    if (wordCount(next) === 1) continue;                       // a lone word at the end is a name or a number ("…from Riya and Mark")
    if (!b.strong && /^[A-Z]/.test(next)) continue;            // after a weak separator a capitalised word is a person ("…and Meera")
    const looksCommand = guarded ? QUESTION_START.test(next) : VERB_START.test(next) || (b.strong && NOUN_START.test(next));
    if (looksCommand) { cuts.push(t.slice(start, b.end)); start = b.nextStart; }
  }
  cuts.push(t.slice(start));
  const segments = cuts.map((s) => s.trim().replace(/[.!?,;]+$/, "").trim()).filter(Boolean);
  if (segments.length < 2 || segments.some((s) => s.length < 4)) return null;
  return { segments: segments.slice(0, 4), rest: segments.slice(4) };
}

/* ── dates: the person's words → real dates, once, deterministically ─────────────────────── */
const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_LABEL = (iso) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(iso + "T00:00:00Z").getUTCDay()]} ${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;
const monthStart = (y, m) => (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`);
const WEEKDAY_WORD = "(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)";
/** One date expression or period word → { from, to, said }. Uses the caller's period parser for
 *  everything it knows (yesterday, last week, months, spans…) and adds the words a command's
 *  single date needs: tomorrow, "in 3 days", "last monday", "next friday", "next week". */
export function resolveDayWords(value, today, parsePeriod = null) {
  const v = String(value ?? "").trim().toLowerCase().replace(/[.?!]+$/, "").trim();
  if (!v || !FULL_DATE.test(String(today))) return null;
  const one = (d) => ({ from: d, to: d, said: v });
  if (/^(?:today|aaj|आज|ಇಂದು|اليوم)$/.test(v)) return one(today);
  if (/^(?:yesterday|kal|कल|ನಿನ್ನೆ|أمس|امس)$/.test(v)) return one(addDays(today, -1));   // "kal": past tense, as everywhere in the fee desk
  if (/^day before yesterday$/.test(v)) return one(addDays(today, -2));
  if (/^(?:tomorrow|आने वाला कल|ನಾಳೆ|غدا|غدًا)$/.test(v)) return one(addDays(today, 1));
  const ago = v.match(/^(\d{1,3})\s+days?\s+ago$/); if (ago) return one(addDays(today, -Number(ago[1])));
  const inN = v.match(/^in\s+(\d{1,3})\s+days?$/); if (inN) return one(addDays(today, Number(inN[1])));
  if (/^next week$/.test(v)) { const cur = new Date(today + "T00:00:00Z").getUTCDay(); const mon = addDays(today, -((cur + 6) % 7) + 7); return { from: mon, to: addDays(mon, 6), said: v }; }
  if (/^next month$/.test(v)) { const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]; const f = monthStart(y, m); return { from: f, to: addDays(monthStart(Number(f.slice(0, 4)), Number(f.slice(5, 7))), -1), said: v }; }
  if (/^this year$/.test(v)) return { from: today.slice(0, 4) + "-01-01", to: today, said: v };
  if (/^last year$/.test(v)) return { from: `${Number(today.slice(0, 4)) - 1}-01-01`, to: `${Number(today.slice(0, 4)) - 1}-12-31`, said: v };
  if (/^next year$/.test(v)) return { from: `${Number(today.slice(0, 4)) + 1}-01-01`, to: `${Number(today.slice(0, 4)) + 1}-12-31`, said: v };
  const wd = v.match(new RegExp(`^(?:(last|past|previous|this|next|coming|on)\\s+)?(${WEEKDAY_WORD})$`));
  if (wd) {
    const target = WEEKDAYS.findIndex((w) => w.startsWith(wd[2].slice(0, 3)));
    if (target >= 0) {
      const cur = new Date(today + "T00:00:00Z").getUTCDay();
      let diff = (target - cur) % 7;
      if (/last|past|previous/.test(wd[1] ?? "")) diff = diff === 0 ? -7 : diff - 7;   // the one that has passed
      else if (diff < 0) diff += 7;                                                   // the coming one (today when today is that day)
      return one(addDays(today, diff));
    }
  }
  return parsePeriod ? parsePeriod(v, today) : null;
}
const MONTH_WORD = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
// every period phrase a person uses, longest first
const PERIOD_PHRASE = new RegExp(`\\b(day before yesterday|yesterday|today|tomorrow|(?:last|past|previous|this|next|coming|on) ${WEEKDAY_WORD}|last \\d{1,3} days?|in \\d{1,3} days?|\\d{1,3} days? ago|(?:last|this|next) (?:week|month|year)|this term|this academic year|from \\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD} to \\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD}|\\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD}(?: \\d{4})?|(?:in|for|during|of|since|until|till|from|month of) ${MONTH_WORD}(?: \\d{4})?|${MONTH_WORD} \\d{4})\\b`, "i");
// "may I see…", "march ahead": the verbs are not the months May and March
const NOT_A_MONTH = /\b(?:may\s+(?=i\b|we\b|you\b|he\b|she\b|they\b|it\b|be\b|not\b|have\b|has\b|also\b|need\b|want\b|take\b|help\b|can\b|do\b|does\b|know\b|see\b|get\b|please\b|kindly\b|request\b|ask\b|use\b|try\b|come\b|go\b|check\b|look\b|ask\b|speak\b|meet\b)|march\s+(?=ahead\b|forward\b))/gi;
/** The period a sentence mentions, or null: the caller's sentence-level parser first ("day book for
 *  last week as excel"), then the first period phrase in the sentence ("who was absent last
 *  monday"). A period already inside a longer phrase is skipped ("from 1 Oct to 15 Oct" is one). */
export function findPeriod(text, today, parsePeriod = null) {
  const t = String(text ?? "").replace(NOT_A_MONTH, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const byParser = parsePeriod ? parsePeriod(t, today) : null;
  if (byParser) return byParser;
  const m = t.match(PERIOD_PHRASE);
  return m ? resolveDayWords(m[1], today, parsePeriod) : null;
}
const DATE_ARG = /^(?:date|from|to|visit_date|event_date|on_date|due_date|exam_date|start_date|end_date)$|_date$/;
const isDateArg = (k, props) => DATE_ARG.test(k) || props?.[k]?.format === "date";
const daysOf = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 62; d = addDays(d, 1)) out.push(d); return out; };
/** Put a period into the date arguments a command actually has. A one-day period fills a single
 *  date; a span fills from/to — and when the command takes ONE day, it asks which (never guesses).
 *  Returns null, or { field, question, options } when the person has to pick a day. */
function applyPeriod(args, period, props, { today, bumpPast = [], pastAsks = [] } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(props, k);
  if (!FULL_DATE.test(String(today))) return null;
  const askDay = (field) => {
    if (period.from === period.to) return null;
    const days = daysOf(period.from, period.to);
    return { field, question: `"${period.said}" is ${DAY_LABEL(period.from)} to ${DAY_LABEL(period.to)}. Which day?`, options: days.length <= 8 ? days.map((d) => ({ value: d, label: DAY_LABEL(d) })) : [] };
  };
  if (has("from")) { args.from = period.from; if (has("to")) args.to = period.to; return null; }
  for (const k of ["date", "event_date", "visit_date", ...Object.keys(props).filter((x) => isDateArg(x, props))]) {
    if (!has(k) || k === "from" || k === "to") continue;
    const ask = askDay(k); if (ask) return ask;
    let d = period.from;
    if (d < today) {
      if (bumpPast.includes(k)) d = String(Number(d.slice(0, 4)) + 1) + d.slice(4);      // an event in the past means next year
      else if (pastAsks.includes(k)) return { field: k, question: `That day (${DAY_LABEL(d)}) has already passed. Which day?`, options: [1, 2, 3, 5, 7].map((n) => ({ value: addDays(today, n), label: DAY_LABEL(addDays(today, n)) })) };
    }
    args[k] = d;
    return null;
  }
  return null;
}
/** The model keeps the person's own date words; this turns them into real dates — or removes
 *  the value so the field is asked for (never a wrong date). `dob` needs the year: it is only
 *  accepted as a full date. Each argument is resolved on its own, so a settled "from" never
 *  overwrites a "to" the person gave separately. */
export function settleDates(args, { today, parsePeriod = null, schema = null } = {}) {
  const props = schema?.properties ?? {};
  const out = { ...(args ?? {}) }, settled = {}, periods = {};
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (typeof v !== "string" || !isDateArg(k, props) || FULL_DATE.test(v)) continue;
    if (k === "dob") { delete out[k]; continue; }                       // asked for with a real date
    const period = resolveDayWords(v, today, parsePeriod);
    if (!period) { delete out[k]; continue; }                           // not a date we understand → the field is asked for
    delete out[k];
    periods[k] = period;
  }
  let ask = null;
  // from/to pairs: each side keeps its own period ("from last monday to today", "this week")
  if (periods.from || periods.to) {
    const pf = periods.from ?? null, pt = periods.to ?? null;
    out.from = pf ? pf.from : (out.from ?? pt.to);
    out.to = pt ? pt.to : (out.to ?? pf.to);
    if (out.from > out.to) [out.from, out.to] = [out.to, out.from];
    if (pf) settled.from = { said: pf.said, value: out.from };
    if (pt) settled.to = { said: pt.said, value: out.to };
  }
  // single dates: "date", "event_date", "visit_date"… (never the from/to pair above)
  const single = Object.fromEntries(Object.entries(props).filter(([k]) => k !== "from" && k !== "to"));
  for (const [k, period] of Object.entries(periods)) {
    if (k === "from" || k === "to") continue;
    ask = applyPeriod(out, period, single, { today, bumpPast: ["event_date"], pastAsks: ["visit_date"] });
    if (ask) break;
    settled[k] = { said: period.said, value: out[k] };
  }
  if (ask) for (const k of Object.keys(periods)) delete out[k];         // a day has to be picked: nothing is guessed
  return { args: out, settled, ask };
}

/* ── what the keyword rules ignored in the sentence ───────────────────────────────────────── */
const CHANNEL_WORDS = [[/whats\s?app|واتساب|ವಾಟ್ಸ್ಯಾಪ್|व्हाट्सएप/, "WHATSAPP"], [/\bsms\b|text message|एसएमएस/, "SMS"], [/e-?mail|ईमेल|بريد/, "EMAIL"]];
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const DEVANAGARI = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
/** Every date the sentence spells out WITH its year — "4 January 2027", "26 Apr 2027", "April 1, 2027",
 *  "2027-04-01" — as ISO dates. A sentence that gives several real dates (Edition 12: "second term
 *  begins 4 January 2027 and ends 1 April 2027, next term begins 26 April 2027") is not one period. */
const SPOKEN_DATE = new RegExp(String.raw`(?:\b(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTH_WORD})\.?,?\s+(20\d{2})(?!\d)|\b(${MONTH_WORD})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})(?!\d)|\b(20\d{2})-(\d{2})-(\d{2})(?!\d))`, "gi");
export function spokenDates(text) {
  const out = new Set(); const t = String(text ?? "");
  for (const m of t.matchAll(SPOKEN_DATE)) {
    let y, mo, d;
    if (m[7]) { y = m[7]; mo = Number(m[8]); d = Number(m[9]); }
    else if (m[4]) { y = m[6]; mo = MONTHS_SHORT.findIndex((x) => x.toLowerCase() === m[4].slice(0, 3).toLowerCase()) + 1; d = Number(m[5]); }
    else { y = m[3]; mo = MONTHS_SHORT.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase()) + 1; d = Number(m[1]); }
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) out.add(`${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  }
  return out;
}
/** "class 8", "8B", "VIII", "9th standard", "कक्षा ८" → { n, section } or null. */
export function classRef(text, parseClass = null) {
  if (parseClass) { const r = parseClass(text); return r?.class_ref ? { n: Number(String(r.class_ref).replace(/\D/g, "")) || null, section: r.section ?? null } : null; }
  const s = String(text ?? "").replace(/[०-९]/g, (d) => DEVANAGARI[d]);
  let m = s.match(/\b(?:class|grade|std|standard)\s*(\d{1,2}|[ivx]{1,4})\s*-?\s*([a-d])?(?![a-z])/i) || s.match(/\b(\d{1,2})\s*-?\s*([a-d])\b(?!\s*(?:am|pm))/i) || s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:class|grade|standard)\b/i);
  if (!m) return null;
  const n = ROMAN[String(m[1]).toLowerCase()] ?? Number(m[1]);
  return n >= 1 && n <= 12 ? { n, section: m[2] ? m[2].toUpperCase() : null } : null;
}
/** Facts a person gave that the rules' call does not carry: a period the call's date arguments
 *  disagree with (or never set), a class the call does not mention, a channel it left empty. */
export function droppedFacts(text, args, schema, { today, parsePeriod, parseClass = null } = {}) {
  const a = args ?? {}, props = schema?.properties ?? {};
  const has = (k) => Object.prototype.hasOwnProperty.call(props, k);
  const facts = {};
  const period = findPeriod(text, today, parsePeriod);
  if (period) {
    const dateKeys = Object.keys(props).filter((k) => isDateArg(k, props));
    const set = dateKeys.filter((k) => typeof a[k] === "string" && FULL_DATE.test(a[k]));
    const one = period.from === period.to;
    const agrees = set.length > 0 && set.every((k) => (k === "to" ? a[k] === period.to : a[k] === period.from) || (one && a[k] === period.from)) && !(has("from") && has("to") && set.length < 2 && !one);
    // Edition 12: several dates spelled out with their years, all carried by the call (a term's
    // begins / ends / next-term dates) — the one-date period parser only saw the first of them,
    // so nothing was dropped and the call's own dates stay.
    const spelled = spokenDates(text);
    const carried = spelled.size >= 2 && set.length >= 2 && set.every((k) => spelled.has(a[k]));
    if (dateKeys.length && !agrees && !carried) facts.period = period;
  }
  const cls = classRef(text, parseClass);
  if (cls) {
    const said = JSON.stringify(a).toLowerCase();
    const carries = new RegExp(`(?:^|[^0-9])${cls.n}(?:[^0-9]|$)`).test(said.replace(/" classes /g, " ").replace(/classes \d+-\d+/g, ""));
    if (!carries && ["class_ref", "section_ref", "grade_ref"].some(has)) facts.cls = cls;
  }
  const ch = CHANNEL_WORDS.find(([re]) => re.test(String(text ?? "")))?.[1];
  if (ch && !a.channel && has("channel")) facts.channel = ch;
  return Object.keys(facts).length ? facts : null;
}
/** Put the dropped facts back, only where the command's schema has a place for them. The person's
 *  words win over the rules' defaults. → { args, ask } */
export function repairArgs(args, facts, schema, { today } = {}) {
  const props = schema?.properties ?? {};
  const has = (k) => Object.prototype.hasOwnProperty.call(props, k);
  const out = { ...(args ?? {}) };
  let ask = null;
  if (facts?.period) {
    for (const k of Object.keys(out)) if (isDateArg(k, props)) delete out[k];   // start from what the person said
    ask = applyPeriod(out, facts.period, props, { today, bumpPast: ["event_date"], pastAsks: ["visit_date"] });
  }
  if (facts?.cls) {
    if (has("class_ref")) { out.class_ref = `Class ${facts.cls.n}`; if (facts.cls.section && has("section")) out.section = facts.cls.section; }
    else if (has("section_ref")) out.section_ref = `${facts.cls.n}${facts.cls.section ?? ""}`;
    else if (has("grade_ref")) out.grade_ref = `Class ${facts.cls.n}`;
  }
  if (facts?.channel && has("channel")) out.channel = facts.channel;
  return { args: out, ask };
}

/* ── "and for class 9?", "what about yesterday?": the same command, one detail changed ─────── */
const FU_HEAD = /^(?:(?:and|also|then|next|now|please|pls|ok(?:ay)?|what about|how about|what of|same for)\s+)?/i;
// a detail follow-up may end with a pad word — "9B instead", "class 9 rather", "last week please"
const FU_TAIL = /(?:\s+(?:instead|rather|please|pls|then|now|only|that day|ok|okay))+\s*$/i;
const FU_PREP = /^(?:for|in|of|with|to)\s+/i;
const FU_CLASS = /^(?:(?:class|grade|std|standard)\s*(\d{1,2}|[ivx]{1,4})\s*-?\s*([a-d])?|\d{1,2}\s*-?\s*[a-d])(?![a-z0-9])$/i;
const FU_PERIOD = new RegExp(`^(?:day before yesterday|yesterday|today|tomorrow|(?:last|past|previous|this|next|coming) (?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*|last \\d{1,3} days?|(?:last|this|next) (?:week|month|year)|this term|this academic year|in \\d{1,3} days?|\\d{1,3} days ago|${MONTH_WORD}(?: \\d{4})?|\\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD}(?: \\d{4})?|from \\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD} to \\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD})\\??$`, "i");
/** Needs the LAST call of this conversation ({ fn, args, needs }). The WHOLE message must be one
 *  detail — a class ("and for class 9?", "9B?") or a period ("what about yesterday?", "last
 *  week?"). Returns the same command with that detail changed, { ask } when a span was given for
 *  a command that takes one day, or null for anything that is not such a follow-up. */
export function refineFollowUp(text, lastCall, { today, parsePeriod, parseClass = null, schema = null } = {}) {
  if (!lastCall?.fn || !lastCall.args) return null;
  const t = String(text ?? "").trim().replace(/[.!]+$/, "").trim();
  if (!t || wordCount(t) > 8) return null;
  const rest = t.replace(FU_HEAD, "").replace(FU_TAIL, "").replace(/\?$/, "").trim();
  const isPeriod = FU_PERIOD.test(rest);
  const body = isPeriod ? rest : rest.replace(FU_PREP, "").trim();
  if (!body) return null;
  const props = schema?.properties ?? {};
  const has = (k) => Object.prototype.hasOwnProperty.call(props, k);
  const args = { ...lastCall.args };
  const cls = FU_CLASS.test(body) ? classRef(body, parseClass) : null;
  if (cls) {
    let touched = false;
    const needs = lastCall.needs ? { ...lastCall.needs, args: { ...(lastCall.needs.args ?? {}) } } : null;
    if ("class_ref" in args || has("class_ref")) {
      args.class_ref = `Class ${cls.n}`;
      if (cls.section && (has("section") || "section" in args)) args.section = cls.section; else if ("section" in args) delete args.section;
      touched = true;
    } else if ("section_ref" in args) {
      args.section_ref = `${cls.n}${cls.section ?? args.section_ref.replace(/\D/g, "")}`;
      touched = true;
    }
    if (needs?.args && "class_ref" in needs.args) {
      needs.args.class_ref = `Class ${cls.n}`; if (cls.section) needs.args.section = cls.section; else delete needs.args.section;
      // the audience is found again for the new class: the old class's derived values must not stay
      for (const k of ["grade_id", "grade_label", "min_due", "min_due_paise"]) if (k in args && !has(k)) delete args[k];
      touched = true;
    }
    return touched ? { fn: lastCall.fn, args, needs, change: { kind: "class", said: body } } : null;
  }
  if (isPeriod) {
    const period = resolveDayWords(body, today, parsePeriod);
    if (!period) return null;
    if (!Object.keys(props).some((k) => isDateArg(k, props))) return null;     // this command has no date: nothing to refine
    const ask = applyPeriod(args, period, props, { today, bumpPast: ["event_date"], pastAsks: ["visit_date"] });
    if (ask) return { ask: { ...ask, fn: lastCall.fn, args } };
    return { fn: lastCall.fn, args, needs: lastCall.needs ?? null, change: { kind: "period", said: body, from: period.from, to: period.to } };
  }
  return null;
}

/* ── did you mean: the closest commands from this person's own profile ── */
const LABEL_FIX = { get_pending_fees: "Pending fees", get_absentees: "Who is absent", run_report: "Run a report", find_documents: "Find documents", admissions_info: "Admissions info", submit_enquiry: "Admission enquiry", what_can_i_do: "What can I do", daily_briefing: "Daily briefing" };
/** Guaranteed-to-work example sentences for the commands people mean most often — used when the
 *  registry def carries no examples of its own. */
const EXAMPLE_FIX = {
  run_report: "day book for this month", find_documents: "my documents", daily_briefing: "what needs me today",
  get_absentees: "who is absent today", get_pending_fees: "pending fees for class 8", admissions_info: "admission process",
  submit_enquiry: "admission for my daughter in class 3", verify_report_card: "verify report card 9E34-899E-1B33",
  get_receipt: "show receipt 000100", ask_finance: "how much fees collected this month", build_report: "fee collection report for this month as excel",
  create_expense: "paid 2500 to the pump owner by cash", record_fee_payment: "collect 500 from Meera Sethi by cash",
  send_fee_reminders: "remind class 8 parents by whatsapp", generate_document: "circular for annual day on 12 Dec",
  get_seat_availability: "seats available for class 3", get_new_admissions: "new admissions this month",
  mark_attendance: "mark attendance 9A all present except 4 and 7", get_timetable: "timetable for 9A",
  get_leave_balance: "leave balance for Meera", what_can_i_do: "what can I do",
};
/** Score the person's words against each allowed tool's name, description and example
 *  sentences; return the top 3 (score ≥ 2) as { fn, label, text } — text is a REAL example
 *  sentence from the registry, so tapping it is guaranteed to work. */
export function didYouMean(text, tools, defOf) {
  const t = String(text ?? "").toLowerCase();
  const words = [...new Set((t.match(/[a-zà-ÿ0-9०-९୦-୯٠-٩]{3,}/g) ?? []).filter((w) => !STOP.has(w)))];
  if (!words.length) return [];
  const scored = [];
  const forms = (w) => { const f = [w]; if (w.length > 4 && w.endsWith("s")) f.push(w.slice(0, -1)); return f; };  // "students" also matches "student"
  for (const name of tools ?? []) {
    const def = (() => { try { return defOf?.(name); } catch { return null; } })();
    if (!def) continue;
    const nameTokens = name.split("_");
    const hay = `${def.description ?? ""} ${(def.examples ?? []).slice(0, 3).join(" ")} ${(def.input_schema?.properties ? Object.keys(def.input_schema.properties).join(" ") : "")}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      const fs = forms(w);
      if (nameTokens.some((nt) => fs.some((f) => nt === f))) score += 3;
      else if (nameTokens.some((nt) => fs.some((f) => nt.startsWith(f) || f.startsWith(nt)))) score += 1;
      else if (fs.some((f) => hay.includes(f))) score += 1;
    }
    if (score >= 2) scored.push({ name, score, def });
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return scored.slice(0, 3).map(({ name, def }) => {
    const example = (def.examples ?? []).find((x) => typeof x === "string" && x.length >= 8 && !/\[\[MOCK/.test(x)) ?? EXAMPLE_FIX[name];
    return { fn: name, label: LABEL_FIX[name] ?? (String(def.description ?? name).replace(/\s+/g, " ").split(/[.。]/)[0].slice(0, 60) || name), text: example ?? String(name).replace(/_/g, " ") };
  });
}
