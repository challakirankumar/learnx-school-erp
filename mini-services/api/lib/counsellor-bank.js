// AI Smart Counsellor — the question bank (v2) and the form builder.
//
// How a counsellor's assessment is put together here (modelled on the multi-dimension psychometric
// batteries used in Indian schools: interest + personality + aptitude + emotional intelligence + work
// values + learning style, with a readiness check for seniors):
//   • Every dimension has a bank 2–3× larger than one sitting needs. Each attempt draws items the
//     student has NOT seen before (the oldest-seen are reused only when a bank runs out).
//   • Numerical, series, coding, direction and clock questions are GENERATED from a seed, so a retest
//     never shows the same numbers twice.
//   • Option order and question order are shuffled per attempt; personality items include
//     reverse-worded statements and one attention check, so the report can say how reliable it is.
// The drawn form (with the answer keys) is stored on the attempt; answer keys never leave the server.

/* ------------------------------------------------------------------ helpers */
export function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const int = (r, lo, hi, step = 1) => lo + step * Math.floor(r() * (Math.floor((hi - lo) / step) + 1));
export function shuffle(r, arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const L = (id, dim, text, rev = false) => ({ id, type: "likert", dim, text, ...(rev ? { rev: true } : {}) });
const M = (id, dim, text, options, answer) => ({ id, type: "mcq", dim, text, options, answer });
/** Builds an MCQ from the right answer and distractors, de-duplicated, in shuffled order. */
function mcq(r, id, dim, text, right, wrong) {
  const opts = [String(right)];
  for (const w of wrong) { const s = String(w); if (!opts.includes(s) && opts.length < 4) opts.push(s); }
  let k = 1; while (opts.length < 4) { const s = typeof right === "number" ? String(right + k * 7) : `${right} (${k})`; if (!opts.includes(s)) opts.push(s); k++; }
  const sh = shuffle(r, opts);
  return { id, type: "mcq", dim, text, options: sh, answer: sh.indexOf(String(right)) };
}
const inr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

/* ------------------------------------------------------------------ interests — RIASEC (Holland) */
const occ = (id, dim, job) => L(id, dim, `Working as ${/^[aeiou]/i.test(job) ? "an" : "a"} ${job} sounds interesting to me.`);
const RIASEC_SR = [
  // Realistic — hands-on, tools, machines, outdoors
  L("r1", "R", "I enjoy fixing or building things with my hands."), L("r2", "R", "I like working with tools, machines or electronics."),
  L("r3", "R", "I would enjoy working outdoors — on a site, a farm or in the field."), L("r4", "R", "I like physical tasks, sports or making models."),
  L("r5", "R", "I enjoy putting together furniture or gadgets by following a diagram."), L("r6", "R", "I would enjoy repairing a bicycle, a fan or a phone."),
  L("r7", "R", "I would like to operate machines, drive vehicles or fly drones."), L("r8", "R", "I enjoy building circuits, robots or science-kit projects."),
  L("r9", "R", "I like growing plants or looking after animals hands-on."), L("r10", "R", "I prefer learning by doing rather than by reading about it."),
  occ("r11", "R", "mechanical or automobile engineer"), occ("r12", "R", "pilot"), occ("r13", "R", "electrician or solar technician"),
  occ("r14", "R", "civil engineer on a construction site"), occ("r15", "R", "chef"), occ("r16", "R", "forest officer or wildlife ranger"),
  occ("r17", "R", "army, navy or air force officer"), occ("r18", "R", "robotics technician"),
  // Investigative — curiosity, science, analysis
  L("i1", "I", "I enjoy solving puzzles and tricky problems."), L("i2", "I", "I like doing experiments to find out how things work."),
  L("i3", "I", "I enjoy reading about science, space, medicine or technology."), L("i4", "I", "I like analysing information and finding patterns in it."),
  L("i5", "I", "I keep asking ‘why’ until I really understand something."), L("i6", "I", "I sometimes solve maths problems just for fun."),
  L("i7", "I", "I like researching a topic in depth — online or in the library."), L("i8", "I", "I would enjoy taking part in a science olympiad or quiz."),
  L("i9", "I", "I like figuring out why a machine or a piece of code isn't working."), L("i10", "I", "I enjoy documentaries about nature, the universe or the human body."),
  occ("i11", "I", "research scientist"), occ("i12", "I", "doctor who diagnoses illnesses"), occ("i13", "I", "data scientist"),
  occ("i14", "I", "astronomer or space scientist"), occ("i15", "I", "forensic expert"), occ("i16", "I", "medicine or vaccine researcher"),
  occ("i17", "I", "economist studying how markets work"), occ("i18", "I", "AI engineer"),
  // Artistic — creativity, expression
  L("a1", "A", "I enjoy drawing, painting, designing or photography."), L("a2", "A", "I like writing stories, poems, blogs or scripts."),
  L("a3", "A", "I enjoy music, dance, drama or performing."), L("a4", "A", "I like coming up with original ideas and new ways of doing things."),
  L("a5", "A", "I enjoy decorating a room or designing posters and invitations."), L("a6", "A", "I like making, editing or animating videos."),
  L("a7", "A", "I express my feelings through art, music or writing."), L("a8", "A", "I would enjoy learning or composing music."),
  L("a9", "A", "I like designing clothes, jewellery or products."), L("a10", "A", "I often imagine stories, worlds or characters."),
  occ("a11", "A", "graphic or UX designer"), occ("a12", "A", "architect"), occ("a13", "A", "film director"), occ("a14", "A", "fashion designer"),
  occ("a15", "A", "author or journalist"), occ("a16", "A", "musician or composer"), occ("a17", "A", "animator or game artist"), occ("a18", "A", "interior designer"),
  // Social — helping, teaching, caring
  L("s1", "S", "I enjoy helping friends with their problems."), L("s2", "S", "I like teaching or explaining things to others."),
  L("s3", "S", "I would enjoy caring for people who are unwell or in need."), L("s4", "S", "I like working in a team and making everyone feel included."),
  L("s5", "S", "I would enjoy volunteering for a community cause."), L("s6", "S", "People often come to me when they want to talk."),
  L("s7", "S", "I enjoy helping younger students with their studies."), L("s8", "S", "I would enjoy organising a donation or charity drive."),
  L("s9", "S", "I try to calm things down when friends argue."), L("s10", "S", "I like making new students feel welcome."),
  occ("s11", "S", "teacher"), occ("s12", "S", "nurse"), occ("s13", "S", "psychologist or counsellor"), occ("s14", "S", "social worker"),
  occ("s15", "S", "physiotherapist"), occ("s16", "S", "special educator"), occ("s17", "S", "sports coach"), occ("s18", "S", "public health worker"),
  // Enterprising — leading, persuading, business
  L("e1", "E", "I enjoy leading a group or a project."), L("e2", "E", "I like convincing people to agree with my ideas."),
  L("e3", "E", "I would enjoy starting my own business some day."), L("e4", "E", "I like debates, competitions and taking charge."),
  L("e5", "E", "I enjoy selling things or raising funds for a cause."), L("e6", "E", "I can make quick decisions under pressure."),
  L("e7", "E", "I like organising events and managing a team."), L("e8", "E", "I enjoy negotiating a better deal or price."),
  L("e9", "E", "I enjoy speaking in front of an audience."), L("e10", "E", "I set big goals and push hard to reach them."),
  occ("e11", "E", "entrepreneur"), occ("e12", "E", "lawyer"), occ("e13", "E", "company manager or CEO"), occ("e14", "E", "political or community leader"),
  occ("e15", "E", "marketing manager"), occ("e16", "E", "sales head"), occ("e17", "E", "event manager"), occ("e18", "E", "investment banker"),
  // Conventional — order, numbers, precision
  L("c1", "C", "I like keeping my things and notes well organised."), L("c2", "C", "I enjoy working with numbers, records or accounts."),
  L("c3", "C", "I like following clear steps and rules to get a task done."), L("c4", "C", "I enjoy checking work carefully for mistakes."),
  L("c5", "C", "I enjoy making schedules, timetables or to-do lists."), L("c6", "C", "I like working with spreadsheets, tables and data."),
  L("c7", "C", "I enjoy keeping track of money or a budget."), L("c8", "C", "I like sorting, filing and putting things into categories."),
  L("c9", "C", "I prefer clear instructions to open-ended tasks."), L("c10", "C", "I like doing a task carefully and the same way each time."),
  occ("c11", "C", "chartered accountant"), occ("c12", "C", "bank officer"), occ("c13", "C", "data analyst"), occ("c14", "C", "auditor"),
  occ("c15", "C", "librarian or archivist"), occ("c16", "C", "office administrator"), occ("c17", "C", "actuary"), occ("c18", "C", "tax consultant"),
];
const RIASEC_JR = [
  L("r1", "R", "I love building things with blocks, Lego or craft material."), L("r2", "R", "I like playing outdoor games and sports."), L("r3", "R", "I like taking things apart to see how they work."),
  L("r4", "R", "I like helping to fix things at home."), L("r5", "R", "I enjoy gardening or planting seeds."), L("r6", "R", "I like making models and toys."),
  L("r7", "R", "I would like to drive a train, a ship or a plane one day."), L("r8", "R", "I enjoy cooking or helping in the kitchen."), L("r9", "R", "I like working with my hands more than reading."), L("r10", "R", "I enjoy using tools like scissors, glue guns or screwdrivers."),
  L("i1", "I", "I ask a lot of ‘why’ and ‘how’ questions."), L("i2", "I", "I enjoy science experiments and nature walks."), L("i3", "I", "I like solving puzzles and riddles."),
  L("i4", "I", "I like reading about dinosaurs, planets or the human body."), L("i5", "I", "I enjoy maths games."), L("i6", "I", "I like finding out how animals live."),
  L("i7", "I", "I like collecting things like stones, leaves or stamps and learning about them."), L("i8", "I", "I enjoy quizzes."), L("i9", "I", "I like watching science shows."), L("i10", "I", "I like to test my own ideas to see if they work."),
  L("a1", "A", "I love drawing, colouring or making things look beautiful."), L("a2", "A", "I enjoy singing, dancing or acting."), L("a3", "A", "I like making up my own stories."),
  L("a4", "A", "I like making cards and decorations."), L("a5", "A", "I enjoy playing a musical instrument or making music."), L("a6", "A", "I like dressing up and pretend play."),
  L("a7", "A", "I like taking photos or making videos."), L("a8", "A", "I enjoy writing poems."), L("a9", "A", "I have lots of new ideas."), L("a10", "A", "I like designing my own games."),
  L("s1", "S", "I like helping my classmates."), L("s2", "S", "I feel happy when I look after pets, plants or younger children."), L("s3", "S", "I like working in groups."),
  L("s4", "S", "I like explaining things to my friends."), L("s5", "S", "I notice when someone is sad and try to cheer them up."), L("s6", "S", "I enjoy helping my teacher."),
  L("s7", "S", "I like playing ‘teacher’ or ‘doctor’."), L("s8", "S", "I like making new friends."), L("s9", "S", "I like sharing my things."), L("s10", "S", "I would like to help people when I grow up."),
  L("e1", "E", "I like being the leader in games."), L("e2", "E", "I enjoy speaking in front of my class."), L("e3", "E", "I like planning things, like a class fair or a party."),
  L("e4", "E", "I like being the class monitor."), L("e5", "E", "I enjoy selling things at a school fair."), L("e6", "E", "I like to win competitions."),
  L("e7", "E", "I can convince my friends to play my game."), L("e8", "E", "I like being in charge of a team."), L("e9", "E", "I enjoy debates and elocution."), L("e10", "E", "I like making decisions for my group."),
  L("c1", "C", "I keep my bag and desk neat."), L("c2", "C", "I like making lists, tables and charts."), L("c3", "C", "I like following the rules of a game carefully."),
  L("c4", "C", "I like sorting my books, cards or toys."), L("c5", "C", "I like checking my answers before I hand in my work."), L("c6", "C", "I like counting and keeping score."),
  L("c7", "C", "I write neatly and carefully."), L("c8", "C", "I like having a routine."), L("c9", "C", "I like saving my pocket money and counting it."), L("c10", "C", "I like doing things step by step."),
];

/* ------------------------------------------------------------------ personality — Big Five, teen-adapted */
const BIG5 = [
  L("o1", "O", "I enjoy trying new foods, places or activities."), L("o2", "O", "I have a vivid imagination."), L("o3", "O", "I like thinking about big ideas — space, the future, how society works."),
  L("o4", "O", "I enjoy art, music or poetry that makes me think."), L("o5", "O", "I like learning about different cultures and ways of life."), L("o6", "O", "I like finding new ways to do routine things."),
  L("o7", "O", "I enjoy asking ‘what if…?’ questions."), L("o8", "O", "I get curious about almost any new topic."),
  L("o9", "O", "I prefer things to stay the way they are.", true), L("o10", "O", "I am not very interested in abstract ideas.", true), L("o11", "O", "I rarely notice art or beauty around me.", true), L("o12", "O", "I like to stick to what I already know.", true),
  L("c1", "C", "I finish my homework before I relax."), L("c2", "C", "I plan my week and my study time in advance."), L("c3", "C", "I keep my promises and meet deadlines."),
  L("c4", "C", "I pay attention to details."), L("c5", "C", "I keep working even when a task gets boring."), L("c6", "C", "I prepare for exams well ahead, not at the last minute."),
  L("c7", "C", "I set goals and track my progress."), L("c8", "C", "I keep my things organised."),
  L("c9", "C", "I often leave tasks until the last minute.", true), L("c10", "C", "I often lose or forget my things.", true), L("c11", "C", "I give up when work gets hard.", true), L("c12", "C", "I start many things but finish only a few.", true),
  L("e1", "E", "I feel energised when I am around many people."), L("e2", "E", "I start conversations with new people easily."), L("e3", "E", "I enjoy being the centre of attention."),
  L("e4", "E", "I speak up in class discussions."), L("e5", "E", "I prefer group activities to working alone."), L("e6", "E", "I make friends quickly."),
  L("e7", "E", "I am usually cheerful and full of energy."), L("e8", "E", "I enjoy presenting or performing in front of others."),
  L("e9", "E", "I prefer spending my free time alone.", true), L("e10", "E", "I feel uncomfortable in big groups.", true), L("e11", "E", "I stay quiet when I meet new people.", true), L("e12", "E", "I need quiet time to recharge after being with people.", true),
  L("a1", "A", "I care about other people's feelings."), L("a2", "A", "I like helping without expecting anything back."), L("a3", "A", "I try to avoid arguments and find a middle path."),
  L("a4", "A", "I forgive people quickly."), L("a5", "A", "I am patient with other people's mistakes."), L("a6", "A", "I enjoy cooperating more than competing."),
  L("a7", "A", "I share credit with my teammates."), L("a8", "A", "I trust that most people mean well."),
  L("a9", "A", "I sometimes say hurtful things when I am annoyed.", true), L("a10", "A", "I find it hard to see other people's point of view.", true), L("a11", "A", "I like to win an argument even when I might be wrong.", true), L("a12", "A", "I rarely notice when someone is upset.", true),
  L("s1", "S", "I stay calm under pressure, such as in exams."), L("s2", "S", "I bounce back quickly after a bad day."), L("s3", "S", "I can take criticism without getting too upset."),
  L("s4", "S", "I feel relaxed most of the time."), L("s5", "S", "I stay calm when plans change suddenly."), L("s6", "S", "I can think clearly when things go wrong."),
  L("s7", "S", "I don't worry much about small things."), L("s8", "S", "I feel confident in myself most days."),
  L("s9", "S", "I worry a lot about things that might go wrong.", true), L("s10", "S", "My mood changes quickly.", true), L("s11", "S", "I get very nervous before speaking in front of others.", true), L("s12", "S", "I get stressed easily.", true),
];
const BIG5_JR = [
  L("o1", "O", "I like trying new things."), L("o2", "O", "I love imagining and pretending."), L("o3", "O", "I like learning about other countries."), L("o4", "O", "I like new games more than old ones."), L("o5", "O", "I enjoy art and music."), L("o6", "O", "I only like doing things I already know.", true),
  L("c1", "C", "I finish my homework on time."), L("c2", "C", "I keep my things tidy."), L("c3", "C", "I keep trying even when something is hard."), L("c4", "C", "I plan what I will do."), L("c5", "C", "I check my work."), L("c6", "C", "I often forget my homework.", true),
  L("e1", "E", "I like playing with lots of friends."), L("e2", "E", "I talk to new children easily."), L("e3", "E", "I like performing on stage."), L("e4", "E", "I enjoy group games."), L("e5", "E", "I am full of energy."), L("e6", "E", "I like playing alone more than with others.", true),
  L("a1", "A", "I share with others."), L("a2", "A", "I try to help when someone is sad."), L("a3", "A", "I wait for my turn."), L("a4", "A", "I say sorry when I make a mistake."), L("a5", "A", "I am kind to everyone."), L("a6", "A", "I get angry when I lose a game.", true),
  L("s1", "S", "I stay calm during tests."), L("s2", "S", "I feel better quickly after being upset."), L("s3", "S", "I am brave about trying new things."), L("s4", "S", "I stay calm when I make a mistake."), L("s5", "S", "I feel happy most days."), L("s6", "S", "I worry a lot.", true),
];

/* ------------------------------------------------------------------ emotional intelligence & study skills */
const EQ = [
  L("aw1", "aware", "I can name what I am feeling and why."), L("aw2", "aware", "I know what puts me in a bad mood."), L("aw3", "aware", "I know my strengths and my weak spots."),
  L("aw4", "aware", "I notice when stress is affecting my work."), L("aw5", "aware", "I can tell when I need a break."), L("aw6", "aware", "I understand how my mood affects people around me."),
  L("rg1", "regulate", "I can calm myself down when I am angry."), L("rg2", "regulate", "I think before I react."), L("rg3", "regulate", "I can stay focused even with distractions like my phone."),
  L("rg4", "regulate", "I balance study, rest and fun well."), L("rg5", "regulate", "I stop myself from giving up when I am frustrated."), L("rg6", "regulate", "After low marks, I make a plan instead of feeling hopeless."),
  L("mo1", "motivate", "I work hard even when nobody is checking."), L("mo2", "motivate", "I set targets for myself."), L("mo3", "motivate", "I believe effort makes me better at things."),
  L("mo4", "motivate", "I keep going after a failure."), L("mo5", "motivate", "I look forward to learning new things."), L("mo6", "motivate", "I take the first step without being told."),
  L("em1", "empathy", "I can tell how others feel even if they don't say it."), L("em2", "empathy", "I listen without interrupting."), L("em3", "empathy", "I respect people whose opinions differ from mine."),
  L("em4", "empathy", "I notice when a classmate is left out."), L("em5", "empathy", "I can put myself in someone else's shoes."), L("em6", "empathy", "I try to understand before I judge."),
  L("so1", "social", "I work well in teams."), L("so2", "social", "I can sort out disagreements calmly."), L("so3", "social", "I can share my opinion politely and confidently."),
  L("so4", "social", "I ask for help when I need it."), L("so5", "social", "I encourage others when they are struggling."), L("so6", "social", "I keep good, lasting friendships."),
];

/* ------------------------------------------------------------------ learning style, strengths (juniors) */
const LEARN_SR = [
  L("v1", "V", "Diagrams, charts and videos help me understand faster."), L("v2", "V", "I remember a page by picturing where things were on it."), L("v3", "V", "I make mind maps or colour-coded notes."),
  L("v4", "V", "I prefer a teacher who draws on the board."), L("v5", "V", "I understand directions better from a map than from words."), L("v6", "V", "I like to see an example before I try something."),
  L("au1", "A", "I understand best when someone explains it aloud."), L("au2", "A", "I remember things by repeating them aloud."), L("au3", "A", "Discussing a topic with friends helps me learn it."),
  L("au4", "A", "I enjoy podcasts, audio books or recorded lectures."), L("au5", "A", "I like to talk through a problem to solve it."), L("au6", "A", "I remember what people said better than what I read."),
  L("k1", "K", "I learn best by doing experiments or practical work."), L("k2", "K", "I find it hard to sit still and study for a long time."), L("k3", "K", "I understand a concept once I build or try it myself."),
  L("k4", "K", "I like to move around or use my hands while thinking."), L("k5", "K", "Solving problems helps me more than reading theory."), L("k6", "K", "Field trips and labs are my favourite way to learn."),
];
const LEARN_JR = [
  L("v1", "V", "I remember things better when I see pictures or diagrams."), L("v2", "V", "I like colourful notes and mind maps."), L("v3", "V", "I like watching videos to learn."),
  L("v4", "V", "I remember faces better than names."), L("v5", "V", "I like drawing to explain my ideas."), L("v6", "V", "I like books with lots of pictures."),
  L("au1", "A", "I remember things better when someone explains them aloud."), L("au2", "A", "I like talking about ideas with my friends."), L("au3", "A", "I remember songs and rhymes easily."),
  L("au4", "A", "I like listening to stories."), L("au5", "A", "I read aloud to help me remember."), L("au6", "A", "I like it when the teacher tells us about things."),
  L("k1", "K", "I learn best by doing activities and experiments."), L("k2", "K", "I find it hard to sit still for a long time."), L("k3", "K", "I like building models to learn."),
  L("k4", "K", "I count on my fingers or use objects."), L("k5", "K", "I like learning games where I move around."), L("k6", "K", "I like to touch and try things to understand them."),
];
const INTEL_JR = [
  L("w1", "words", "I love reading books and learning new words."), L("w2", "words", "I enjoy writing stories or diaries."), L("w3", "words", "I like word games and spelling bees."), L("w4", "words", "I can explain things well in words."), L("w5", "words", "I enjoy speaking in English or another language."),
  L("l1", "logic", "I enjoy maths and number games."), L("l2", "logic", "I like solving puzzles step by step."), L("l3", "logic", "I like games like chess or Sudoku."), L("l4", "logic", "I find patterns in numbers easily."), L("l5", "logic", "I like to know the reason behind things."),
  L("sp1", "space", "I can picture things in my head and I enjoy maps and jigsaws."), L("sp2", "space", "I am good at drawing."), L("sp3", "space", "I can find my way around new places."), L("sp4", "space", "I like building with blocks."), L("sp5", "space", "I notice shapes and colours around me."),
  L("b1", "body", "I learn best when I move and use my hands."), L("b2", "body", "I am good at sports or dance."), L("b3", "body", "I am good at crafts and making things."), L("b4", "body", "I like acting things out."), L("b5", "body", "I pick up new physical skills quickly."),
  L("m1", "music", "I easily remember songs and tunes."), L("m2", "music", "I can keep a beat or rhythm."), L("m3", "music", "I often hum or sing while I work."), L("m4", "music", "I notice sounds others miss."), L("m5", "music", "I would like to play an instrument well."),
  L("p1", "people", "I understand how my friends are feeling."), L("p2", "people", "I am good at sorting out fights between friends."), L("p3", "people", "Other children like to play with me."), L("p4", "people", "I like teamwork."), L("p5", "people", "I can make others feel welcome."),
  L("sf1", "self", "I know what I am good at and what I want to get better at."), L("sf2", "self", "I like having some time to think on my own."), L("sf3", "self", "I set little goals for myself."), L("sf4", "self", "I know how I feel and why."), L("sf5", "self", "I learn from my mistakes."),
  L("n1", "nature", "I love animals, plants and being outdoors."), L("n2", "nature", "I like to look after the environment."), L("n3", "nature", "I can name many birds, trees or insects."), L("n4", "nature", "I enjoy visiting zoos, parks or farms."), L("n5", "nature", "I notice changes in weather and seasons."),
];

/* ------------------------------------------------------------------ work values, subjects, readiness */
const VALUE_ITEMS = {
  help: ["Making a real difference to people's lives", "I would choose a job that helps society even if it paid a little less.", "I want my work to make people healthier, safer or happier."],
  create: ["Being creative and coming up with original ideas", "I would like a job where I can design or invent new things.", "Expressing myself through my work matters to me."],
  money: ["Earning a high income", "I would choose a well-paid job even if it were stressful.", "Being able to afford a comfortable life matters a lot to me."],
  secure: ["Having a stable and secure job", "I prefer a steady job to a risky one with bigger rewards.", "Knowing my job is safe for the long term matters to me."],
  lead: ["Leading people and making important decisions", "I would like to be in charge of a team or an organisation one day.", "Having influence over how things are done matters to me."],
  freedom: ["Freedom to work my own way and set my own hours", "I would like to be my own boss.", "I want a job where nobody tells me exactly what to do."],
  discover: ["Learning and discovering new things all the time", "I would enjoy a job where I keep studying and researching.", "Solving problems nobody has solved before excites me."],
  adventure: ["Variety, travel and adventure", "I would like a job that takes me to new places.", "A different kind of day every day sounds great to me."],
};
const VALUES_BANK = Object.entries(VALUE_ITEMS).flatMap(([k, arr]) => arr.map((t, i) => L(`val_${k}${i + 1}`, k, i === 0 ? `${t} is important to me in a future career.` : t)));
const SUBJECT_NAMES = { maths: "Mathematics", physci: "Physics & Chemistry", bio: "Biology", comp: "Computers & coding", lang: "English & languages", social: "History, Geography & Civics", biz: "Business & Economics", arts: "Art, Design & Music", sports: "Sports & PE" };
const SUBJECT_TPL = ["I enjoy {s} and would happily study more of it.", "I look forward to {s} lessons.", "I would choose {s} even if it were optional."];
const SUBJECTS_BANK = Object.entries(SUBJECT_NAMES).flatMap(([k, n]) => SUBJECT_TPL.map((t, i) => L(`sub_${k}${i + 1}`, k, t.replace("{s}", n))));
const READY_ITEMS = {
  self: ["I know which kinds of careers suit me.", "I can explain my strengths and interests to someone else.", "I know what I want from a future job."],
  options: ["I know which courses and colleges lead to the career I want.", "I have compared at least two career options in detail.", "I know the difference between the main degree courses in my area of interest."],
  exams: ["I know which entrance exams I will need to take, and when.", "I know the syllabus and pattern of my main entrance exam.", "I have started preparing for my entrance exam."],
  family: ["I have talked to my family about my plans.", "My family and I broadly agree about my career direction.", "I can discuss disagreements about my career calmly at home."],
  experience: ["I have done a project, internship or activity related to my interests.", "I have spoken to someone who works in a career I like.", "I have tried an online course or workshop in an area I like."],
  plan: ["I have a clear plan for the next 12 months.", "I have a back-up plan if my first choice does not work out.", "I know the application deadlines I must meet this year."],
};
const READY_BANK = Object.entries(READY_ITEMS).flatMap(([k, arr]) => arr.map((t, i) => L(`rd_${k}${i + 1}`, k, t)));

/* ------------------------------------------------------------------ aptitude — fixed items */
const VERBAL = [
  M("v1", "verb", "Choose the word closest in meaning to ‘abundant’.", ["Scarce", "Plentiful", "Tiny", "Quiet"], 1),
  M("v2", "verb", "Book is to reading as fork is to …", ["Drawing", "Writing", "Eating", "Stirring"], 2),
  M("v3", "verb", "Choose the opposite of ‘ancient’.", ["Old", "Modern", "Historic", "Antique"], 1),
  M("v4", "verb", "Which word is spelt correctly?", ["Neccessary", "Necessary", "Necesary", "Neccesary"], 1),
  M("v5", "verb", "‘Meticulous’ most nearly means:", ["Careless", "Very careful", "Quick", "Generous"], 1),
  M("v6", "verb", "Doctor : Hospital :: Teacher : ?", ["Student", "School", "Book", "Lesson"], 1),
  M("v7", "verb", "Which sentence is grammatically correct?", ["Neither of the boys have finished.", "Neither of the boys has finished.", "Neither of the boy has finished.", "Neither of the boys are finished."], 1),
  M("v8", "verb", "Choose the opposite of ‘transparent’.", ["Clear", "Opaque", "Visible", "Glassy"], 1),
  M("v9", "verb", "Choose the word closest in meaning to ‘reluctant’.", ["Eager", "Unwilling", "Quick", "Proud"], 1),
  M("v10", "verb", "Choose the opposite of ‘expand’.", ["Grow", "Stretch", "Contract", "Enlarge"], 2),
  M("v11", "verb", "Painter : Brush :: Writer : ?", ["Pen", "Book", "Story", "Reader"], 0),
  M("v12", "verb", "Which word does NOT belong with the others?", ["Brave", "Courageous", "Fearless", "Timid"], 3),
  M("v13", "verb", "She was so ___ that she finished the whole project in a day.", ["lazy", "diligent", "careless", "sleepy"], 1),
  M("v14", "verb", "‘Benevolent’ means:", ["Kind and generous", "Cruel", "Lucky", "Very busy"], 0),
  M("v15", "verb", "Which sentence is punctuated correctly?", ["Its raining, so take you're umbrella.", "It's raining, so take your umbrella.", "Its' raining so take your umbrella.", "It's raining so, take your umbrella."], 1),
  M("v16", "verb", "Choose the word closest in meaning to ‘commence’.", ["Begin", "Finish", "Delay", "Cancel"], 0),
  M("v17", "verb", "Choose the opposite of ‘scarce’.", ["Rare", "Plentiful", "Little", "Few"], 1),
  M("v18", "verb", "The scientist's ___ led her to a new discovery.", ["boredom", "curiosity", "laziness", "silence"], 1),
];
const LOGIC = [
  M("l1", "logic", "All Bloops are Razzies and all Razzies are Lazzies. Which must be true?", ["All Bloops are Lazzies", "All Lazzies are Bloops", "No Bloops are Lazzies", "Some Razzies are not Lazzies"], 0),
  M("l2", "logic", "Riya is taller than Aman. Aman is taller than Kabir. Who is the shortest?", ["Riya", "Aman", "Kabir", "Cannot tell"], 2),
  M("l3", "logic", "Some engineers are artists, and all artists are musicians. Which must be true?", ["Some engineers are musicians", "All musicians are engineers", "All engineers are musicians", "No engineer is a musician"], 0),
  M("l4", "logic", "Five friends sit in a row. D is left of A, A is left of B, C is right of B, and E sits at the right end. Who sits in the middle?", ["A", "B", "C", "D"], 1),
  M("l5", "logic", "‘Only students who submit the project can sit the exam.’ Arjun sat the exam. What follows?", ["Arjun submitted the project", "Arjun did not submit the project", "Arjun passed the exam", "Nothing can be concluded"], 0),
  M("l6", "logic", "All roses are flowers. Some flowers fade quickly. Which must be true?", ["Some roses fade quickly", "All roses fade quickly", "No rose fades quickly", "None of these must be true"], 3),
  M("l7", "logic", "Every player in the school team is over 15. Rahul is 14. What follows?", ["Rahul is in the team", "Rahul is not in the team", "Rahul will join next year", "Nothing can be said"], 1),
  M("l8", "logic", "A is B's brother. C is A's mother. How is C related to B?", ["Sister", "Aunt", "Mother", "Grandmother"], 2),
  M("l9", "logic", "In a row of 20 students, Asha is 6th from the left. What is her position from the right?", ["14th", "15th", "16th", "13th"], 1),
  M("l10", "logic", "Pointing to a boy, Neha says, ‘He is the son of my father's only son.’ Neha has no brothers. The boy is Neha's:", ["Brother", "Cousin", "Nephew", "Son"], 2),
];
const SPACE = [
  M("s1", "space", "A cube painted on every face is cut into 27 equal small cubes. How many small cubes have paint on exactly three faces?", ["8", "6", "12", "4"], 0),
  M("s2", "space", "The same painted cube is cut into 27 small cubes. How many have no paint at all?", ["1", "0", "3", "6"], 0),
  M("s3", "space", "The same painted cube is cut into 27 small cubes. How many have paint on exactly two faces?", ["8", "6", "12", "24"], 2),
  M("s4", "space", "A square has both of its diagonals drawn. How many triangles can you count in the figure?", ["4", "6", "8", "10"], 2),
  M("s5", "space", "On a dice-like cube, face 1 is opposite 6 and face 2 is opposite 5. Face 3 is opposite:", ["1", "4", "5", "6"], 1),
  M("s6", "space", "How many edges does a cube have?", ["6", "8", "12", "16"], 2),
  M("s7", "space", "A sheet of paper is folded in half twice and one hole is punched through all layers. How many holes are there when it is unfolded?", ["1", "2", "4", "8"], 2),
  M("s8", "space", "How many faces does a triangular prism have?", ["3", "4", "5", "6"], 2),
  M("s9", "space", "Which capital letter looks exactly the same when turned upside down (rotated 180°)?", ["N", "P", "R", "F"], 0),
  M("s10", "space", "A cylinder seen from directly above looks like a:", ["Rectangle", "Circle", "Triangle", "Square"], 1),
  M("s11", "space", "How many squares of all sizes are there in a 3 × 3 grid?", ["9", "10", "13", "14"], 3),
  M("s12", "space", "Which word looks the same in a vertical mirror placed beside it?", ["MOM", "DAD", "PAN", "SUN"], 0),
];
const MECH = [
  M("m1", "mech", "Two gears are meshed together. If the left gear turns clockwise, the right gear turns:", ["Clockwise", "Anticlockwise", "It does not move", "Both ways"], 1),
  M("m2", "mech", "With a lever, which arrangement lifts a load with the least effort?", ["Load close to the pivot, effort far from it", "Load far from the pivot, effort close to it", "Load and effort at the same distance", "It makes no difference"], 0),
  M("m3", "mech", "A ball is thrown straight up. At its highest point, its speed is:", ["At its maximum", "Zero", "Equal to the throwing speed", "Half the throwing speed"], 1),
  M("m4", "mech", "Water flows from a wide pipe into a narrow pipe. In the narrow part, the water moves:", ["Faster", "Slower", "At the same speed", "It stops"], 0),
  M("m5", "mech", "Which needs less effort to lift a heavy load?", ["A single fixed pulley", "A movable pulley", "Both need the same effort", "Neither helps"], 1),
  M("m6", "mech", "A heavy ball and a light ball of the same size are dropped together from the same height (ignore air). They land:", ["Heavy one first", "Light one first", "At the same time", "It depends on colour"], 2),
  M("m7", "mech", "Why is a door easier to push open near the handle than near the hinges?", ["The handle is smoother", "A force further from the hinge has more turning effect", "The door is lighter there", "Air pushes the door"], 1),
  M("m8", "mech", "Ice floats on water because ice is:", ["Heavier than water", "Less dense than water", "Colder than water", "Made of air"], 1),
  M("m9", "mech", "Which of these conducts electricity best?", ["Rubber", "Wood", "Copper", "Plastic"], 2),
  M("m10", "mech", "On a see-saw, a 30 kg child sits 2 m from the centre. Where must a 60 kg adult sit on the other side to balance?", ["0.5 m", "1 m", "2 m", "4 m"], 1),
  M("m11", "mech", "A large gear drives a small gear. Compared with the large gear, the small gear turns:", ["Faster", "Slower", "At the same speed", "Backwards and forwards"], 0),
  M("m12", "mech", "Pushing a box is harder on a rough floor than a smooth one because of:", ["Gravity", "Friction", "Magnetism", "Air pressure"], 1),
  M("m13", "mech", "A nail has a sharp point so that it:", ["Looks better", "Puts more pressure on a small area", "Is lighter", "Does not rust"], 1),
  M("m14", "mech", "We see lightning before we hear thunder because:", ["Light travels faster than sound", "Sound travels faster than light", "Thunder happens later", "Our eyes are closer to the sky"], 0),
  M("m15", "mech", "If a car's speed doubles, its braking distance becomes roughly:", ["The same", "Double", "Four times", "Half"], 2),
];
const VERBAL_JR = [
  M("v1", "verb", "Which word means the same as ‘happy’?", ["Sad", "Joyful", "Angry", "Tired"], 1),
  M("v2", "verb", "Bird is to fly as fish is to …", ["Walk", "Swim", "Jump", "Run"], 1),
  M("v3", "verb", "What is the opposite of ‘early’?", ["Late", "Soon", "First", "Quick"], 0),
  M("v4", "verb", "Pen is to write as knife is to …", ["Eat", "Cut", "Cook", "Draw"], 1),
  M("v5", "verb", "Which word is spelt correctly?", ["Beutiful", "Beautiful", "Beautyful", "Beatiful"], 1),
  M("v6", "verb", "What is the plural of ‘child’?", ["Childs", "Children", "Childes", "Childrens"], 1),
  M("v7", "verb", "Which word rhymes with ‘cat’?", ["Cut", "Hat", "Cot", "Kit"], 1),
  M("v8", "verb", "What is the opposite of ‘heavy’?", ["Big", "Strong", "Light", "Full"], 2),
  M("v9", "verb", "Which word means the same as ‘big’?", ["Huge", "Tiny", "Thin", "Short"], 0),
];
const LOGIC_JR = [
  M("l1", "logic", "Which is the odd one out?", ["Apple", "Mango", "Carrot", "Banana"], 2),
  M("l2", "logic", "Tom is older than Sam. Sam is older than Raj. Who is the youngest?", ["Tom", "Sam", "Raj", "Cannot tell"], 2),
  M("l3", "logic", "All cats have tails. Kitty is a cat. So:", ["Kitty has a tail", "Kitty is a dog", "Kitty has no tail", "We cannot tell"], 0),
  M("l4", "logic", "Which does not belong?", ["Circle", "Square", "Triangle", "Cube"], 3),
  M("l5", "logic", "Monday, Wednesday, Friday, … which day comes next?", ["Saturday", "Sunday", "Thursday", "Tuesday"], 1),
  M("l6", "logic", "Which does not belong?", ["Car", "Bus", "Boat", "Train"], 2),
];
const SPACE_JR = [
  M("s1", "space", "How many sides does a hexagon have?", ["5", "6", "7", "8"], 1),
  M("s2", "space", "If you flip the letter ‘b’ upside down (top to bottom), it looks like:", ["p", "d", "q", "b"], 0),
  M("s3", "space", "How many corners does a rectangle have?", ["3", "4", "5", "6"], 1),
  M("s4", "space", "Which shape has no corners?", ["Square", "Triangle", "Circle", "Star"], 2),
  M("s5", "space", "How many faces does a cube have?", ["4", "6", "8", "12"], 1),
  M("s6", "space", "You fold a square paper in half once and cut a small hole. How many holes are there when you open it?", ["1", "2", "3", "4"], 1),
];

/* ------------------------------------------------------------------ aptitude — generated items (never repeat) */
const DIRS = ["North", "East", "South", "West"];
const WORDS = ["CAT", "DOG", "SUN", "BOOK", "MILK", "TREE", "FISH", "LAMP", "RAIN", "STAR", "GOLD", "KITE", "MOON", "BELL", "DESK", "ROSE"];
const shift = (w, k) => w.split("").map((ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + k + 26) % 26) + 65)).join("");
const GEN = {
  num: [
    (r, id) => { const p = int(r, 400, 2400, 40); const d = pick(r, [10, 15, 20, 25, 30, 40]); const ans = p - (p * d) / 100; return mcq(r, id, "num", `A bag costs ${inr(p)} and is sold at ${d}% off. What is the sale price?`, inr(ans), [inr((p * d) / 100), inr(ans + 40), inr(p - d)]); },
    (r, id) => { const u = int(r, 6, 45); const n = int(r, 3, 6); let m = int(r, 4, 11); if (m === n) m++; return mcq(r, id, "num", `If ${n} notebooks cost ${inr(n * u)}, how much do ${m} notebooks cost?`, inr(m * u), [inr(m * u + u), inr(m * u - u), inr(n * u + m)]); },
    (r, id) => { const v = int(r, 40, 90, 5); const t1 = int(r, 2, 4); let t2 = int(r, 3, 7); if (t2 === t1) t2++; return mcq(r, id, "num", `A bus travels ${v * t1} km in ${t1} hours. At the same speed, how far does it travel in ${t2} hours?`, `${v * t2} km`, [`${v * t2 + v} km`, `${v * t2 - v} km`, `${v * t1 + t2 * 10} km`]); },
    (r, id) => { const a = int(r, 12, 30); let x; do { x = int(r, a - 8, a + 14); } while ((5 * a - x) % 4 !== 0); const ans = (5 * a - x) / 4; return mcq(r, id, "num", `The average of 5 numbers is ${a}. If the number ${x} is removed, what is the average of the remaining four?`, ans, [ans + 1, ans - 1, a]); },
    (r, id) => { const s = int(r, 2, 6); const k = pick(r, [2, 3]); const seq = [s, s * k, s * k * k, s * k ** 3]; return mcq(r, id, "num", `What comes next: ${seq.join(", ")}, …`, s * k ** 4, [s * k ** 3 + s * k, s * k ** 4 + k, s * k ** 3 * (k + 1) - 1]); },
    (r, id) => { const s = int(r, 1, 5); const seq = [0, 1, 2, 3, 4].map((n) => s + n * (n + 1)); return mcq(r, id, "num", `What comes next: ${seq.slice(0, 5).join(", ")}, …`, s + 30, [s + 28, s + 32, s + 26]); },
    (r, id) => { const P = int(r, 2000, 12000, 1000); const rt = int(r, 5, 12); const t = int(r, 2, 5); const ans = (P * rt * t) / 100; return mcq(r, id, "num", `${inr(P)} is invested at ${rt}% simple interest per year. How much interest does it earn in ${t} years?`, inr(ans), [inr((P * rt) / 100), inr(ans + (P * rt) / 100), inr(ans - 100)]); },
    (r, id) => { const c = int(r, 200, 1200, 100); const p = int(r, 10, 50, 5); const sp = c + (c * p) / 100; return mcq(r, id, "num", `A shopkeeper buys a toy for ${inr(c)} and sells it at a ${p}% profit. What is the selling price?`, inr(sp), [inr((c * p) / 100), inr(sp + 50), inr(c + p)]); },
    (r, id) => { const a = int(r, 2, 5); let b = int(r, 2, 7); if (b === a) b++; const k = int(r, 20, 120, 10); const N = (a + b) * k; return mcq(r, id, "num", `${inr(N)} is shared between Anu and Ben in the ratio ${a} : ${b}. How much does Ben get?`, inr(b * k), [inr(a * k), inr(N / 2), inr(b * k + k)]); },
    (r, id) => { const x = pick(r, [10, 20, 30]); const net = (x * x) / 100; return mcq(r, id, "num", `A price rises by ${x}% and then falls by ${x}%. Compared with the original price, the final price is:`, `${net}% lower`, ["The same", `${net}% higher`, `${x / 10}% lower`]); },
  ],
  logic: [
    (r, id) => { const k = pick(r, [1, 2, 3]); const [w1, w2] = shuffle(r, WORDS).slice(0, 2); return mcq(r, id, "logic", `In a code, ${w1} is written as ${shift(w1, k)}. How is ${w2} written in the same code?`, shift(w2, k), [shift(w2, k + 1), shift(w2, -k), shift(w2, k).split("").reverse().join("")]); },
    (r, id) => { const s = int(r, 2, 6); const seq = [1, 2, 3, 4, 5].map((n) => (n + s) ** 2); return mcq(r, id, "logic", `Find the next number: ${seq.slice(0, 4).join(", ")}, …`, seq[4], [seq[4] + 1, seq[3] + (seq[3] - seq[2]), seq[4] - 2]); },
    (r, id) => { const a = int(r, 2, 9), b = int(r, 20, 40); const seq = [a, b, a + 3, b - 2, a + 6, b - 4]; return mcq(r, id, "logic", `Two patterns are mixed together. What comes next: ${seq.join(", ")}, …`, a + 9, [b - 6, a + 8, b - 5]); },
    (r, id) => { const m = pick(r, [3, 4, 6, 7, 9]); const vals = shuffle(r, [2, 3, 4, 5, 6, 7, 8]).slice(0, 3).map((n) => n * m); let odd; do { odd = int(r, m * 2, m * 9); } while (odd % m === 0); return mcq(r, id, "logic", `Which number is the odd one out?`, odd, vals); },
  ],
  space: [
    (r, id) => {
      const start = int(r, 0, 3); const turns = Array.from({ length: int(r, 2, 4) }, () => pick(r, ["left", "right", "right", "left", "around"]));
      let d = start; for (const t of turns) d = (d + (t === "left" ? 3 : t === "right" ? 1 : 2)) % 4;
      const said = turns.map((t) => (t === "around" ? "turn around" : `turn ${t}`)).join(", then ");
      return mcq(r, id, "space", `You are facing ${DIRS[start]}. You ${said}. Which way are you facing now?`, DIRS[d], DIRS.filter((_, i) => i !== d));
    },
    (r, id) => { const h = int(r, 1, 11); const half = r() < 0.4; const hand = half ? 30 * h + 15 : 30 * h; const m = half ? 180 : 0; let ang = Math.abs(hand - m); if (ang > 180) ang = 360 - ang; return mcq(r, id, "space", `What is the smaller angle between the hour and minute hands of a clock at ${h}:${half ? "30" : "00"}?`, `${ang}°`, [`${(ang + 30) % 360}°`, `${Math.abs(ang - 15)}°`, `${360 - ang}°`]); },
  ],
  num_jr: [
    (r, id) => { const b = int(r, 3, 6), a = int(r, 3, 9); return mcq(r, id, "num", `Meena has ${b} bags with ${a} apples in each. How many apples does she have?`, a * b, [a + b, a * b + a, a * b - b]); },
    (r, id) => { const have = int(r, 50, 200, 10); const cost = int(r, 12, have - 10); return mcq(r, id, "num", `You have ${inr(have)} and buy a book for ${inr(cost)}. How much money is left?`, inr(have - cost), [inr(have - cost + 10), inr(have + cost), inr(have - cost - 5)]); },
    (r, id) => { const s = int(r, 2, 9), k = int(r, 2, 6); const seq = [0, 1, 2, 3].map((n) => s + n * k); return mcq(r, id, "num", `What comes next: ${seq.join(", ")}, …`, s + 4 * k, [s + 4 * k + 1, s + 3 * k + 1, s + 5 * k]); },
    (r, id) => { const n = int(r, 4, 20) * 2; return mcq(r, id, "num", `Half of ${n} is:`, n / 2, [n / 2 + 1, n * 2, n - 2]); },
    (r, id) => { const p = int(r, 12, 36); const g = pick(r, [3, 4]); const t = p * g; return mcq(r, id, "num", `${t} sweets are shared equally among ${g} friends. How many does each friend get?`, p, [p + g, p - 1, t - g]); },
  ],
};
function generated(r, kind, n, prefix, tag) {
  const out = [];
  const fns = shuffle(r, GEN[kind]);
  for (let i = 0; i < n; i++) out.push(fns[i % fns.length](r, `g_${kind}${i}_${tag}`));
  return out;
}

/* ------------------------------------------------------------------ attention check */
const CHECK = (scale) => ({ id: "chk1", type: "likert", dim: "_check", expect: 4, text: `To show you are reading carefully, please choose “${scale[3]}” for this sentence.` });

/* ------------------------------------------------------------------ form specs per band */
const SC_SR = ["Strongly disagree", "Disagree", "Not sure", "Agree", "Strongly agree"];
const SC_JR = ["Not like me", "A little like me", "Sometimes", "Quite like me", "Very much like me"];
const SC_VAL = ["Not important", "Slightly important", "Somewhat important", "Very important", "Extremely important"];
const SC_SUB = ["Dislike it", "Not really", "It's okay", "Like it", "Love it"];

/** Each section: draw `per` items per dimension from `bank` (unseen first), plus fixed/generated aptitude. */
const SPECS = {
  explorer: [
    { key: "interests", title: "What I enjoy", intro: "There are no right or wrong answers. Pick how much each sentence sounds like you.", scale: SC_JR, bank: RIASEC_JR, per: 4 },
    { key: "strengths", title: "What I'm good at", intro: "Think about yourself at school and at home.", scale: SC_JR, bank: INTEL_JR, per: 2 },
    { key: "style", title: "How I work and play", intro: "Pick how much each sentence sounds like you.", scale: SC_JR, bank: BIG5_JR, per: 2, check: true },
    { key: "learning", title: "How I learn best", intro: "Think about the way you remember things.", scale: SC_JR, bank: LEARN_JR, per: 2 },
    { key: "puzzles", title: "Brain teasers", intro: "Fun puzzles — take your time and choose one answer.", scale: null, mcq: [["num_jr", 3, "gen"], [VERBAL_JR, 3], [LOGIC_JR, 2], [SPACE_JR, 2]] },
  ],
  navigator: [
    { key: "interests", title: "Interests", intro: "How much do you agree with each sentence? Go with your first instinct.", scale: SC_SR, bank: RIASEC_SR, per: 6 },
    { key: "personality", title: "Personality", intro: "Describe yourself as you really are now, not as you wish to be.", scale: SC_SR, bank: BIG5, per: 4, check: true },
    { key: "aptitude", title: "Aptitude", intro: "Reasoning questions in five areas. Choose the best answer — it's fine to skip one you can't solve.", scale: null, mcq: [["num", 5, "gen"], [VERBAL, 5], [LOGIC, 2], ["logic", 3, "gen"], [SPACE, 3], ["space", 2, "gen"], [MECH, 5]] },
    { key: "eq", title: "Emotions & study habits", intro: "How true is each sentence for you most of the time?", scale: SC_SR, bank: EQ, per: 2 },
    { key: "values", title: "Work values", intro: "How important is each of these to you in a future career? Some are statements to agree or disagree with.", scale: SC_VAL, bank: VALUES_BANK, per: 1, scaleFor: (q) => (/is important to me/.test(q.text) ? SC_VAL : SC_SR) },
    { key: "subjects", title: "Subjects", intro: "How much do you enjoy each subject area — regardless of your marks?", scale: SC_SUB, bank: SUBJECTS_BANK, per: 1 },
    { key: "learning", title: "How I learn", intro: "Think about how you study best.", scale: SC_SR, bank: LEARN_SR, per: 2 },
  ],
  launchpad: [
    { key: "interests", title: "Interests", intro: "How much do you agree with each sentence? Go with your first instinct.", scale: SC_SR, bank: RIASEC_SR, per: 6 },
    { key: "personality", title: "Personality", intro: "Describe yourself as you really are now, not as you wish to be.", scale: SC_SR, bank: BIG5, per: 4, check: true },
    { key: "aptitude", title: "Aptitude", intro: "Reasoning questions in five areas. Choose the best answer.", scale: null, mcq: [["num", 6, "gen"], [VERBAL, 6], [LOGIC, 3], ["logic", 3, "gen"], [SPACE, 4], ["space", 2, "gen"], [MECH, 6]] },
    { key: "eq", title: "Emotions & study habits", intro: "How true is each sentence for you most of the time?", scale: SC_SR, bank: EQ, per: 2 },
    { key: "values", title: "Work values", intro: "How important is each of these to you in a career? Some are statements to agree or disagree with.", scale: SC_VAL, bank: VALUES_BANK, per: 1, scaleFor: (q) => (/is important to me/.test(q.text) ? SC_VAL : SC_SR) },
    { key: "subjects", title: "Subjects", intro: "How much do you enjoy each subject area — regardless of your marks?", scale: SC_SUB, bank: SUBJECTS_BANK, per: 1 },
    { key: "learning", title: "How I learn", intro: "Think about how you study best.", scale: SC_SR, bank: LEARN_SR, per: 2 },
    { key: "readiness", title: "Career readiness", intro: "Be honest — this shows where your counsellor can help most.", scale: SC_SR, bank: READY_BANK, per: 1 },
  ],
};

/** Draws `per` items for every dimension in `bank`, preferring items not in `seen` (Map id→lastSeenOrder). */
function drawLikert(r, bank, per, section, seen) {
  const byDim = {};
  for (const q of bank) (byDim[q.dim] = byDim[q.dim] || []).push(q);
  const out = [];
  for (const list of Object.values(byDim)) {
    const fresh = shuffle(r, list.filter((q) => !seen.has(`${section}.${q.id}`)));
    const old = list.filter((q) => seen.has(`${section}.${q.id}`)).sort((a, b) => seen.get(`${section}.${a.id}`) - seen.get(`${section}.${b.id}`));
    out.push(...[...fresh, ...old].slice(0, per));
  }
  return out;
}
function drawFixed(r, bank, n, section, seen) {
  const fresh = shuffle(r, bank.filter((q) => !seen.has(`${section}.${q.id}`)));
  const old = bank.filter((q) => seen.has(`${section}.${q.id}`)).sort((a, b) => seen.get(`${section}.${a.id}`) - seen.get(`${section}.${b.id}`));
  return [...fresh, ...old].slice(0, n).map((q) => { const opts = shuffle(r, q.options.map((o, i) => ({ o, i }))); return { ...q, options: opts.map((x) => x.o), answer: opts.findIndex((x) => x.i === q.answer) }; });
}
/** Interleaves dimensions so a section never shows the same theme many times in a row. */
function interleave(r, qs) {
  const by = {}; for (const q of shuffle(r, qs)) (by[q.dim] = by[q.dim] || []).push(q);
  const lists = shuffle(r, Object.values(by)); const out = [];
  while (lists.some((l) => l.length)) for (const l of lists) if (l.length) out.push(l.shift());
  return out;
}

/**
 * buildForm(bandKey, { seen: Map<"section.id", order>, seed }) → sections with answer keys (server side only).
 */
export function buildForm(bandKey, { seen = new Map(), seed = Date.now() } = {}) {
  const r = rng(seed);
  return SPECS[bandKey].map((sp) => {
    let qs;
    if (sp.mcq) {
      qs = [];
      for (const [src, n, gen] of sp.mcq) qs.push(...(gen ? generated(r, src, n, sp.key, (seed >>> 0).toString(36)) : drawFixed(r, src, n, sp.key, seen)));
      qs = interleave(r, qs);
    } else {
      qs = interleave(r, drawLikert(r, sp.bank, sp.per, sp.key, seen));
      if (sp.check) qs.splice(Math.floor(qs.length / 2), 0, CHECK(sp.scale));
    }
    return { key: sp.key, title: sp.title, intro: sp.intro, scale: sp.scale, questions: qs.map((q) => (sp.scaleFor ? { ...q, scale: sp.scaleFor(q) } : q)) };
  });
}
export const formSize = (bandKey) => SPECS[bandKey].reduce((n, sp) => n + (sp.mcq ? sp.mcq.reduce((m, x) => m + x[1], 0) : new Set(sp.bank.map((q) => q.dim)).size * sp.per + (sp.check ? 1 : 0)), 0);
export const bankSize = () => ({
  interests: RIASEC_SR.length + RIASEC_JR.length, personality: BIG5.length + BIG5_JR.length, eq: EQ.length, learning: LEARN_SR.length + LEARN_JR.length, strengths: INTEL_JR.length,
  values: VALUES_BANK.length, subjects: SUBJECTS_BANK.length, readiness: READY_BANK.length, aptitudeFixed: VERBAL.length + LOGIC.length + SPACE.length + MECH.length + VERBAL_JR.length + LOGIC_JR.length + SPACE_JR.length,
  generatedTemplates: Object.values(GEN).reduce((n, a) => n + a.length, 0),
});

/* ------------------------------------------------------------------ meaning of the new dimensions */
export const BIG5_META = {
  O: { name: "Openness", high: "curious, imaginative and open to new ideas", low: "practical and comfortable with what is familiar", work: "research, design, innovation and roles that change often" },
  C: { name: "Conscientiousness", high: "organised, dependable and goal-driven", low: "flexible and spontaneous, but may need help with planning", work: "roles needing precision and follow-through — medicine, engineering, finance, law" },
  E: { name: "Extraversion", high: "outgoing, energetic and drawn to people", low: "reflective and focused, recharging with quiet time", work: "people-facing roles (sales, teaching, management) if high; deep-focus roles (research, coding, writing) if low" },
  A: { name: "Agreeableness", high: "kind, cooperative and trusting", low: "direct and competitive, comfortable challenging others", work: "caring and team roles if high; negotiation, law and leadership roles value directness" },
  S: { name: "Emotional steadiness", high: "calm under pressure and quick to bounce back", low: "sensitive to stress — worth building calming routines", work: "high-pressure roles (emergency medicine, aviation, finance) suit steady temperaments" },
};
export const EQ_META = {
  aware: { name: "Self-awareness", tip: "Keep a two-line mood journal at the end of each day." },
  regulate: { name: "Self-control & focus", tip: "Try 25-minute focus blocks with the phone in another room." },
  motivate: { name: "Motivation & grit", tip: "Break big goals into weekly targets and tick them off." },
  empathy: { name: "Empathy", tip: "In a disagreement, repeat the other person's view before giving yours." },
  social: { name: "Teamwork & communication", tip: "Volunteer for one group project or club role this term." },
};

export const BAND_META = {
  explorer: { minutes: 18, measures: ["Interests (6 Holland types)", "Multiple intelligences", "Personality", "Learning style", "Reasoning puzzles"] },
  navigator: { minutes: 35, measures: ["Interests (Holland RIASEC)", "Personality (Big Five)", "Aptitude — numerical, verbal, logical, spatial, mechanical", "Emotional intelligence & study habits", "Work values", "Subject liking", "Learning style"] },
  launchpad: { minutes: 40, measures: ["Interests (Holland RIASEC)", "Personality (Big Five)", "Aptitude — numerical, verbal, logical, spatial, mechanical", "Emotional intelligence & study habits", "Work values", "Subject liking", "Learning style", "Career readiness"] },
};
/** Stable per-student, per-attempt seed. */
export const seedFor = (studentId, attemptNo) => { let h = 2166136261; for (const ch of `${studentId}:${attemptNo}:lx`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
