// AI Smart Counsellor — scoring, the report, and the counsellor's built-in conversation engine.
// Every number in a report can be traced back: interest and value scores come from the student's
// answers, aptitude from right answers, and "academics" from the school's own marks.
import * as K from "./counsellor-data.js";
import * as B from "./counsellor-bank.js";

const r0 = (n) => Math.round(n);
const pct = (avg) => r0(((avg - 1) / 4) * 100); // 1–5 Likert average → 0–100
const sortDesc = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]);

/* ------------------------------------------------------------------ scoring */
// `form` is the exact set of questions this attempt was given (v2, drawn per attempt). Older attempts
// had no form and used the fixed v1 bank in BANDS.
export function score(bandKey, answers = {}, form = null) {
  const sections = form || K.BANDS[bandKey].sections;
  const out = { band: bandKey, sections: {}, answered: 0, total: 0, checks: [], likert: [], pairs: {} };
  for (const s of sections) {
    const sums = {}, counts = {}, totals = {};
    const isMcq = s.questions.some((q) => q.type === "mcq");
    for (const q of s.questions) {
      const a = answers[`${s.key}.${q.id}`];
      if (q.dim === "_check") { out.checks.push(a == null ? null : Number(a) === q.expect); continue; }
      out.total++;
      totals[q.dim] = (totals[q.dim] || 0) + 1;
      if (a == null || a === "") continue;
      out.answered++;
      if (q.type === "likert") {
        const v = q.rev ? 6 - Number(a) : Number(a);
        sums[q.dim] = (sums[q.dim] || 0) + v; counts[q.dim] = (counts[q.dim] || 0) + 1;
        out.likert.push(Number(a));
        const pk = `${s.key}.${q.dim}`; (out.pairs[pk] = out.pairs[pk] || { fwd: [], rev: [] })[q.rev ? "rev" : "fwd"].push(v);
      } else { sums[q.dim] = (sums[q.dim] || 0) + (Number(a) === q.answer ? 1 : 0); counts[q.dim] = (counts[q.dim] || 0) + 1; }
    }
    const res = {};
    for (const d of Object.keys(totals)) res[d] = isMcq ? r0(((sums[d] || 0) / totals[d]) * 100) : counts[d] ? pct(sums[d] / counts[d]) : 0;
    out.sections[s.key] = res;
  }
  return out;
}

/** How much weight the report can bear: attention check, straight-lining, reverse-item consistency. */
export function quality(sc) {
  const notes = [];
  let pts = 0;
  const checks = sc.checks.filter((c) => c !== null);
  if (checks.length && checks.every(Boolean)) pts++; else if (checks.length) notes.push("The attention-check question was missed, so some answers may have been rushed.");
  const L = sc.likert;
  if (L.length >= 10) {
    const mean = L.reduce((a, b) => a + b, 0) / L.length;
    const sd = Math.sqrt(L.reduce((a, b) => a + (b - mean) ** 2, 0) / L.length);
    const modeShare = Math.max(...[1, 2, 3, 4, 5].map((v) => L.filter((x) => x === v).length)) / L.length;
    if (sd >= 0.8 && modeShare < 0.6) pts++; else notes.push("Many answers used the same option, which flattens the profile.");
    if (L.filter((x) => x === 3).length / L.length > 0.4) notes.push("Lots of ‘not sure’ answers — interests may still be forming, which is normal.");
  }
  let gaps = 0, n = 0;
  for (const p of Object.values(sc.pairs)) if (p.fwd.length && p.rev.length) { n++; const f = p.fwd.reduce((a, b) => a + b, 0) / p.fwd.length, rv = p.rev.reduce((a, b) => a + b, 0) / p.rev.length; if (Math.abs(f - rv) >= 2.5) gaps++; }
  if (!n || gaps / n <= 0.25) pts++; else notes.push("Some opposite-worded statements were answered the same way.");
  const completion = sc.total ? r0((sc.answered / sc.total) * 100) : 0;
  const level = pts >= 3 && completion >= 90 ? "High" : pts >= 2 ? "Moderate" : "Low";
  return { level, completion, notes, text: level === "High" ? "Answers were consistent and attentive — this profile can be relied on." : level === "Moderate" ? "Mostly consistent — read the profile as a good guide, and confirm it in a counselling conversation." : "Treat this profile with caution and retake the assessment calmly, or discuss it with the counsellor." };
}

const traitText = (k, v) => { const m = B.BIG5_META[k]; return v >= 65 ? `High ${m.name.toLowerCase()} — ${m.high}` : v <= 40 ? `Lower ${m.name.toLowerCase()} — ${m.low}` : `Balanced ${m.name.toLowerCase()}`; };
function personalityOf(p) {
  if (!p || !Object.keys(p).length) return null;
  const traits = ["O", "C", "E", "A", "S"].filter((k) => p[k] != null).map((k) => ({ key: k, name: B.BIG5_META[k].name, score: p[k], text: traitText(k, p[k]), work: B.BIG5_META[k].work }));
  const st = traits.filter((t) => t.score >= 65).map((t) => t.name);
  return { traits, headline: st.length ? `Stands out for ${st.join(", ").toLowerCase()}.` : "A balanced personality profile — adaptable across many kinds of work." };
}
function eqOf(e) {
  if (!e || !Object.keys(e).length) return null;
  const areas = Object.entries(e).map(([k, v]) => ({ key: k, name: B.EQ_META[k].name, score: v, tip: B.EQ_META[k].tip })).sort((a, b) => b.score - a.score);
  const overall = r0(areas.reduce((a, b) => a + b.score, 0) / areas.length);
  return { areas, overall, strongest: areas[0], focus: areas[areas.length - 1] };
}
const styleOf = (l) => { const ls = sortDesc(l || {}); return ls[0] ? { key: ls[0][0], ...K.LEARNING[ls[0][0]], scores: Object.fromEntries(ls) } : null; };

/* ------------------------------------------------------------------ academics from the school's marks */
const SUBJECT_KEYS = [
  [/math/i, ["maths"]], [/^science$|physics|chemistry/i, ["physci"]], [/^science$|biology|evs/i, ["bio"]],
  [/computer/i, ["comp"]], [/english|hindi|kannada|sanskrit|french|language/i, ["lang"]], [/social|history|geography|civics|political/i, ["social"]],
  [/business|account|economics|commerce/i, ["biz"]], [/art|music|craft|drawing|dance/i, ["arts"]], [/physical|sport|pe\b/i, ["sports"]],
];
export function academics(rows = []) {
  // rows: { subject, pct } averaged over recent exams
  const bySubject = rows.filter((r) => r.pct != null).map((r) => ({ subject: r.subject, pct: r0(r.pct) }));
  const keyed = {};
  for (const r of bySubject) for (const [rx, keys] of SUBJECT_KEYS) if (rx.test(r.subject)) for (const k of keys) (keyed[k] = keyed[k] || []).push(r.pct);
  const key = Object.fromEntries(Object.entries(keyed).map(([k, v]) => [k, r0(v.reduce((a, b) => a + b, 0) / v.length)]));
  const overall = bySubject.length ? r0(bySubject.reduce((a, b) => a + b.pct, 0) / bySubject.length) : null;
  return { bySubject: bySubject.sort((a, b) => b.pct - a.pct), key, overall };
}
const acadFor = (acad, names) => {
  if (!acad?.bySubject?.length) return null;
  if (!names?.length) return acad.overall;
  const hits = acad.bySubject.filter((s) => names.some((n) => s.subject.toLowerCase().includes(n.toLowerCase())));
  return hits.length ? r0(hits.reduce((a, b) => a + b.pct, 0) / hits.length) : acad.overall;
};
const wavg = (vals, weights) => {
  let s = 0, w = 0;
  for (const [k, wt] of Object.entries(weights || {})) if (vals?.[k] != null) { s += vals[k] * wt; w += wt; }
  return w ? s / w : null;
};
const blend = (parts) => {
  let s = 0, w = 0;
  for (const [v, wt] of parts) if (v != null && !Number.isNaN(v)) { s += v * wt; w += wt; }
  return w ? r0(s / w) : 0;
};

/* ------------------------------------------------------------------ the report */
export function buildReport({ bandKey, answers, student, acad, form = null }) {
  const sc = score(bandKey, answers, form);
  const q = quality(sc);
  const S = sc.sections;
  const riasec = S.interests || {};
  const ranked = sortDesc(riasec);
  const code = ranked.slice(0, 3).map(([k]) => k).join("");
  const top = ranked.slice(0, 2).map(([k, v]) => ({ ...K.RIASEC[k], score: v }));
  const first = student?.first_name || "You";
  const report = {
    band: bandKey, bandName: K.BANDS[bandKey].name, code, riasec, top,
    answered: sc.answered, total: sc.total, academics: acad, quality: q, version: form ? 2 : 1,
    generated: new Date().toISOString(),
  };

  if (bandKey === "explorer") {
    const strengths = sortDesc(S.strengths || {}).slice(0, 3).map(([k, v]) => ({ key: k, ...K.INTELLIGENCES[k], score: v }));
    const style = styleOf(S.learning);
    const personality = personalityOf(S.style);
    const puzzles = S.puzzles || {};
    const clusters = ranked.slice(0, 2).map(([k]) => ({ key: k, ...K.CLUSTERS[k] }));
    const someday = K.CAREERS.filter((c) => c.code[0] === ranked[0]?.[0] || c.code[0] === ranked[1]?.[0]).slice(0, 6).map((c) => ({ id: c.id, title: c.title, cluster: c.cluster }));
    const bestSubjects = (acad?.bySubject || []).slice(0, 3);
    Object.assign(report, { strengths, intelligences: S.strengths || {}, style, personality, puzzles, clusters, someday, bestSubjects });
    report.summary = [
      `${first}, you are a ${top.map((t) => `${t.nick.replace("The ", "")}`).join(" and a ")} — ${K.RIASEC[ranked[0][0]].blurb.split(" — ")[1] || ""}`.trim(),
      strengths.length ? `Your biggest strengths right now are being ${strengths.map((s) => s.name.toLowerCase()).join(", ")}.` : "",
      style ? `You learn best by ${style.name.toLowerCase()} — ${style.desc.toLowerCase()}.` : "",
      bestSubjects.length ? `At school you are doing especially well in ${bestSubjects.map((s) => s.subject).join(", ")}.` : "",
      personality ? personality.headline.replace("Stands out for", "People will notice your") : "",
    ].filter(Boolean);
    report.nextSteps = [
      ...clusters.flatMap((c) => c.activities.slice(0, 1)),
      style ? style.tips[0] : "Try a new study method this month",
      "Retake Discover Me next year — interests grow and change, and that's great!",
    ];
    return report;
  }

  // Navigator (8–10) and Launchpad (11–12)
  const apt = S.aptitude || {};
  const values = S.values || {};
  const subj = S.subjects || {};
  const aptOverall = Object.keys(apt).length ? r0(Object.values(apt).reduce((a, b) => a + b, 0) / Object.keys(apt).length) : null;
  const careers = K.CAREERS.map((c) => {
    const w = [3, 2, 1];
    const interest = c.code.split("").reduce((s, l, i) => s + (riasec[l] || 0) * w[i], 0) / 6 + (c.code[0] === ranked[0]?.[0] ? 6 : 0);
    const a = wavg(apt, c.apt);
    const sj = c.subj.length ? c.subj.reduce((s, k) => s + (subj[k] ?? 50), 0) / c.subj.length : null;
    const v = c.values.length ? c.values.reduce((s, k) => s + (values[k] ?? 50), 0) / c.values.length : null;
    const ac = acadFor(acad, c.acad);
    const match = Math.min(98, blend([[Math.min(100, interest), 0.45], [a, 0.2], [sj, 0.15], [v, 0.1], [ac, 0.1]]));
    const why = [];
    const strongLetters = c.code.split("").filter((l) => (riasec[l] || 0) >= 60);
    if (strongLetters.length) why.push(`${strongLetters.map((l) => K.RIASEC[l].name).join(" + ")} interests`);
    const bestApt = Object.keys(c.apt).filter((k) => (apt[k] || 0) >= 70);
    if (bestApt.length) why.push(`${bestApt.map((k) => K.APT[k].name.toLowerCase()).join(" & ")} aptitude`);
    const lovedSubj = c.subj.filter((k) => (subj[k] || 0) >= 70);
    if (lovedSubj.length) why.push(`you enjoy ${lovedSubj.map((k) => K.SUBJECTS[k]).join(" and ")}`);
    const lovedVal = c.values.filter((k) => (values[k] || 0) >= 75);
    if (lovedVal.length) why.push(`it offers ${lovedVal.map((k) => K.VALUES[k].toLowerCase()).slice(0, 2).join(" and ")}`);
    return { id: c.id, title: c.title, cluster: c.cluster, code: c.code, match, why: why.slice(0, 3), streams: c.streams, salary: c.salary, outlook: c.outlook };
  }).sort((a, b) => b.match - a.match);

  const streams = K.STREAMS.map((s) => {
    const interest = wavg(riasec, s.weights.riasec);
    const a = wavg(apt, s.weights.apt);
    const sj = wavg(subj, s.weights.subj);
    const ac = acadFor(acad, s.weights.acad);
    const fit = blend([[interest, 0.4], [a, 0.25], [sj, 0.2], [ac, s.key === "VOC" ? 0.05 : 0.15]]);
    const why = [];
    for (const [l] of Object.entries(s.weights.riasec).sort((x, y) => y[1] - x[1]).slice(0, 2)) if ((riasec[l] || 0) >= 55) why.push(`${K.RIASEC[l].name} interest ${riasec[l]}`);
    for (const k of Object.keys(s.weights.apt)) if ((apt[k] || 0) >= 75) why.push(`${K.APT[k].name} aptitude ${apt[k]}%`);
    for (const k of Object.keys(s.weights.subj)) if ((subj[k] || 0) >= 70) why.push(`you enjoy ${K.SUBJECTS[k]}`);
    if (ac != null && s.weights.acad.length && ac >= 70) why.push(`${s.weights.acad.join(" & ")} average ${ac}%`);
    const watch = [];
    if (ac != null && s.weights.acad.length && ac < 50) watch.push(`${s.weights.acad.join(" & ")} average is ${ac}% — needs steady work`);
    for (const k of Object.keys(s.weights.apt)) if (apt[k] != null && apt[k] < 40 && s.weights.apt[k] >= 1) watch.push(`${K.APT[k].name.toLowerCase()} aptitude ${apt[k]}%`);
    return { key: s.key, name: s.name, fit, why: why.slice(0, 3), watch: watch.slice(0, 2) };
  }).sort((a, b) => b.fit - a.fit);

  const topCareers = careers.slice(0, 8);
  const courseIds = new Set();
  const courses = [];
  for (const c of topCareers) for (const k of K.COURSES) if (k.careers.includes(c.id) && !courseIds.has(k.id)) { courseIds.add(k.id); courses.push({ id: k.id, title: k.title, years: k.years, exams: k.exams, streams: k.streams, for: c.title }); }
  const topValues = sortDesc(values).slice(0, 3).map(([k, v]) => ({ key: k, name: K.VALUES[k], score: v }));
  const aptRanked = sortDesc(apt).map(([k, v]) => ({ key: k, name: K.APT[k].name, score: v }));
  const readiness = S.readiness ? Object.fromEntries(Object.entries(S.readiness).map(([k, v]) => [k, v])) : null;
  const readinessOverall = readiness ? r0(Object.values(readiness).reduce((a, b) => a + b, 0) / Object.values(readiness).length) : null;

  const personality = personalityOf(S.personality);
  const eq = eqOf(S.eq);
  const style = styleOf(S.learning);
  const future = careers.filter((c) => K.FUTURE[c.id]).slice(0, 6).map((c) => ({ id: c.id, title: c.title, cluster: c.cluster, match: c.match, note: K.FUTURE[c.id], outlook: c.outlook }));
  for (const c of topCareers) if (K.FUTURE[c.id]) c.future = K.FUTURE[c.id];
  const cbse = bandKey === "navigator" ? K.CBSE_PLAN(streams.slice(0, 2).map((x) => x.key), topCareers) : null;
  Object.assign(report, { personality, eq, style, future, cbse, aptitude: apt, aptOverall, aptRanked, values, topValues, subjects: subj, careers: topCareers, allCareers: careers.map((c) => ({ id: c.id, match: c.match })), streams, courses: courses.slice(0, 8), readiness, readinessOverall });

  const st = streams[0];
  const weakApt = aptRanked.filter((a) => a.score < 50).map((a) => a.name.toLowerCase());
  report.summary = [
    `${first}, your Holland code is ${code} — ${top.map((t) => `${t.name} (${t.nick})`).join(" and ")}. ${K.RIASEC[code[0]].blurb}`,
    aptOverall != null ? `Your reasoning scores average ${aptOverall}%, strongest in ${aptRanked.slice(0, 2).map((a) => a.name.toLowerCase()).join(" and ")}.` : "",
    topValues.length ? `In a career you care most about ${topValues.map((v) => v.name.toLowerCase()).join(", ")}.` : "",
    bandKey === "navigator" ? `Your best stream fit after Grade 10 is ${st.name} (${st.fit}% fit)${streams[1] && streams[1].fit >= st.fit - 5 ? `, closely followed by ${streams[1].name} (${streams[1].fit}%) — both are good options` : ""}.` : `Careers that match you best: ${topCareers.slice(0, 3).map((c) => c.title).join(", ")}.`,
  ].filter(Boolean);
  if (personality) report.summary.push(personality.headline);
  if (eq) report.summary.push(`Emotional skills: strongest in ${eq.strongest.name.toLowerCase()}; the area to grow is ${eq.focus.name.toLowerCase()}.`);
  report.growth = [
    ...weakApt.slice(0, 2).map((a) => `Practise ${a} reasoning — 15 minutes of puzzles a day builds it fast.`),
    ...(readiness ? Object.entries(readiness).filter(([, v]) => v < 50).slice(0, 2).map(([k]) => `Work on ${K.READINESS[k].toLowerCase()} — your counsellor can help with this.`) : []),
    ...(eq && eq.focus.score < 60 ? [`${eq.focus.name}: ${eq.focus.tip}`] : []),
    ...(style ? [`Study tip for a ${style.name.toLowerCase()} learner: ${style.tips[0]}.`] : []),
  ];
  report.nextSteps = bandKey === "navigator"
    ? [`Explore the ${st.name} stream page and the careers it opens`, `Shadow or interview someone who works as a ${topCareers[0].title}`, "Talk through your stream choice with your family and your counsellor", "Take part in one olympiad, club or project linked to your top interest"]
    : [`Shortlist 3 courses and check their entrance exams (${courses.slice(0, 2).map((c) => c.exams[0]).join(", ") || "see the list"})`, "Make a month-by-month exam preparation plan", `Do a short internship, project or online course related to ${topCareers[0].title.toLowerCase()}`, "Book a session with your counsellor to review college options"];
  return report;
}

/* ------------------------------------------------------------------ roadmap for a career */
export function roadmap(career, level) {
  const c = typeof career === "string" ? K.careerById(career) : career;
  if (!c) return null;
  const stream = K.STREAMS.find((s) => s.key === c.streams[0]);
  const school = level <= 10;
  const phases = [
    { key: "foundation", title: "Foundation", when: school ? `Now → end of Grade 10` : "Now", items: [
      `Build strong basics in ${c.subj.map((k) => K.SUBJECTS[k]).join(" and ")}`,
      school ? `Choose ${stream ? stream.name : "the right stream"} after Grade 10` : `Make sure your Grade 12 subjects meet the course requirements`,
      `Join a club, olympiad or activity linked to ${c.cluster.toLowerCase()}`] },
    { key: "skills", title: "Skill building", when: school ? "Grades 11–12" : "This year", items: [
      `Prepare for ${c.exams.slice(0, 2).join(" / ")}`,
      `Start learning: ${c.skills[0]}`,
      `Build a small project, portfolio or record of your work`] },
    { key: "experience", title: "Degree & experience", when: "College years", items: [
      `Study ${c.courses[0]}`,
      `Do internships as a ${c.roles[0].toLowerCase()} or in a related team`,
      `Grow your ${c.skills[1].toLowerCase()} and ${c.skills[2].toLowerCase()}`] },
    { key: "launch", title: "Career launch", when: "First job", items: [
      `Apply for roles such as ${c.roles.slice(0, 2).join(" or ").toLowerCase()}`,
      c.salary ? `Typical pay: about ₹${c.salary[0]} lakh a year to start, ₹${c.salary[1]} lakh mid-career (indicative)` : "Build your network — earnings grow with reputation",
      `Keep learning: ${c.skills[3] || c.skills[2]}`] },
  ];
  return { career: { id: c.id, title: c.title, cluster: c.cluster, code: c.code }, phases };
}

/* ------------------------------------------------------------------ safety */
const CRISIS = /\b(suicid\w*|kill (my ?self|me)|end (my|it all)|want to die|wanna die|don'?t want to (live|be alive)|self[- ]?harm|hurt(ing)? my ?self|cut(ting)? my ?self|no reason to live|better off dead)\b/i;
const CONCERN = /\b(stress(ed)?|anxious|anxiety|panic|scared|afraid|worried|worry|sad|depress\w*|lonely|alone|crying|bull(y|ied|ying)|can'?t sleep|no sleep|pressure|overwhelm\w*|hopeless|abuse\w*|hit me|fight at home|nobody likes me|hate myself)\b/i;
export const safetyFlag = (text) => (CRISIS.test(text) ? "crisis" : CONCERN.test(text) ? "concern" : null);

/* ------------------------------------------------------------------ built-in counsellor */
const ALIASES = {
  software: ["software", "programmer", "coder", "coding", "developer", "computer engineer", "it job", "app developer"],
  ai_ds: ["data scien", "artificial intelligence", "\\bai\\b", "machine learning", "data analyst"],
  cyber: ["cyber", "hacker", "hacking", "security"], civil: ["civil engineer"], mech: ["mechanical"], ece: ["electronics", "electrical engineer"],
  aero: ["aerospace", "aeronautic", "isro", "rocket"], architect: ["architect"], doctor: ["doctor", "mbbs", "surgeon", "medical"], dentist: ["dentist", "bds"],
  nurse: ["nurse", "nursing"], pharma: ["pharma"], physio: ["physio"], biotech: ["biotech", "genetic"], psych: ["psycholog", "counsellor", "therapist"],
  vet: ["vet", "animal doctor"], agri: ["agricultur", "farming"], env: ["environment", "climate"], ca: ["\\bca\\b", "chartered", "accountant"],
  fin_analyst: ["investment bank", "financial analyst", "finance"], entrepreneur: ["entrepreneur", "startup", "own business", "business owner"],
  marketing: ["marketing", "brand"], hr: ["\\bhr\\b", "human resource"], lawyer: ["lawyer", "advocate", "\\blaw\\b", "legal", "judge"],
  civil_services: ["\\bias\\b", "\\bips\\b", "upsc", "civil service", "collector"], teacher: ["teacher", "teaching", "professor"],
  journalist: ["journalis", "reporter", "news"], designer: ["designer", "\\bux\\b", "graphic"], fashion: ["fashion"], animator: ["animat", "game design", "game develop"],
  film: ["film", "youtube", "content creat", "director"], musician: ["music", "singer"], hotel: ["hotel", "hospitality"], chef: ["chef", "cook"],
  pilot: ["pilot", "fly plane", "aviation"], merchant_navy: ["merchant navy", "ship"], defence: ["army", "navy", "air force", "defence", "\\bnda\\b", "soldier"],
  sports: ["sport", "athlete", "cricket", "football", "coach"], social_worker: ["social work", "\\bngo\\b"], economist: ["economist", "economics"],
  technician: ["technician", "electrician", "\\bev\\b", "iti"], product_manager: ["product manager"], digital_marketer: ["digital market", "social media"],
  lab_tech: ["lab tech"], actuary: ["actuar"],
};
const STREAM_ALIASES = { PCM: /\bpcm\b|maths? stream|engineering stream/i, PCB: /\bpcb\b|bio(logy)? stream|medical stream/i, COM: /commerce/i, HUM: /humanities|arts stream|\barts\b/i, VOC: /diploma|polytechnic|vocational|\biti\b/i };
export function findCareers(text) {
  const t = ` ${String(text).toLowerCase()} `;
  const at = (c) => {
    let best = -1;
    for (const a of [...(ALIASES[c.id] || []), c.title.toLowerCase().replace(/[()]/g, "")]) { const m = new RegExp(a, "i").exec(t); if (m && (best < 0 || m.index < best)) best = m.index; }
    return best;
  };
  return K.CAREERS.map((c) => [c, at(c)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([c]) => c);
}
const plain = (title) => title.replace(/\s*\(.*?\)\s*/g, " ").trim();
const lakh = (s) => (s ? `about ₹${s[0]} lakh a year to start, ₹${s[1]} lakh mid-career and ₹${s[2]} lakh+ when senior (indicative)` : "earnings vary widely with success and reputation");
const careerCard = (c) => [
  `**${c.title}** · ${c.cluster} · Holland code ${c.code}`,
  `${c.day}`,
  `- **Stream after Grade 10:** ${c.streams.map((s) => K.STREAMS.find((x) => x.key === s)?.name || s).join(" or ")}`,
  `- **Courses:** ${c.courses.join("; ")}`,
  `- **Entrance exams:** ${c.exams.join(", ")}`,
  `- **Skills to build:** ${c.skills.join(", ")}`,
  `- **Pay:** ${lakh(c.salary)}`,
  `- **Outlook:** ${c.outlook} demand · AI impact ${c.ai.toLowerCase()}`,
].join("\n");

export function builtInReply(text, ctx) {
  const t = String(text || "").trim();
  const low = t.toLowerCase();
  const name = ctx.student?.first_name || "there";
  const rep = ctx.report;
  const level = ctx.level || 8;
  const flag = safetyFlag(t);
  const follow = (arr) => arr.filter(Boolean).slice(0, 3);

  if (flag === "crisis") {
    return { text: [`${name}, thank you for telling me. I'm really glad you reached out, and I want you to be safe right now.`,
      `**Please talk to someone today:**`, ...K.HELPLINES.map((h) => `- ${h.name}: **${h.number}**`),
      `I have let your school counsellor know so they can check on you — you are not in trouble, and you don't have to handle this alone. If you are in danger right now, call **112** or tell a trusted adult near you.`].join("\n"),
      flag, followups: ["Request a meeting with my counsellor", "Ways to calm down right now"] };
  }
  if (flag === "concern") {
    return { text: [`That sounds hard, ${name}. It's okay to feel this way — a lot of students do, especially around exams and big decisions.`,
      `A few things that often help:`, `- **Breathe 4-4-4:** in for 4, hold for 4, out for 4 — repeat five times.`,
      `- **Break it down:** pick just one small task for the next 20 minutes.`, `- **Talk to someone:** a friend, a parent or your counsellor.`,
      `Would you like me to ask your school counsellor to meet you? They are kind, and what you share stays private.`].join("\n"),
      flag, followups: ["Request a meeting with my counsellor", "Study tips for exam stress", "How do I talk to my parents about this?"] };
  }
  if (/^(hi+|hello|hey|namaste|good (morning|afternoon|evening))\b/i.test(t)) {
    return { text: `Hi ${name}! I'm your AI Smart Counsellor. I can help you understand your report, choose a stream or course, explore careers, plan for entrance exams, find scholarships or just talk about how school is going. What's on your mind?`,
      followups: follow([rep ? "Explain my report" : "Take the assessment", level <= 10 ? "Which stream should I choose?" : "Which courses suit me after 12th?", "Show careers that suit me"]) };
  }
  if (/talk to my parents|convince my (parents|family)|parents (want|force)/i.test(low)) {
    return { text: [`Many students and families see careers differently — that's normal. Some steps that help:`,
      `- **Share the evidence:** show them your report — your interests, aptitudes and the careers that match.`,
      `- **Show both paths:** compare what they suggest with what you want — courses, exams, pay and growth.`,
      `- **Listen first:** ask what worries them (safety, money, prestige) and answer those worries.`,
      `- **Ask for a family session:** your counsellor can meet you and your parents together.`].join("\n"),
      followups: ["Request a meeting with my counsellor", "Compare two careers", "Show careers that suit me"] };
  }
  if (/request.*(meeting|counsel)|meet (my )?counsel|book.*(session|counsel)/i.test(low)) {
    return { text: `Of course. Tap **Request a meeting** below and your counsellor will get it right away. You can add a short note about what you'd like to talk about.`, action: "request_meeting", followups: [] };
  }
  if (/calm down|relax|breath/i.test(low)) {
    return { text: [`Try this right now:`, `1. **5-4-3-2-1:** name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste.`, `2. **Box breathing:** in 4, hold 4, out 4, hold 4 — five rounds.`, `3. **Move:** a short walk or stretching for two minutes.`, `If the feeling keeps coming back, your counsellor can help — just ask.`].join("\n"), followups: ["Request a meeting with my counsellor", "Study tips for exam stress"] };
  }
  if (/study|concentrat|focus|memori[sz]e|revision|revise|prepare|exam tips|marks|score better/i.test(low)) {
    const style = rep?.style || null;
    const tips = style ? style.tips : ["Study in 25-minute focus blocks with 5-minute breaks (Pomodoro)", "Test yourself with past papers instead of re-reading", "Teach the topic to someone else in your own words"];
    return { text: [`Here's a study plan that fits ${style ? `the way you learn (${style.name.toLowerCase()})` : "most students"}:`, ...tips.map((x) => `- ${x}`),
      `- **Sleep 8–9 hours** before exams — memory is saved while you sleep.`, `- **Spaced revision:** revisit each chapter after 1 day, 1 week and 1 month.`].join("\n"),
      followups: ["Ways to calm down right now", "Show careers that suit me"] };
  }
  if (/scholarship|financial aid|afford|fees? (help|support)|free (course|education)/i.test(low)) {
    const list = K.SCHOLARSHIPS.filter((s) => s.grades.some((g) => g >= level)).slice(0, 5);
    return { text: [`Scholarships worth knowing about:`, ...list.map((s) => `- **${s.name}** — ${s.for} (${s.link})`), `_${K.OPPORTUNITY_NOTE}_`].join("\n"), followups: ["Which entrance exams should I prepare for?", "Show careers that suit me"] };
  }
  const careers = findCareers(t);
  const vs = /\bvs\.?\b|versus|compare|difference between|better[:,]? .* or /i.test(low);
  if (vs && careers.length >= 2) {
    const [a, b] = careers;
    const row = (label, f) => `| ${label} | ${f(a)} | ${f(b)} |`;
    return { text: [`Here's how they compare:`, `| | ${a.title} | ${b.title} |`, `|---|---|---|`,
      row("Stream", (c) => c.streams.slice(0, 2).join(" / ")), row("Main course", (c) => c.courses[0]), row("Entrance exam", (c) => c.exams[0]),
      row("Pay: start → mid-career", (c) => (c.salary ? `₹${c.salary[0]} → ₹${c.salary[1]} lakh` : "Varies")), row("Demand", (c) => c.outlook), row("AI impact", (c) => c.ai),
      rep?.allCareers ? row("Your match", (c) => `${rep.allCareers.find((x) => x.id === c.id)?.match ?? "—"}%`) : null,
      ``, `Neither is "better" — pick the one that fits your interests and the life you want. Your report can help you decide.`].filter((x) => x !== null).join("\n"),
      followups: [`How do I become a ${plain(a.title).toLowerCase()}?`, `How do I become a ${plain(b.title).toLowerCase()}?`] };
  }
  if (careers.length && /road ?map|plan|steps|path/i.test(low)) {
    const c = careers[0];
    const rm = roadmap(c, level);
    return { text: [`Here's your roadmap to becoming a **${plain(c.title).toLowerCase()}**:`, ...rm.phases.map((p, i) => `${i + 1}. **${p.title}** (${p.when}) — ${p.items.join("; ")}`), `Open **Career roadmap** to tick off each step as you go.`].join("\n"),
      action: "roadmap", career: c.id, followups: [`How do I become a ${plain(c.title).toLowerCase()}?`, "Which entrance exams should I prepare for?"] };
  }
  if (careers.length) {
    const c = careers[0];
    const m = rep?.allCareers?.find((x) => x.id === c.id);
    return { text: [careerCard(c), m ? `\nYour match with this career: **${m.match}%**.` : ""].join("\n").trim(),
      career: c.id, followups: [`Show the roadmap for ${plain(c.title)}`, "Compare two careers", "Which entrance exams should I prepare for?"] };
  }
  const stKey = Object.entries(STREAM_ALIASES).find(([, rx]) => rx.test(t))?.[0];
  if (stKey) {
    const s = K.STREAMS.find((x) => x.key === stKey);
    const fit = rep?.streams?.find((x) => x.key === stKey);
    const opens = K.CAREERS.filter((c) => c.streams.includes(stKey)).slice(0, 8).map((c) => c.title);
    return { text: [`**${s.name}**`, s.note, `- **Subjects:** ${s.subjects.join(", ")}`, `- **Suits you if:** ${s.suits.join("; ").toLowerCase()}`,
      `- **Entrance exams later:** ${s.exams.join(", ")}`, `- **Careers it opens:** ${opens.join(", ")}`, fit ? `\nYour fit with ${s.short}: **${fit.fit}%**${fit.why.length ? ` — ${fit.why.join(", ")}` : ""}.` : ""].join("\n").trim(),
      followups: ["Which stream should I choose?", "Show careers that suit me"] };
  }
  if (/stream|after (10|tenth|class 10|grade 10)|which subjects/i.test(low)) {
    if (rep?.streams) {
      return { text: [`Based on your assessment and your marks, here's how each stream fits you:`, ...rep.streams.map((s, i) => `${i + 1}. **${s.name} — ${s.fit}%**${s.why.length ? ` · ${s.why.join(", ")}` : ""}${s.watch?.length ? ` · _watch: ${s.watch.join(", ")}_` : ""}`),
        ``, `The top one is a strong starting point, but choose what you'll enjoy studying for two years. ${K.ANY_STREAM_NOTE}`].join("\n"), followups: [`Tell me about ${rep.streams[0].name}`, "Show careers that suit me", "How do I talk to my parents about this?"] };
    }
    return { text: `I can recommend a stream once you've taken the **${level <= 7 ? "Discover Me" : "Stream Navigator"}** assessment — it takes about ${level <= 7 ? 12 : 25} minutes. Meanwhile, here are the options after Grade 10: ${K.STREAMS.map((s) => s.name).join(", ")}.`, action: "take_assessment", followups: ["Take the assessment", "Tell me about Commerce"] };
  }
  if (/after (12|twelfth|class 12|grade 12)|course|degree|college|university/i.test(low)) {
    const list = rep?.courses?.length ? rep.courses : K.COURSES.slice(0, 8).map((k) => ({ title: k.title, years: k.years, exams: k.exams }));
    return { text: [rep?.courses?.length ? `Courses that lead to the careers that match you:` : `Popular courses after Grade 12:`, ...list.slice(0, 8).map((k) => `- **${k.title}** (${k.years} yrs) — via ${k.exams.slice(0, 2).join(", ")}${k.for ? ` · for ${k.for}` : ""}`)].join("\n"),
      followups: ["Which entrance exams should I prepare for?", "Show careers that suit me"] };
  }
  if (/entrance|exam|jee|neet|cuet|clat|nata|nda|ipmat|olympiad/i.test(low)) {
    const named = K.EXAMS.filter((e) => low.includes(e.name.toLowerCase().split(" ")[0]));
    const fitStreams = rep?.streams ? rep.streams.slice(0, 2).map((s) => s.key) : null;
    const list = named.length ? named : fitStreams ? K.EXAMS.filter((e) => e.streams.some((s) => fitStreams.includes(s))) : K.EXAMS;
    return { text: [named.length ? `Here's what you need to know:` : fitStreams ? `Entrance exams that fit your top streams:` : `The main entrance exams after Grade 12:`, ...list.slice(0, 8).map((e) => `- **${e.name}** (${e.by}) — ${e.for}. _${e.when}._`), `_${K.OPPORTUNITY_NOTE}_`].join("\n"),
      followups: ["Study tips for exam stress", "Which courses suit me after 12th?"] };
  }
  if (/report|result|holland|riasec|my code|explain|suit|good at|strength|what should i (do|become|study)|career for me|which career/i.test(low)) {
    if (!rep) return { text: `Let's find out together! Take the **${level <= 7 ? "Discover Me" : level <= 10 ? "Stream Navigator" : "Career Launchpad"}** assessment — there are no right or wrong answers for the interest questions, and it takes about ${level <= 7 ? 12 : level <= 10 ? 25 : 35} minutes. Then I can explain exactly what fits you.`, action: "take_assessment", followups: ["Take the assessment"] };
    const lines = [...(rep.summary || [])];
    if (rep.careers?.length) lines.push("", "**Your top career matches:**", ...rep.careers.slice(0, 5).map((c) => `- ${c.title} — **${c.match}%**${c.why.length ? ` · ${c.why.join(", ")}` : ""}`));
    if (rep.clusters?.length) lines.push("", "**Career families to explore:**", ...rep.clusters.map((c) => `- ${c.title}: ${c.examples.join(", ")}`));
    return { text: lines.join("\n"), followups: follow([rep.careers ? `How do I become a ${plain(rep.careers[0].title).toLowerCase()}?` : "Fun activities for me", rep.streams ? "Which stream should I choose?" : null, "Study tips for exam stress"]) };
  }
  if (/activit|club|hobby|what can i try|fun/i.test(low) && rep?.clusters) {
    return { text: [`Here are activities that match your interests:`, ...rep.clusters.flatMap((c) => c.activities.map((a) => `- ${a} _(${c.title})_`))].join("\n"), followups: ["Explain my report", "Study tips for exam stress"] };
  }
  if (/salary|earn|pay|money|income/i.test(low)) {
    const list = rep?.careers?.slice(0, 5).map((c) => K.careerById(c.id)) || K.CAREERS.filter((c) => c.salary).sort((a, b) => b.salary[1] - a.salary[1]).slice(0, 6);
    return { text: [`Indicative pay in India (lakh ₹ a year — it varies by city, employer and skill):`, ...list.map((c) => `- **${c.title}:** ${c.salary ? `about ₹${c.salary[0]} lakh to start · ₹${c.salary[1]} lakh mid-career · ₹${c.salary[2]} lakh+ senior` : "varies widely"}`), `Money matters, but people who enjoy their work usually grow faster and earn more over time.`].join("\n"), followups: ["Show careers that suit me", "Compare two careers"] };
  }
  if (/compare/i.test(low)) return { text: `Tell me the two careers you'd like to compare — for example: *Doctor vs Engineer* or *CA vs Lawyer*.`, followups: ["Doctor vs Software Engineer", "CA vs Lawyer"] };
  return { text: [`I can help you with:`, `- **Your report** — what your results mean`, `- **Streams** after Grade 10 and **courses** after Grade 12`, `- **Any career** — how to get there, exams, pay and skills`, `- **Entrance exams** and **scholarships**`, `- **Study tips** and **stress** — or just a chat about how you're doing`, `Try asking: *"How do I become a pilot?"* or *"PCM vs Commerce"*.`].join("\n"),
    followups: follow([rep ? "Explain my report" : "Take the assessment", "Show careers that suit me", "Study tips for exam stress"]) };
}
