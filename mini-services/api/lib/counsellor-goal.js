// AI Smart Counsellor v3 — "My Career Goal".
// Turns one chosen career into a grade-by-grade plan from the student's current class to the first job:
// subjects and targets for each year, the Class 10 maths choice, Grade 11 stream and subjects, entrance
// exams with typical timing and eligibility, college years, try-it challenges, a readiness score built from
// the student's real marks and assessment, gaps to close and a short checklist for this month.
// Exam timings and eligibility are typical patterns, flagged for checking on the official website every year.
import * as K from "./counsellor-data.js";

const r0 = (n) => Math.round(n);
export const CHECK_NOTE = "Exam dates, eligibility and cut-offs change every year. Always confirm on the official website before you plan around them.";

/* ---------------------------------------------------------------- exams: typical timing + eligibility */
const EXAM_INFO = [
  [/JEE Main/i, "Two sessions in Class 12: January and April. Registration usually opens around November.", "Physics, Chemistry and Mathematics in Class 12. For NITs, IIITs and other central institutes, 75% in Class 12 (65% SC/ST) or the top 20 percentile of your board."],
  [/JEE Advanced/i, "May–June of Class 12, only for the top JEE Main candidates.", "Qualify JEE Main first. At most two attempts in consecutive years."],
  [/NEET-UG/i, "Early May of Class 12. Registration usually February–March.", "Physics, Chemistry, Biology and English in Class 12 with at least 50% in PCB (40% for reserved categories). Minimum age 17."],
  [/CUET-UG/i, "May–June of Class 12. Registration usually February–March.", "Class 12 in any stream. Each university sets the subjects it needs for each course."],
  [/CLAT/i, "December of Class 12. Registration usually July–November.", "Class 12 in any stream with 45% (40% SC/ST)."],
  [/AILET/i, "December of Class 12.", "Class 12 in any stream (check the National Law University Delhi notice)."],
  [/NID DAT/i, "Prelims around December–January of Class 12, then a studio test.", "Class 12 in any stream."],
  [/UCEED/i, "January of Class 12.", "Class 12 in any stream."],
  [/NIFT/i, "Around February of Class 12, then a situation test or interview.", "Class 12 in any stream."],
  [/NATA|JEE Main Paper 2/i, "NATA runs several attempts, roughly April–July. JEE Main Paper 2 runs with JEE Main.", "Physics, Chemistry and Mathematics in Class 12 with at least 50% (Council of Architecture rules)."],
  [/IPMAT/i, "Around May of Class 12.", "Class 10 and 12 with 60% (55% reserved categories)."],
  [/CA Foundation/i, "Exams held a few times a year. You can register provisionally after Class 10 and sit the exam after Class 12.", "Class 12 in any stream."],
  [/NDA/i, "Twice a year, around April and September. Age 16½–19½.", "Army: Class 12 in any stream. Air Force and Navy: Physics and Mathematics in Class 12."],
  [/NCHM JEE/i, "Around April–May of Class 12.", "Class 12 in any stream, with English as a subject."],
  [/IMU CET/i, "Around May–June of Class 12.", "Physics, Chemistry and Mathematics with 60% and English with 50% in Class 12 (check IMU rules)."],
  [/IISER|IAT/i, "Around June of Class 12.", "Science stream in Class 12 (check IISER rules for cut-offs)."],
  [/ISI/i, "Around May of Class 12.", "Mathematics in Class 12."],
  [/State CETs|State .*CET|MH CET/i, "Usually April–June (varies by state).", "Depends on the state and course."],
  [/IGRUA|cadet|DGCA/i, "Through the year (airline and academy notices).", "Physics and Mathematics in Class 12 and a DGCA Class 2 then Class 1 medical."],
];
export function examInfo(name) {
  const hit = EXAM_INFO.find(([rx]) => rx.test(name));
  return { name, when: hit ? hit[1] : "Check the official website for this year's dates.", eligibility: hit ? hit[2] : null, later: /later|after graduation|\(PG\)|for M\.Tech|GATE|CDS|AFCAT|CTET/i.test(name) };
}

/* ---------------------------------------------------------------- per-field clubs, competitions and try-it challenges */
const FIELD = {
  Technology: { club: "the coding or robotics club", contests: ["CBSE / school coding hackathons", "IOQM (maths olympiad, from Class 8)", "Google Code to Learn or similar student contests"],
    tries: [["Build a tiny app", "Make a quiz or calculator in Scratch or Python (free online editors work).", "A screenshot and the code"], ["Automate a chore", "Write a short program that sorts your class timetable or adds marks.", "What it does and what was hard"], ["Explain AI to a Grade 5 student", "Use one everyday example (photo tagging, maps) and draw how it learns.", "Your one-page explainer"]] },
  Engineering: { club: "the robotics, science or tinkering club", contests: ["NSEJS / science olympiads (HBCSE)", "IOQM (maths olympiad)", "Inter-school science exhibitions"],
    tries: [["Build a working model", "A paper bridge, water filter or simple circuit. Test it and improve it once.", "Photos before and after the improvement"], ["Take something apart", "Open an old toy or torch (with an adult) and label each part's job.", "A labelled sketch"], ["Measure and calculate", "Work out how much water your home uses in a day, then suggest one saving.", "Your calculations"]] },
  "Design & Built Environment": { club: "the art or model-making club", contests: ["Drawing and sketching competitions", "School design or architecture model contests"],
    tries: [["Redesign your classroom", "Draw a floor plan to scale and improve light, storage and movement.", "Your scaled plan"], ["Sketch a building every week", "Ten quick perspective sketches of buildings near you.", "Sketchbook photos"], ["Make a cardboard model", "Model a small house or bus stop that suits your city's weather.", "Model photos and a note on your choices"]] },
  Healthcare: { club: "the science or health and wellness club", contests: ["NSO / science olympiads", "Red Cross / first-aid training", "Health awareness drives"],
    tries: [["Learn first aid", "Complete a basic first-aid or CPR session (school, Red Cross or St John Ambulance).", "Certificate or notes"], ["Body systems poster", "Explain one body system and a common disease linked to it.", "Your poster"], ["Interview a health worker", "Ask a doctor, nurse or pharmacist about their day and training.", "Five questions and answers"]] },
  "Science & Research": { club: "the science or eco club", contests: ["NSEJS / science olympiads (HBCSE)", "INSPIRE-MANAK and science fairs", "National Children's Science Congress"],
    tries: [["Run a fair test", "Pick a question (which soil grows beans fastest?), change one thing, measure, repeat.", "Your table of results and conclusion"], ["Keep a nature or sky journal", "Record observations for four weeks and spot one pattern.", "Journal pages"], ["Read and summarise", "Read one science news article and explain it in five lines.", "Your summary"]] },
  "People & Wellbeing": { club: "the peer-support, community or eco club", contests: ["Community service projects", "Essay and debate competitions on social issues"],
    tries: [["Be a peer buddy", "Help a younger student with reading or a subject for four weeks.", "What you noticed and learnt"], ["Run a kindness project", "Plan a small class project that helps someone and see what changes.", "Plan and outcome"], ["Listen well", "Practise listening without interrupting in three conversations; note how they went.", "Short reflection"]] },
  "Finance & Business": { club: "the commerce, quiz or entrepreneurship club", contests: ["School business fairs", "Financial literacy quizzes (e.g. NISM / RBI quizzes)", "Commerce olympiads"],
    tries: [["Run a mini stall", "Plan costs, price and profit for a stall at the school fair.", "Your budget and what you earned"], ["Track a budget", "Track your pocket money or a family grocery budget for a month.", "Your spreadsheet and one saving idea"], ["Study a company", "Pick a company you use and explain how it makes money.", "One-page company note"]] },
  "Law & Public Service": { club: "the debate or Model UN club", contests: ["Debates and Model UN", "Constitution and civics quizzes", "Essay competitions"],
    tries: [["Argue both sides", "Write the case for and against a school rule.", "Your two-sided argument"], ["Read the news daily", "Follow one national issue for four weeks and summarise each week.", "Weekly summaries"], ["Visit a public office", "Visit a court, panchayat or municipal office (or watch Parliament TV) and note how decisions are made.", "Your notes"]] },
  Education: { club: "the reading-helper or peer tutoring programme", contests: ["Teaching or explaining competitions", "Elocution and storytelling"],
    tries: [["Teach a mini lesson", "Teach a 10-minute topic to younger students with one activity.", "Lesson plan and feedback"], ["Make a learning game", "Design a card or board game that teaches a concept.", "Game rules and photos"], ["Tutor a friend", "Help a classmate with one topic for two weeks.", "What worked"]] },
  "Media & Communication": { club: "the school magazine, media or drama club", contests: ["Essay, poetry and creative writing contests", "Short-film and photography contests", "Debates"],
    tries: [["Report a school event", "Write a 300-word news report with a headline and one photo.", "Your article"], ["Make a 60-second video", "Plan, shoot and edit a short explainer on your phone.", "The video link"], ["Start a blog or newsletter", "Publish four posts on one topic you love.", "Your posts"]] },
  Design: { club: "the art, craft or design club", contests: ["Drawing and painting competitions", "Poster and design contests", "Fashion or craft shows"],
    tries: [["Redesign an everyday object", "Pick a water bottle or school bag. Sketch three better versions.", "Your sketches and notes"], ["Design a poster", "Make a poster for a school event using one font, two colours and a clear message.", "The poster"], ["Keep a sketchbook", "Sketch something every day for three weeks.", "Sketchbook photos"]] },
  Arts: { club: "the music, dance or drama club", contests: ["Inter-school music and dance competitions", "Graded music exams (Trinity, Gandharva and others)"],
    tries: [["Perform once", "Perform at an assembly or family event.", "A recording and what you would change"], ["Practise daily", "Keep a 30-day practice log.", "Your log"], ["Learn the theory", "Learn the basics of rhythm or a raga and explain them.", "Notes"]] },
  "Hospitality & Travel": { club: "the cookery, events or tourism club", contests: ["Cooking and event-management contests", "Tourism and culture quizzes"],
    tries: [["Plan an event", "Plan a class party with a budget, menu and timeline.", "Your plan"], ["Cook for the family", "Cook a full meal, with a shopping list and costs.", "Photos and costs"], ["Make a travel guide", "Make a one-page guide to your city for visitors.", "Your guide"]] },
  "Aviation & Maritime": { club: "the aeromodelling, science or NCC unit", contests: ["NCC (Air Wing / Naval Wing)", "Aeromodelling contests", "Science olympiads"],
    tries: [["Build a glider", "Make a paper or balsa glider and test three wing shapes.", "Flight distances"], ["Read a map", "Plan a route on a map using scale and direction.", "Your route"], ["Stay fit", "Follow a four-week fitness plan (pilots and officers need a medical).", "Your log"]] },
  "Sports & Fitness": { club: "a school sports team", contests: ["District, state and SGFI school games", "Khelo India events"],
    tries: [["Train with a plan", "Set one measurable fitness goal and train for six weeks.", "Your before-and-after numbers"], ["Coach a younger group", "Run three short practice sessions for younger students.", "Session plans"], ["Learn the rules", "Learn the full rules of your sport and referee one game.", "Notes"]] },
  "Skilled Trades": { club: "the tinkering or vocational lab", contests: ["Skill competitions (IndiaSkills from age 16)", "Science exhibitions"],
    tries: [["Fix something", "With an adult, fix a plug, a bicycle or a leaking tap.", "Before and after photos"], ["Build a circuit", "Build a simple series and parallel circuit and compare them.", "Your circuit diagram"], ["Visit a workshop", "Visit a garage, electrician or ITI and note the tools used.", "Your notes"]] },
};
const fieldOf = (c) => FIELD[c.cluster] || FIELD["Science & Research"];
export const triesFor = (c) => fieldOf(c).tries.map(([title, how, evidence], i) => ({ key: `try.${i}`, title, how, evidence }));

/* ---------------------------------------------------------------- helpers */
export const relevantSubjects = (c) => c.subj.map((k) => K.SUBJECTS[k]).filter(Boolean);
/** The student's recent marks in the subject areas this career leans on (academics().key is keyed the same way). */
export function marksFor(c, acad) {
  const out = c.subj.filter((k) => acad?.key?.[k] != null).map((k) => ({ subject: K.SUBJECTS[k], pct: acad.key[k] }));
  if (out.length || !acad?.bySubject?.length) return out;
  return acad.bySubject.filter((s) => (c.acad || []).some((n) => s.subject.toLowerCase().includes(n.toLowerCase())));
}
export const needsMaths = (c) => c.streams[0] === "PCM" || c.subj.includes("maths") || (c.acad || []).includes("Mathematics");
const HARD = /JEE Advanced|NEET-UG|CLAT|NID|UCEED|IISER|ISI|IPMAT|NDA|IIST|AILET/;
export const targetFor = (c) => (c.exams.some((e) => HARD.test(e)) ? 85 : 75);
export function collegeYears(c) {
  const s = c.courses[0] || "";
  const m = /(\d+(?:\.\d)?)\s*years?/i.exec(s);
  if (m) return Number(m[1]);
  if (/B\.Tech|B\.E\b|B\.Des|B\.Pharm|B\.Sc Nursing|B\.Sc \(Hons\) Agriculture/i.test(s)) return 4;
  if (/MBBS/i.test(s)) return 5.5;
  if (/ITI|Diploma/i.test(s)) return 2;
  if (/CPL|licen/i.test(s)) return 2;
  return 3;
}
const fifthPick = (c, fifth = []) => {
  const byId = { psych: [/Psychology/], lawyer: [/Legal/], doctor: [/Biotech|Psychology/], economist: [/Economics|Mathematics/], journalist: [/Mass Media/] };
  const want = [[/comp/, [/Computer Science/, /Informatics|Artificial/]], [/maths/, [/^Mathematics/, /Applied Math/]], [/arts/, [/Fine Arts|Music/, /Mass Media/]], [/sports/, [/Physical/]], [/biz/, [/Economics/, /Entrepreneurship|Financial/]], [/social/, [/Legal|Economics/, /Psychology/]], [/bio/, [/Biotech/, /Psychology/]], [/lang/, [/Mass Media/, /Psychology/]]];
  for (const rx of byId[c.id] || []) { const f = fifth.find((x) => rx.test(x)); if (f) return f; }
  for (const [k, rxs] of want) if (c.subj.some((s) => k.test(s))) for (const rx of rxs) { const f = fifth.find((x) => rx.test(x)); if (f) return f; }
  return fifth[0];
};
function subjectsFor(c, stream) {
  const p = K.CBSE_PLAN([stream]).plans[0];
  if (!p) return null;
  return { stream, name: p.name, core: p.core, fifth: fifthPick(c, p.fifth), options: p.fifth };
}

/* ---------------------------------------------------------------- grade-by-grade stages */
function stages(c, level, ctx) {
  const F = fieldOf(c);
  const subj = relevantSubjects(c);
  const subjTxt = subj.join(" and ") || "your core subjects";
  const target = targetFor(c);
  const exams = c.exams.filter((e) => !examInfo(e).later);
  const main = exams[0] || c.exams[0];
  const sub = ctx.subjects;
  const S = [];
  const A = (key, items) => items.filter(Boolean).map((text, i) => ({ key: `${key}.${i}`, text }));
  if (level <= 7) S.push({ key: "g7", grade: level < 7 ? `Grades ${level}–7` : "Grade 7", title: "Explore and build strong basics", focus: subj,
    actions: A("g7", [`Read about what a ${c.title.toLowerCase()} does and watch one "day in the life" video`, `Keep your ${subjTxt} basics strong: aim for ${target - 10}% or more`, `Join ${F.club}`, `Try one competition: ${F.contests[0]}`]),
    milestone: "Curiosity over pressure: try many things" });
  if (level <= 8) S.push({ key: "g8", grade: "Grade 8", title: "Discover and test the interest", focus: subj,
    actions: A("g8", [`Finish at least one try-it challenge for ${c.title}`, `Score ${target - 5}% or more in ${subjTxt}`, `Talk to or interview someone who works in ${c.cluster.toLowerCase()}`, `Take part in ${F.contests[1] || F.contests[0]}`]),
    milestone: "Take the AI Smart Counsellor assessment this year" });
  if (level <= 9) S.push({ key: "g9", grade: "Grade 9", title: "Build the foundation that Grades 11–12 rely on", focus: subj,
    actions: A("g9", [`Master the Grade 9 chapters in ${subjTxt}: they come back in Grades 11–12 and in ${main}`, `Start learning ${c.skills[0]} with a free beginner course`, `Start an evidence folder: certificates, projects and reflections`, `Try ${F.contests[0]}`]),
    milestone: `Aim for ${target}% in ${subjTxt}` });
  if (level <= 10) S.push({ key: "g10", grade: "Grade 10", title: "Board exams and choosing your stream", focus: subj,
    actions: A("g10", [needsMaths(c) ? "Take Standard Mathematics (041), not Basic (241): Basic limits you to Applied Mathematics in Class 11" : `Choose Standard or Basic Mathematics carefully: Standard keeps more doors open`,
      `Score ${target}% or more in ${subjTxt} in the board exams`, `Decide your stream by January: ${sub ? sub.name : "the stream this career needs"}. Talk it through with your family and counsellor`, `Make a short list of Grade 11 subjects: ${sub ? [...sub.core.slice(1), sub.fifth].filter(Boolean).join(", ") : "see below"}`]),
    milestone: "CBSE Class 10 board exams (February–March) · stream choice" });
  if (level <= 11) S.push({ key: "g11", grade: "Grade 11", title: `Specialise: ${sub ? sub.name : "your stream"}`, focus: sub ? sub.core.slice(1) : subj,
    actions: A("g11", [`Study ${sub ? [...sub.core.slice(1), sub.fifth].filter(Boolean).join(", ") : "your stream subjects"} with steady weekly revision`, `Understand the pattern and syllabus of ${exams.slice(0, 2).join(" and ") || "your entrance exams"} and start regular practice`, `Build a project in ${c.skills[0].toLowerCase()} for your evidence folder`, /design|architect|fashion|animator|ux/i.test(c.id) ? "Build your portfolio: sketches, designs and small projects" : `Do a summer workshop, internship or online course linked to ${c.cluster.toLowerCase()}`]),
    milestone: "Grade 11 marks count for many colleges' internal shortlists" });
  S.push({ key: "g12", grade: "Grade 12", title: "Board exams, entrance exams and applications", focus: sub ? sub.core.slice(1) : subj,
    actions: A("g12", [`Meet the eligibility: ${exams.map((e) => examInfo(e).eligibility).filter(Boolean)[0] || "check the course page for the minimum Class 12 marks"}`, `Register on time for ${exams.slice(0, 3).join(", ") || c.exams[0]}`, `Apply to at least 6 colleges: 2 reach, 2 match, 2 safe`, `Apply for scholarships and keep a Plan B course ready`]),
    milestone: exams.slice(0, 3).map((e) => `${e}: ${examInfo(e).when}`).join(" · ") || "Entrance exams" });
  const yrs = collegeYears(c);
  S.push({ key: "college", grade: "College", title: `${c.courses[0]}`, when: `about ${yrs} years`, focus: c.skills.slice(1, 3),
    actions: A("college", [`Grow your ${c.skills[1].toLowerCase()} and ${c.skills[2].toLowerCase()}`, `Do at least two internships, for example as a ${c.roles[0].toLowerCase()}`, "Build a professional profile and a portfolio of real work", c.exams.find((e) => examInfo(e).later) ? `Plan for ${c.exams.find((e) => examInfo(e).later)} if you want to specialise` : "Pick a specialisation in your final year"]),
    milestone: "Degree and real experience" });
  S.push({ key: "launch", grade: "First role", title: c.roles[0], focus: c.skills,
    actions: A("launch", [`Apply for roles such as ${c.roles.slice(0, 2).join(" or ").toLowerCase()}`, c.salary ? `Typical starting pay about ₹${c.salary[0]} lakh a year, rising to about ₹${c.salary[1]} lakh mid-career (indicative)` : "Earnings grow with your reputation and network", `Keep learning: ${c.skills[3] || c.skills[0]}`]),
    milestone: K.FUTURE[c.id] || `${c.outlook} demand` });
  return S;
}

/* ---------------------------------------------------------------- the goal plan */
export function goalPlan({ career, st, acad, report, done = [], evidence = [] }) {
  const c = typeof career === "string" ? K.careerById(career) : career;
  if (!c) return null;
  const level = st.level;
  const streamFit = report?.streams || [];
  const stream = c.streams[0];
  const subjects = subjectsFor(c, stream);
  const S = stages(c, level, { subjects });
  const target = targetFor(c);
  const rel = relevantSubjects(c);
  const marks = marksFor(c, acad);
  const acadAvg = marks.length ? r0(marks.reduce((a, b) => a + b.pct, 0) / marks.length) : null;
  const match = report?.allCareers?.find((x) => x.id === c.id)?.match ?? null;
  const currentKeys = S.filter((s) => /^g\d+$/.test(s.key)).slice(0, 1).map((s) => s.key);
  const activeActions = S.filter((s) => currentKeys.includes(s.key)).flatMap((s) => s.actions);
  const tries = triesFor(c).map((t) => ({ ...t, done: evidence.some((e) => e.item === t.key), note: evidence.find((e) => e.item === t.key)?.note || "" }));
  const comp = [
    { key: "academics", label: "Marks in the subjects that matter", weight: 0.35, value: acadAvg == null ? null : Math.min(100, r0((acadAvg / target) * 100)), detail: acadAvg == null ? "No exam marks on record yet" : `${acadAvg}% average in ${rel.join(", ")} · target ${target}%` },
    { key: "fit", label: "Interest and aptitude fit", weight: 0.25, value: match, detail: match == null ? "Take the assessment to see your fit" : `${match}% match from your latest assessment` },
    { key: "plan", label: "This year's plan", weight: 0.2, value: activeActions.length ? r0((activeActions.filter((a) => done.includes(a.key)).length / activeActions.length) * 100) : null, detail: `${activeActions.filter((a) => done.includes(a.key)).length} of ${activeActions.length} actions done` },
    { key: "explore", label: "Real-world experience", weight: 0.2, value: r0((tries.filter((t) => t.done).length / tries.length) * 100), detail: `${tries.filter((t) => t.done).length} of ${tries.length} try-it challenges done` },
  ];
  let s = 0, w = 0;
  for (const x of comp) if (x.value != null) { s += x.value * x.weight; w += x.weight; }
  const score = w ? r0(s / w) : 0;
  const status = score >= 75 ? "On track" : score >= 50 ? "Building momentum" : "Getting started";

  const gaps = [];
  for (const m of marks) if (m.pct < target) gaps.push({ kind: "marks", subject: m.subject, now: m.pct, target, text: `${m.subject} is at ${m.pct}%. Aim for ${target}%: ${target - m.pct >= 15 ? "book help from your teacher and practise 30 minutes a day" : "20 minutes of daily practice on weak chapters will close this"}.` });
  if (!marks.length) gaps.push({ kind: "marks", text: `No marks on record yet for ${rel.join(" or ")}. After your next exam, come back to see how close you are to ${target}%.` });
  if (match == null) gaps.push({ kind: "assessment", text: "Take the AI Smart Counsellor assessment to check that this career fits your interests and strengths." });
  else if (match < 60) gaps.push({ kind: "fit", text: `Your fit for ${c.title} is ${match}%. That is fine to explore, but compare it with your top matches before you commit.` });
  if (level >= 9 && level <= 10 && needsMaths(c)) gaps.push({ kind: "decision", text: "This career needs Mathematics in Class 11–12: choose Standard Mathematics in Class 10." });
  if (!tries.some((t) => t.done)) gaps.push({ kind: "experience", text: `Do one try-it challenge to see what ${c.title.toLowerCase()} work actually feels like.` });

  const month = [
    ...activeActions.filter((a) => !done.includes(a.key)).slice(0, 2).map((a) => ({ ...a, from: "plan" })),
    ...gaps.filter((g) => g.kind === "marks" && g.subject).slice(0, 1).map((g) => ({ key: null, text: `Revise one weak chapter of ${g.subject} each week`, from: "gap" })),
    ...tries.filter((t) => !t.done).slice(0, 1).map((t) => ({ key: t.key, text: `Try-it: ${t.title}`, from: "try" })),
  ];
  const pctAll = report?.allCareers ? Object.fromEntries(report.allCareers.map((x) => [x.id, x.match])) : {};
  const planB = K.CAREERS.filter((x) => x.id !== c.id && (x.cluster === c.cluster || x.streams[0] === c.streams[0]))
    .map((x) => ({ x, score: (pctAll[x.id] ?? 50) + (x.cluster === c.cluster ? 10 : 0) + (x.streams[0] === c.streams[0] ? 5 : 0) }))
    .sort((a, b) => b.score - a.score).slice(0, 4)
    .map(({ x }) => ({ id: x.id, title: x.title, cluster: x.cluster, match: pctAll[x.id] ?? null, why: x.cluster === c.cluster ? `Same field: ${x.cluster}` : `Same stream: ${K.STREAMS.find((s) => s.key === x.streams[0])?.short || x.streams[0]}` }));
  const yrs = collegeYears(c);
  return {
    career: { id: c.id, title: c.title, cluster: c.cluster, code: c.code, outlook: c.outlook, ai: c.ai, salary: c.salary, skills: c.skills, roles: c.roles, day: c.day, future: K.FUTURE[c.id] || null },
    student: { grade: st.grade, level },
    yearsToRole: { school: Math.max(0, 12 - level + 1), college: yrs, total: Math.max(0, 12 - level + 1) + yrs },
    stream: { key: stream, name: K.STREAMS.find((s) => s.key === stream)?.name || stream, alternatives: c.streams.slice(1).map((k) => ({ key: k, name: K.STREAMS.find((s) => s.key === k)?.name || k })), fit: streamFit.find((x) => x.key === stream)?.fit ?? null },
    subjects, needsStandardMaths: needsMaths(c), target, relevant: rel, marks,
    exams: c.exams.map(examInfo), courses: c.courses,
    stages: S.map((x) => ({ ...x, actions: x.actions.map((a) => ({ ...a, done: done.includes(a.key) })), current: currentKeys.includes(x.key) })),
    readiness: { score, status, components: comp },
    gaps, month, tries, planB, note: CHECK_NOTE,
  };
}

/* ---------------------------------------------------------------- compare */
export function compareRow(c, level, report, acad) {
  const yrs = collegeYears(c);
  const rel = relevantSubjects(c);
  const marks = marksFor(c, acad);
  const avg = marks.length ? r0(marks.reduce((a, b) => a + b.pct, 0) / marks.length) : null;
  return {
    id: c.id, title: c.title, cluster: c.cluster, code: c.code,
    match: report?.allCareers?.find((x) => x.id === c.id)?.match ?? null,
    stream: K.STREAMS.find((s) => s.key === c.streams[0])?.name || c.streams[0], otherStreams: c.streams.slice(1),
    subjects: rel, target: targetFor(c), yourMarks: avg, standardMaths: needsMaths(c),
    course: c.courses[0], collegeYears: yrs, yearsToRole: Math.max(0, 12 - level + 1) + yrs,
    exams: c.exams.filter((e) => !examInfo(e).later).slice(0, 3), salary: c.salary, outlook: c.outlook, ai: c.ai, skills: c.skills.slice(0, 3), day: c.day, future: K.FUTURE[c.id] || null,
  };
}
