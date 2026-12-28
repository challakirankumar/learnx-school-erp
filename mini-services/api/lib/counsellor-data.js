// AI Smart Counsellor — the knowledge it works from: grade-banded assessments, careers, streams after
// Grade 10, courses after Grade 12, entrance exams and scholarships. India-first (CBSE school), with
// figures marked as indicative. Nothing here is fetched at run time.

/* ------------------------------------------------------------------ RIASEC */
export const RIASEC = {
  R: { key: "R", name: "Realistic", nick: "The Doer", color: "#E07B39", blurb: "Hands-on, practical and active — you like tools, machines, building and the outdoors." },
  I: { key: "I", name: "Investigative", nick: "The Thinker", color: "#3B6FD8", blurb: "Curious and analytical — you like puzzles, experiments, science and figuring out how things work." },
  A: { key: "A", name: "Artistic", nick: "The Creator", color: "#B04FC7", blurb: "Imaginative and expressive — you like art, design, music, writing and original ideas." },
  S: { key: "S", name: "Social", nick: "The Helper", color: "#1F9D74", blurb: "Caring and cooperative — you like helping, teaching, guiding and working with people." },
  E: { key: "E", name: "Enterprising", nick: "The Persuader", color: "#D94B5E", blurb: "Confident and ambitious — you like leading, persuading, starting things and taking charge." },
  C: { key: "C", name: "Conventional", nick: "The Organizer", color: "#5B6B8C", blurb: "Organised and precise — you like order, numbers, records and clear ways of working." },
};

export const INTELLIGENCES = {
  words: { name: "Word smart", desc: "Reading, writing, stories and new words" },
  logic: { name: "Number & logic smart", desc: "Maths, patterns, reasoning and puzzles" },
  space: { name: "Picture smart", desc: "Imagining, drawing, maps and building in your head" },
  body: { name: "Body smart", desc: "Sports, dance, crafts and learning by doing" },
  music: { name: "Music smart", desc: "Rhythm, tunes, songs and sounds" },
  people: { name: "People smart", desc: "Understanding and getting along with others" },
  self: { name: "Self smart", desc: "Knowing your own feelings, goals and strengths" },
  nature: { name: "Nature smart", desc: "Animals, plants, the environment and the outdoors" },
};
export const LEARNING = {
  V: { name: "Seeing", desc: "Pictures, diagrams, colour-coded notes and mind maps", tips: ["Turn each chapter into a one-page mind map", "Use colours for headings, formulas and key words", "Watch a short explainer video before reading"] },
  A: { name: "Listening & talking", desc: "Explanations, discussions and reading aloud", tips: ["Explain the lesson aloud to a friend or family member", "Record yourself summarising a chapter and play it back", "Join or start a study discussion group"] },
  K: { name: "Doing", desc: "Experiments, models, movement and hands-on practice", tips: ["Study in short 20-minute blocks with movement breaks", "Build models or act out processes", "Solve problems first, then read the theory"] },
};
export const APT = {
  num: { name: "Numerical", desc: "Working with numbers, percentages and data" },
  verb: { name: "Verbal", desc: "Understanding words, meaning and language" },
  logic: { name: "Logical", desc: "Reasoning, patterns and drawing conclusions" },
  space: { name: "Spatial", desc: "Shapes, directions and picturing objects" },
  mech: { name: "Mechanical & physical", desc: "How forces, machines and motion behave" },
};
export const VALUES = {
  help: "Helping people and society", create: "Creativity and self-expression", money: "A high income",
  secure: "A stable, secure job", lead: "Leading people and making decisions", freedom: "Freedom to work my own way",
  discover: "Learning and discovering new things", adventure: "Variety, travel and adventure",
};
export const SUBJECTS = {
  maths: "Mathematics", physci: "Physics & Chemistry", bio: "Biology", comp: "Computers & coding",
  lang: "English & languages", social: "History, Geography & Civics", biz: "Business & Economics", arts: "Art, Design & Music", sports: "Sports & PE",
};

/* ------------------------------------------------------------------ question banks */
const L = (id, dim, text) => ({ id, type: "likert", dim, text });
const M = (id, dim, text, options, answer) => ({ id, type: "mcq", dim, text, options, answer });

const RIASEC_SENIOR = [
  L("r1", "R", "I enjoy fixing or building things with my hands."), L("i1", "I", "I enjoy solving puzzles and tricky problems."),
  L("a1", "A", "I enjoy drawing, painting, designing or photography."), L("s1", "S", "I enjoy helping friends with their problems."),
  L("e1", "E", "I enjoy leading a group or a project."), L("c1", "C", "I like keeping my things and notes well organised."),
  L("r2", "R", "I like working with tools, machines or electronics."), L("i2", "I", "I like doing experiments to find out how things work."),
  L("a2", "A", "I like writing stories, poems, blogs or scripts."), L("s2", "S", "I like teaching or explaining things to others."),
  L("e2", "E", "I like convincing people to agree with my ideas."), L("c2", "C", "I enjoy working with numbers, records or accounts."),
  L("r3", "R", "I would enjoy working outdoors — on a site, farm or in the field."), L("i3", "I", "I enjoy reading about science, space, medicine or technology."),
  L("a3", "A", "I enjoy music, dance, drama or performing."), L("s3", "S", "I would enjoy caring for people who are unwell or in need."),
  L("e3", "E", "I would enjoy starting my own business some day."), L("c3", "C", "I like following clear steps and rules to get a task done."),
  L("r4", "R", "I like physical tasks, sports or making models."), L("i4", "I", "I like analysing information and finding patterns in it."),
  L("a4", "A", "I like coming up with original ideas and new ways of doing things."), L("s4", "S", "I like working in a team and making everyone feel included."),
  L("e4", "E", "I like debates, competitions and taking charge."), L("c4", "C", "I enjoy checking work carefully for mistakes."),
];
const RIASEC_JUNIOR = [
  L("r1", "R", "I love building things with blocks, Lego or craft material."), L("i1", "I", "I ask a lot of ‘why’ and ‘how’ questions."),
  L("a1", "A", "I love drawing, colouring or making things look beautiful."), L("s1", "S", "I like helping my classmates."),
  L("e1", "E", "I like being the leader in games."), L("c1", "C", "I keep my bag and desk neat."),
  L("r2", "R", "I like playing outdoor games and sports."), L("i2", "I", "I enjoy science experiments and nature walks."),
  L("a2", "A", "I enjoy singing, dancing or acting."), L("s2", "S", "I feel happy when I look after pets, plants or younger children."),
  L("e2", "E", "I enjoy speaking in front of my class."), L("c2", "C", "I like making lists, tables and charts."),
  L("r3", "R", "I like taking things apart to see how they work."), L("i3", "I", "I like solving puzzles and riddles."),
  L("a3", "A", "I like making up my own stories."), L("s3", "S", "I like working in groups."),
  L("e3", "E", "I like planning things, like a class fair or a party."), L("c3", "C", "I like following the rules of a game carefully."),
];
const STRENGTHS_JUNIOR = [
  L("w1", "words", "I love reading books and learning new words."), L("l1", "logic", "I enjoy maths and number games."),
  L("sp1", "space", "I can picture things in my head and I enjoy maps and jigsaws."), L("b1", "body", "I learn best when I move and use my hands."),
  L("m1", "music", "I easily remember songs and tunes."), L("p1", "people", "I understand how my friends are feeling."),
  L("sf1", "self", "I know what I am good at and what I want to get better at."), L("n1", "nature", "I love animals, plants and being outdoors."),
];
const LEARNING_JUNIOR = [
  L("v1", "V", "I remember things better when I see pictures or diagrams."), L("au1", "A", "I remember things better when someone explains them aloud."),
  L("k1", "K", "I learn best by doing activities and experiments."), L("v2", "V", "I like colourful notes and mind maps."),
  L("au2", "A", "I like talking about ideas with my friends."), L("k2", "K", "I find it hard to sit still for a long time."),
];
const PUZZLES_JUNIOR = [
  M("q1", "num", "What comes next: 5, 10, 15, 20, …", ["22", "25", "30", "21"], 1),
  M("q2", "num", "Meena has 3 bags with 4 apples in each. How many apples does she have?", ["7", "10", "12", "14"], 2),
  M("q3", "verb", "Which word means the same as ‘happy’?", ["Sad", "Joyful", "Angry", "Tired"], 1),
  M("q4", "verb", "Bird is to fly as fish is to …", ["Walk", "Swim", "Jump", "Run"], 1),
  M("q5", "logic", "Which is the odd one out?", ["Apple", "Mango", "Carrot", "Banana"], 2),
  M("q6", "logic", "Red, Blue, Red, Blue, Red, … what comes next?", ["Red", "Blue", "Green", "Yellow"], 1),
  M("q7", "space", "How many sides does a hexagon have?", ["5", "6", "7", "8"], 1),
  M("q8", "space", "If you flip the letter ‘b’ upside down (top to bottom), it looks like:", ["p", "d", "q", "b"], 0),
];
const APT_NAV = [
  M("n1", "num", "A shirt costs ₹800 and is sold at 25% off. What is the sale price?", ["₹600", "₹625", "₹640", "₹575"], 0),
  M("n2", "num", "What comes next: 3, 6, 12, 24, …", ["36", "48", "30", "42"], 1),
  M("n3", "num", "A train travels 180 km in 3 hours. At the same speed, how far does it travel in 5 hours?", ["250 km", "300 km", "280 km", "320 km"], 1),
  M("n4", "num", "If 4 pens cost ₹60, how much do 7 pens cost?", ["₹95", "₹105", "₹110", "₹120"], 1),
  M("v1", "verb", "Choose the word closest in meaning to ‘abundant’.", ["Scarce", "Plentiful", "Tiny", "Quiet"], 1),
  M("v2", "verb", "Book is to reading as fork is to …", ["Drawing", "Writing", "Eating", "Stirring"], 2),
  M("v3", "verb", "Choose the opposite of ‘ancient’.", ["Old", "Modern", "Historic", "Antique"], 1),
  M("v4", "verb", "Which word is spelt correctly?", ["Neccessary", "Necessary", "Necesary", "Neccesary"], 1),
  M("l1", "logic", "All Bloops are Razzies and all Razzies are Lazzies. Which must be true?", ["All Bloops are Lazzies", "All Lazzies are Bloops", "No Bloops are Lazzies", "Some Razzies are not Lazzies"], 0),
  M("l2", "logic", "Which is the odd one out?", ["Triangle", "Square", "Circle", "Pentagon"], 2),
  M("l3", "logic", "Riya is taller than Aman. Aman is taller than Kabir. Who is the shortest?", ["Riya", "Aman", "Kabir", "Cannot tell"], 2),
  M("l4", "logic", "In a code, CAT is written as DBU. How is DOG written?", ["EPH", "EOH", "DPH", "FQI"], 0),
  M("s1", "space", "A cube painted on every face is cut into 27 equal small cubes. How many small cubes have paint on exactly three faces?", ["8", "6", "12", "4"], 0),
  M("s2", "space", "You face North and turn 90° clockwise twice. Which way are you facing now?", ["East", "South", "West", "North"], 1),
  M("s3", "mech", "Two gears are meshed together. If the left gear turns clockwise, the right gear turns:", ["Clockwise", "Anticlockwise", "It does not move", "Both ways"], 1),
  M("s4", "space", "A clock shows 3:00. What is the angle between the hands?", ["60°", "90°", "120°", "180°"], 1),
];
const APT_LAUNCH = [
  M("n1", "num", "A price rises by 20% and then falls by 20%. Compared with the original, the final price is:", ["The same", "4% lower", "4% higher", "2% lower"], 1),
  M("n2", "num", "The average of 5 numbers is 18. If the number 26 is removed, the average of the rest is:", ["16", "17", "15", "18"], 0),
  M("n3", "num", "What comes next: 2, 6, 12, 20, 30, …", ["40", "42", "36", "44"], 1),
  M("n4", "num", "₹5,000 is invested at 10% simple interest a year. How much interest does it earn in 3 years?", ["₹1,500", "₹1,650", "₹1,000", "₹1,550"], 0),
  M("v1", "verb", "‘Meticulous’ most nearly means:", ["Careless", "Very careful", "Quick", "Generous"], 1),
  M("v2", "verb", "Doctor : Hospital :: Teacher : ?", ["Student", "School", "Book", "Lesson"], 1),
  M("v3", "verb", "Which sentence is grammatically correct?", ["Neither of the boys have finished.", "Neither of the boys has finished.", "Neither of the boy has finished.", "Neither of the boys are finished."], 1),
  M("v4", "verb", "Choose the opposite of ‘transparent’.", ["Clear", "Opaque", "Visible", "Glassy"], 1),
  M("l1", "logic", "Some engineers are artists, and all artists are musicians. Which must be true?", ["Some engineers are musicians", "All musicians are engineers", "All engineers are musicians", "No engineer is a musician"], 0),
  M("l2", "logic", "Five friends sit in a row. D is left of A, A is left of B, C is right of B, and E sits at the right end. Who sits in the middle?", ["A", "B", "C", "D"], 1),
  M("l3", "logic", "‘Only students who submit the project can sit the exam.’ Arjun sat the exam. What follows?", ["Arjun submitted the project", "Arjun did not submit the project", "Arjun passed the exam", "Nothing can be concluded"], 0),
  M("l4", "logic", "If MANGO is coded as NBOHP, how is APPLE coded?", ["BQQMF", "BQQLF", "ZOOKD", "BPQMF"], 0),
  M("s1", "space", "A cube painted on every face is cut into 27 equal cubes. How many small cubes have no paint at all?", ["1", "0", "3", "6"], 0),
  M("s2", "space", "You face East, turn left, turn left again, then turn right. Which way are you facing?", ["North", "South", "East", "West"], 0),
  M("s3", "space", "A square has both of its diagonals drawn. How many triangles can you count in the figure?", ["4", "6", "8", "10"], 2),
  M("s4", "space", "On a dice-like cube, face 1 is opposite 6 and face 2 is opposite 5. Face 3 is opposite:", ["1", "4", "5", "6"], 1),
  M("m1", "mech", "With a lever, which arrangement lifts a load with the least effort?", ["Load close to the pivot, effort far from it", "Load far from the pivot, effort close to it", "Load and effort at the same distance", "It makes no difference"], 0),
  M("m2", "mech", "A ball is thrown straight up. At its highest point, its speed is:", ["At its maximum", "Zero", "Equal to the throwing speed", "Half the throwing speed"], 1),
  M("m3", "logic", "Circle, triangle, square, circle, triangle, square, circle, triangle, … what comes next?", ["Square", "Circle", "Triangle", "Diamond"], 0),
  M("m4", "mech", "Water flows from a wide pipe into a narrow pipe. In the narrow part, the water moves:", ["Faster", "Slower", "At the same speed", "It stops"], 0),
];
const VALUES_Q = Object.entries(VALUES).map(([k, t], i) => L(`val${i + 1}`, k, `${t} is important to me in a future career.`));
const SUBJECTS_Q = Object.entries(SUBJECTS).map(([k, t], i) => L(`sub${i + 1}`, k, `I enjoy ${t} and would happily study more of it.`));
const READINESS_Q = [
  L("rd1", "self", "I know which kinds of careers suit me."), L("rd2", "options", "I know which courses and colleges lead to the career I want."),
  L("rd3", "exams", "I know which entrance exams I will need to take, and when."), L("rd4", "family", "I have talked to my family about my plans."),
  L("rd5", "experience", "I have done a project, internship or activity related to my interests."), L("rd6", "plan", "I have a clear plan for the next 12 months."),
];

const SCALE_JUNIOR = ["Not like me", "A little like me", "Sometimes", "Quite like me", "Very much like me"];
const SCALE_SENIOR = ["Strongly disagree", "Disagree", "Not sure", "Agree", "Strongly agree"];
const SCALE_VALUE = ["Not important", "Slightly important", "Somewhat important", "Very important", "Extremely important"];
const SCALE_SUBJECT = ["Dislike it", "Not really", "It's okay", "Like it", "Love it"];

const sec = (key, title, intro, scale, questions) => ({ key, title, intro, scale, questions });
export const BANDS = {
  explorer: {
    key: "explorer", name: "Discover Me", grades: [5, 6, 7], minutes: 12, audience: "Grades 5–7",
    purpose: "Find out what you enjoy, what you are naturally good at and how you learn best — so you can explore clubs, subjects and activities with confidence.",
    sections: [
      sec("interests", "What I enjoy", "There are no right or wrong answers. Pick how much each sentence sounds like you.", SCALE_JUNIOR, RIASEC_JUNIOR),
      sec("strengths", "What I'm good at", "Think about yourself at school and at home.", SCALE_JUNIOR, STRENGTHS_JUNIOR),
      sec("learning", "How I learn best", "Think about the way you remember things.", SCALE_JUNIOR, LEARNING_JUNIOR),
      sec("puzzles", "Brain teasers", "Fun puzzles — take your time and choose one answer.", null, PUZZLES_JUNIOR),
    ],
  },
  navigator: {
    key: "navigator", name: "Stream Navigator", grades: [8, 9, 10], minutes: 25, audience: "Grades 8–10",
    purpose: "Understand your interests, aptitudes and values so you can choose the right stream after Grade 10 — and see the careers each choice opens up.",
    sections: [
      sec("interests", "Interests", "How much do you agree with each sentence? Go with your first instinct.", SCALE_SENIOR, RIASEC_SENIOR),
      sec("aptitude", "Aptitude", "Sixteen short reasoning questions. Choose the best answer — it's fine to skip one you can't solve.", null, APT_NAV),
      sec("values", "Work values", "How important is each of these to you in a future career?", SCALE_VALUE, VALUES_Q),
      sec("subjects", "Subjects", "How much do you enjoy each subject area — regardless of your marks?", SCALE_SUBJECT, SUBJECTS_Q),
    ],
  },
  launchpad: {
    key: "launchpad", name: "Career Launchpad", grades: [11, 12], minutes: 35, audience: "Grades 11–12",
    purpose: "Match your interests, aptitudes and values to careers and degree courses after Grade 12 — and check how ready you are to apply.",
    sections: [
      sec("interests", "Interests", "How much do you agree with each sentence? Go with your first instinct.", SCALE_SENIOR, RIASEC_SENIOR),
      sec("aptitude", "Aptitude", "Twenty reasoning questions across five areas. Choose the best answer.", null, APT_LAUNCH),
      sec("values", "Work values", "How important is each of these to you in a career?", SCALE_VALUE, VALUES_Q),
      sec("subjects", "Subjects", "How much do you enjoy each subject area — regardless of your marks?", SCALE_SUBJECT, SUBJECTS_Q),
      sec("readiness", "Career readiness", "Be honest — this shows where your counsellor can help most.", SCALE_SENIOR, READINESS_Q),
    ],
  },
};
export const bandFor = (level) => (level >= 11 ? "launchpad" : level >= 8 ? "navigator" : level >= 5 ? "explorer" : null);
export const READINESS = { self: "Self-knowledge", options: "Knowing your options", exams: "Entrance-exam awareness", family: "Family conversation", experience: "Real-world experience", plan: "A 12-month plan" };

/* ------------------------------------------------------------------ streams after Grade 10 */
export const STREAMS = [
  { key: "PCM", name: "Science (PCM)", short: "PCM", subjects: ["Physics", "Chemistry", "Mathematics", "English", "Computer Science / optional"],
    suits: ["You enjoy maths and solving problems", "You are curious about how machines, technology and the universe work", "Strong numerical and logical reasoning"],
    exams: ["JEE Main & Advanced", "BITSAT", "NATA", "NDA (UPSC)", "IMU CET", "State engineering CETs"],
    note: "Keeps engineering, technology, architecture, aviation, defence and data careers open. Heavy on maths — steady practice matters more than talent.",
    weights: { riasec: { I: 1, R: 0.9, C: 0.3 }, apt: { num: 1, logic: 1, space: 0.7, mech: 0.7 }, subj: { maths: 1, physci: 1, comp: 0.6 }, acad: ["Mathematics", "Science"] } },
  { key: "PCB", name: "Science (PCB)", short: "PCB", subjects: ["Physics", "Chemistry", "Biology", "English", "Optional: Maths / Psychology"],
    suits: ["You enjoy biology and the human body", "You want to care for people, animals or the planet", "Patience with long study and memorisation"],
    exams: ["NEET-UG", "CUET-UG", "ICAR (through CUET)", "State nursing & paramedical tests"],
    note: "The route to medicine, dentistry, nursing, pharmacy, physiotherapy, veterinary science and life-science research. Taking Maths too (PCMB) keeps engineering open but adds workload.",
    weights: { riasec: { I: 1, S: 0.8, R: 0.3 }, apt: { verb: 0.7, logic: 0.8, num: 0.5 }, subj: { bio: 1.2, physci: 0.8 }, acad: ["Science", "English"] } },
  { key: "COM", name: "Commerce", short: "Commerce", subjects: ["Accountancy", "Business Studies", "Economics", "English", "Mathematics or Applied Maths (recommended)"],
    suits: ["You like numbers, money and how businesses work", "You are organised, or you like to lead and persuade", "You may want to run your own business"],
    exams: ["CA Foundation (ICAI)", "CUET-UG", "IPMAT", "CS / CMA foundation", "CLAT"],
    note: "Leads to chartered accountancy, finance, banking, economics, management and entrepreneurship. Choosing Maths keeps economics honours, actuarial science and analytics open.",
    weights: { riasec: { C: 1, E: 1, I: 0.2 }, apt: { num: 1, logic: 0.6, verb: 0.5 }, subj: { biz: 1.2, maths: 0.6 }, acad: ["Mathematics", "Social Studies"] } },
  { key: "HUM", name: "Humanities / Arts", short: "Humanities", subjects: ["History", "Political Science", "Geography", "Psychology / Sociology", "Economics", "Languages, Fine Arts"],
    suits: ["You love reading, writing, debating or understanding people and society", "You are creative or want to work with people", "You want careers in law, civil services, media, design or psychology"],
    exams: ["CUET-UG", "CLAT / AILET", "NID DAT", "UCEED", "NIFT", "UPSC (after graduation)"],
    note: "A strong, flexible stream — law, civil services, psychology, journalism, design, teaching, social work and policy all start here.",
    weights: { riasec: { A: 1, S: 1, E: 0.6 }, apt: { verb: 1.2, logic: 0.5 }, subj: { social: 1, lang: 1, arts: 0.6 }, acad: ["English", "Social Studies"] } },
  { key: "VOC", name: "Vocational & Diploma", short: "Diploma", subjects: ["Polytechnic diploma (3 years)", "ITI trade courses", "NSQF skill subjects in school"],
    suits: ["You learn best by doing and like practical, hands-on work", "You want job-ready skills early", "You may still want a degree later (lateral entry)"],
    exams: ["State polytechnic entrance tests", "ITI admissions (state)"],
    note: "Job-ready skills in 1–3 years. A polytechnic diploma allows lateral entry into the second year of B.Tech in most states.",
    weights: { riasec: { R: 1.2, C: 0.5, E: 0.3 }, apt: { mech: 1, space: 0.8, num: 0.4 }, subj: { sports: 0.3, comp: 0.4, physci: 0.4 }, acad: [] } },
];
export const ANY_STREAM_NOTE = "Design, law, hotel management, mass communication, psychology, management and the civil services accept students from any stream.";

/* ------------------------------------------------------------------ careers */
// code: Holland code · streams: preferred Grade 11–12 streams · apt: aptitude weights · subj: subject liking keys
// salary: indicative India ranges in lakh ₹ a year (entry, mid, senior); null when it varies too widely.
const C = (id, title, cluster, code, streams, apt, subj, values, courses, exams, salary, outlook, ai, skills, day, roles, acad = []) =>
  ({ id, title, cluster, code, streams, apt, subj, values, courses, exams, salary, outlook, ai, skills, day, roles, acad });
export const CAREERS = [
  C("software", "Software Engineer", "Technology", "IRC", ["PCM", "COM"], { logic: 1, num: 0.8 }, ["comp", "maths"], ["discover", "money", "freedom"], ["B.Tech / B.E. Computer Science", "BCA → MCA", "B.Sc Computer Science"], ["JEE Main", "State CETs", "CUET-UG"], [4, 12, 30], "Very high", "Medium", ["Programming (Python, Java)", "Data structures & algorithms", "Problem solving", "Git and teamwork"], "Design and write code, review a teammate's work, fix bugs and plan the next feature with product and design.", ["Software developer", "Full-stack engineer", "Mobile app developer"], ["Mathematics", "Computer Science"]),
  C("ai_ds", "AI & Data Scientist", "Technology", "ICR", ["PCM"], { num: 1, logic: 1 }, ["maths", "comp"], ["discover", "money"], ["B.Tech AI & Data Science", "B.Sc Statistics / Mathematics", "B.Sc Data Science"], ["JEE Main", "CUET-UG", "ISI admission test"], [6, 18, 40], "Very high", "Low", ["Python and SQL", "Statistics and probability", "Machine learning", "Explaining insights clearly"], "Clean a dataset, train and test a model, and present what the numbers mean to decision-makers.", ["Data analyst", "ML engineer", "AI researcher"], ["Mathematics"]),
  C("cyber", "Cybersecurity Analyst", "Technology", "ICR", ["PCM", "COM"], { logic: 1, num: 0.6 }, ["comp"], ["discover", "secure"], ["B.Tech CSE (Cyber Security)", "BCA + security certifications"], ["JEE Main", "CUET-UG"], [4, 12, 28], "Very high", "Low", ["Networks and operating systems", "Ethical hacking", "Incident response", "Attention to detail"], "Watch for attacks, investigate alerts, patch weaknesses and train staff to stay safe online.", ["Security analyst", "Ethical hacker", "Security engineer"], ["Mathematics", "Computer Science"]),
  C("civil", "Civil Engineer", "Engineering", "RIC", ["PCM", "VOC"], { num: 0.8, space: 1, mech: 0.8 }, ["maths", "physci"], ["secure", "help"], ["B.Tech Civil Engineering", "Diploma in Civil Engineering → lateral B.Tech"], ["JEE Main", "State CETs"], [3.5, 8, 20], "High", "Low", ["Structural design", "AutoCAD / BIM", "Site management", "Estimation"], "Check drawings, visit a construction site, solve a design problem and coordinate contractors.", ["Site engineer", "Structural engineer", "Urban infrastructure planner"], ["Mathematics", "Science"]),
  C("mech", "Mechanical Engineer", "Engineering", "RIC", ["PCM", "VOC"], { mech: 1, num: 0.8, space: 0.8 }, ["physci", "maths"], ["discover", "secure"], ["B.Tech Mechanical Engineering", "Diploma in Mechanical Engineering"], ["JEE Main", "State CETs"], [3.5, 8, 20], "Moderate", "Medium", ["CAD design", "Thermodynamics", "Manufacturing", "Problem solving"], "Design a part in CAD, test a prototype and improve how a machine or vehicle performs.", ["Design engineer", "Automotive / EV engineer", "Production engineer"], ["Mathematics", "Science"]),
  C("ece", "Electronics & Electrical Engineer", "Engineering", "IRC", ["PCM"], { num: 1, logic: 0.8, mech: 0.6 }, ["physci", "maths", "comp"], ["discover", "money"], ["B.Tech Electronics & Communication", "B.Tech Electrical Engineering"], ["JEE Main", "State CETs"], [4, 10, 25], "High", "Medium", ["Circuits and embedded systems", "Semiconductors", "Signal processing", "Programming microcontrollers"], "Design a circuit board, programme a chip and test devices — from phones to EV chargers.", ["Embedded engineer", "Chip designer", "Power systems engineer"], ["Mathematics", "Science"]),
  C("aero", "Aerospace Engineer", "Engineering", "IRC", ["PCM"], { num: 1, mech: 1, space: 0.8 }, ["physci", "maths"], ["discover", "adventure"], ["B.Tech Aerospace / Aeronautical Engineering"], ["JEE Advanced", "JEE Main", "IIST admission"], [5, 12, 30], "High", "Low", ["Aerodynamics", "Materials and structures", "Simulation software", "Precision"], "Simulate airflow over a wing, test materials and work on aircraft, drones or satellites.", ["Aircraft design engineer", "Space systems engineer", "Drone engineer"], ["Mathematics", "Science"]),
  C("architect", "Architect", "Design & Built Environment", "AIR", ["PCM"], { space: 1.2, num: 0.5 }, ["arts", "maths"], ["create", "freedom"], ["B.Arch (5 years)"], ["NATA", "JEE Main Paper 2"], [3.5, 8, 20], "Moderate", "Medium", ["Sketching and design", "3D modelling (Revit, SketchUp)", "Building codes", "Client communication"], "Sketch concepts, build 3D models, meet clients and visit sites to see designs become buildings.", ["Architect", "Urban designer", "Interior architect"], ["Mathematics"]),
  C("doctor", "Doctor (MBBS)", "Healthcare", "ISR", ["PCB"], { verb: 0.7, logic: 1, num: 0.4 }, ["bio", "physci"], ["help", "secure", "discover"], ["MBBS (5.5 years incl. internship) → MD / MS"], ["NEET-UG", "NEET-PG (later)"], [8, 20, 50], "High", "Low", ["Diagnosis", "Empathy and communication", "Calm under pressure", "Lifelong learning"], "See patients, examine and diagnose, plan treatment and work with nurses and specialists.", ["General physician", "Surgeon", "Specialist (cardiology, paediatrics…)"], ["Science"]),
  C("dentist", "Dentist (BDS)", "Healthcare", "ISR", ["PCB"], { space: 0.8, logic: 0.8 }, ["bio"], ["help", "freedom"], ["BDS (5 years) → MDS"], ["NEET-UG"], [4, 10, 25], "Moderate", "Low", ["Fine hand skills", "Oral health science", "Patient care", "Running a clinic"], "Examine teeth, perform procedures and teach patients how to keep their smile healthy.", ["Dental surgeon", "Orthodontist", "Clinic owner"], ["Science"]),
  C("nurse", "Nurse", "Healthcare", "SIR", ["PCB"], { verb: 0.7, logic: 0.6 }, ["bio"], ["help", "secure"], ["B.Sc Nursing (4 years)", "GNM diploma"], ["NEET-UG (many institutes)", "State & AIIMS nursing tests"], [3, 6, 12], "Very high", "Low", ["Patient care", "Clinical skills", "Teamwork", "Compassion"], "Monitor patients, give medication, support doctors and comfort families through hard moments.", ["Staff nurse", "ICU nurse", "Nurse educator"], ["Science"]),
  C("pharma", "Pharmacist / Drug Researcher", "Healthcare", "ICR", ["PCB", "PCM"], { logic: 0.8, num: 0.7 }, ["bio", "physci"], ["discover", "secure"], ["B.Pharm (4 years) → M.Pharm", "Pharm.D"], ["State CETs", "Institute tests"], [3, 7, 18], "High", "Medium", ["Pharmacology", "Lab techniques", "Regulations", "Precision"], "Check prescriptions, research new medicines or test drug quality in a lab.", ["Clinical pharmacist", "Research scientist", "Regulatory affairs"], ["Science"]),
  C("physio", "Physiotherapist", "Healthcare", "SRI", ["PCB"], { mech: 0.6, verb: 0.6 }, ["bio", "sports"], ["help", "freedom"], ["BPT — Bachelor of Physiotherapy (4.5 years)"], ["State CETs", "Institute tests"], [3, 6, 15], "High", "Low", ["Anatomy", "Exercise therapy", "Motivating people", "Sports rehabilitation"], "Help people recover from injury with exercise plans — athletes, the elderly or post-surgery patients.", ["Sports physiotherapist", "Rehabilitation specialist"], ["Science"]),
  C("biotech", "Biotechnologist", "Science & Research", "IRC", ["PCB", "PCM"], { logic: 1, num: 0.7 }, ["bio", "physci"], ["discover"], ["B.Tech Biotechnology", "B.Sc Biotechnology / Life Sciences"], ["JEE Main", "CUET-UG"], [3.5, 8, 20], "High", "Low", ["Molecular biology", "Lab research", "Data analysis", "Scientific writing"], "Run experiments on cells or genes to develop vaccines, better crops or new materials.", ["Research associate", "Bioprocess engineer", "Genetic analyst"], ["Science"]),
  C("psych", "Psychologist / Counsellor", "People & Wellbeing", "SIA", ["HUM", "PCB", "COM"], { verb: 1, logic: 0.6 }, ["social", "bio", "lang"], ["help", "discover"], ["BA / B.Sc Psychology → MA / M.Sc", "Clinical: M.Phil / PsyD (RCI licence)"], ["CUET-UG"], [3, 7, 18], "Very high", "Low", ["Active listening", "Psychological assessment", "Empathy", "Research methods"], "Listen to clients, run assessments, plan support and help people build healthier habits.", ["Clinical psychologist", "School counsellor", "Organisational psychologist"], ["English", "Science"]),
  C("vet", "Veterinarian", "Healthcare", "ISR", ["PCB"], { logic: 0.8, mech: 0.4 }, ["bio"], ["help", "adventure"], ["B.V.Sc & A.H. (5.5 years)"], ["NEET-UG", "State veterinary admissions"], [4, 8, 18], "Moderate", "Low", ["Animal medicine", "Surgery", "Calm handling", "Public health"], "Treat pets, farm animals or wildlife, and advise farmers and owners on animal health.", ["Veterinary surgeon", "Wildlife vet", "Livestock officer"], ["Science"]),
  C("agri", "Agricultural Scientist", "Science & Research", "RIC", ["PCB", "PCM"], { logic: 0.7, num: 0.6 }, ["bio", "physci"], ["help", "discover"], ["B.Sc (Hons) Agriculture", "B.Tech Agricultural Engineering"], ["CUET-UG (ICAR)", "State agriculture CETs"], [3.5, 7, 15], "High", "Low", ["Crop science", "Soil and water", "Agri-tech tools", "Field research"], "Test seeds and soil, advise farmers and use drones and data to grow more with less water.", ["Agronomist", "Agri-tech specialist", "Agricultural officer"], ["Science"]),
  C("env", "Environmental Scientist", "Science & Research", "IRS", ["PCB", "PCM", "HUM"], { logic: 0.8, num: 0.6 }, ["bio", "social"], ["help", "discover", "adventure"], ["B.Sc Environmental Science", "B.Tech Environmental Engineering"], ["CUET-UG", "JEE Main"], [3.5, 7, 15], "High", "Low", ["Field sampling", "GIS mapping", "Climate science", "Policy writing"], "Measure air and water quality, map habitats and help companies and governments cut pollution.", ["Climate analyst", "Sustainability consultant", "Conservation scientist"], ["Science", "Social Studies"]),
  C("ca", "Chartered Accountant", "Finance & Business", "CEI", ["COM"], { num: 1.2, logic: 0.8 }, ["biz", "maths"], ["money", "secure"], ["CA Foundation → Intermediate → Final (with articleship)", "B.Com alongside"], ["CA Foundation (ICAI)"], [7, 15, 35], "High", "Medium", ["Accounting and audit", "Taxation", "Financial analysis", "Integrity"], "Audit company accounts, plan taxes and advise businesses on their money decisions.", ["Auditor", "Tax consultant", "Chief financial officer"], ["Mathematics"]),
  C("fin_analyst", "Financial Analyst / Investment Banker", "Finance & Business", "ECI", ["COM", "PCM"], { num: 1, logic: 0.8, verb: 0.5 }, ["biz", "maths"], ["money", "lead"], ["B.Com / BBA / BA Economics → MBA or CFA"], ["CUET-UG", "IPMAT", "CAT (later)"], [5, 14, 40], "High", "Medium", ["Financial modelling", "Excel", "Markets and economics", "Presenting"], "Analyse companies, build financial models and help investors and businesses make deals.", ["Equity analyst", "Investment banker", "Portfolio manager"], ["Mathematics"]),
  C("entrepreneur", "Entrepreneur / Startup Founder", "Finance & Business", "EAI", ["COM", "PCM", "HUM", "PCB"], { logic: 0.7, verb: 0.7, num: 0.5 }, ["biz", "comp"], ["freedom", "lead", "create"], ["BBA / any degree + incubation programmes", "B.Tech + startup clubs"], ["IPMAT", "CUET-UG"], null, "High", "Low", ["Spotting problems to solve", "Selling and pitching", "Resilience", "Managing money"], "Talk to customers, improve the product, pitch to investors and lead a small team.", ["Founder", "Co-founder", "Family-business leader"]),
  C("marketing", "Marketing & Brand Manager", "Finance & Business", "EAS", ["COM", "HUM"], { verb: 1, logic: 0.5 }, ["biz", "lang", "arts"], ["create", "lead", "money"], ["BBA / BMS → MBA (Marketing)"], ["IPMAT", "CUET-UG", "CAT (later)"], [4, 12, 30], "High", "Medium", ["Consumer insight", "Storytelling", "Data-driven campaigns", "Teamwork"], "Plan a campaign, study what customers want and work with designers and sales teams.", ["Brand manager", "Product marketer", "Market researcher"]),
  C("hr", "HR & People Manager", "Finance & Business", "SEC", ["COM", "HUM"], { verb: 1, logic: 0.4 }, ["social", "biz"], ["help", "secure", "lead"], ["BBA / BA Psychology → MBA (HR)"], ["CUET-UG", "IPMAT"], [3.5, 10, 25], "Moderate", "Medium", ["Recruiting", "Conflict resolution", "Labour law basics", "Empathy"], "Interview candidates, solve team issues and design programmes that help people grow.", ["HR business partner", "Talent acquisition", "Learning & development"]),
  C("lawyer", "Lawyer", "Law & Public Service", "EIS", ["HUM", "COM"], { verb: 1.2, logic: 1 }, ["social", "lang"], ["help", "lead", "money"], ["BA LLB / BBA LLB (5 years)", "LLB (3 years) after graduation"], ["CLAT", "AILET", "MH CET Law"], [4, 12, 40], "High", "Medium", ["Legal research", "Argument and writing", "Negotiation", "Ethics"], "Research cases, draft contracts, advise clients and argue in court or across a negotiating table.", ["Corporate lawyer", "Litigator", "Judge (via judicial services)"], ["English", "Social Studies"]),
  C("civil_services", "Civil Services (IAS / IPS / IFS)", "Law & Public Service", "ESI", ["HUM", "COM", "PCM", "PCB"], { verb: 1, logic: 1 }, ["social", "lang"], ["help", "lead", "secure"], ["Any graduation → UPSC Civil Services Examination"], ["UPSC CSE (after graduation)", "State PSC"], [10, 18, 30], "Stable", "Low", ["Current affairs", "Decision-making", "Writing and speaking", "Integrity"], "Run a district, solve public problems, implement government schemes and lead large teams.", ["District collector", "Police officer", "Diplomat"], ["Social Studies", "English"]),
  C("teacher", "Teacher / Educator", "Education", "SAE", ["HUM", "PCM", "PCB", "COM"], { verb: 1, logic: 0.4 }, ["lang", "social"], ["help", "secure", "create"], ["BA / B.Sc + B.Ed", "Integrated Teacher Education Programme (ITEP, 4 years)"], ["NCET (for ITEP)", "CTET / State TET"], [3, 6, 12], "High", "Low", ["Explaining clearly", "Patience", "Planning lessons", "Using ed-tech"], "Plan lessons, teach and mentor students, and adapt to each learner's needs.", ["School teacher", "Special educator", "Curriculum designer"], ["English"]),
  C("journalist", "Journalist & Media Professional", "Media & Communication", "AES", ["HUM"], { verb: 1.2 }, ["lang", "social"], ["create", "adventure", "help"], ["BA Journalism & Mass Communication"], ["CUET-UG", "Institute entrance tests"], [3, 7, 20], "Moderate", "High", ["Writing and editing", "Interviewing", "Video and podcasting", "Fact-checking"], "Chase a story, interview people, verify facts and publish across print, video and digital.", ["Reporter", "Editor", "News anchor"], ["English"]),
  C("designer", "Graphic & UX Designer", "Design", "AIE", ["HUM", "COM", "PCM", "PCB"], { space: 1, verb: 0.4, logic: 0.5 }, ["arts", "comp"], ["create", "freedom"], ["B.Des (Communication / Interaction Design)"], ["NID DAT", "UCEED", "NIFT"], [4, 10, 25], "High", "Medium", ["Visual design", "User research", "Figma and prototyping", "Presenting ideas"], "Interview users, sketch screens, build prototypes and test how real people use an app.", ["UX designer", "Product designer", "Brand designer"]),
  C("fashion", "Fashion Designer", "Design", "AER", ["HUM", "COM", "PCM", "PCB"], { space: 1 }, ["arts"], ["create", "freedom"], ["B.Des Fashion Design", "B.F.Tech"], ["NIFT", "NID DAT"], [3, 8, 25], "Moderate", "Medium", ["Sketching", "Textiles", "Trend research", "Business of fashion"], "Sketch collections, choose fabrics, fit samples and work with tailors and brands.", ["Fashion designer", "Stylist", "Textile designer"]),
  C("animator", "Animator & Game Designer", "Design", "AIR", ["HUM", "PCM", "COM"], { space: 1, logic: 0.6 }, ["arts", "comp"], ["create", "freedom"], ["B.Des Animation / Game Design", "B.Sc Animation & VFX"], ["UCEED", "NID DAT", "Institute tests"], [3, 8, 20], "High", "Medium", ["Drawing and storytelling", "3D tools (Blender, Maya)", "Game engines", "Teamwork"], "Design characters, animate scenes and build game levels with a team of artists and coders.", ["Animator", "Game designer", "VFX artist"]),
  C("film", "Filmmaker & Content Creator", "Media & Communication", "AEI", ["HUM", "COM"], { verb: 0.8, space: 0.6 }, ["arts", "lang"], ["create", "freedom", "adventure"], ["BA Film Studies / Mass Communication", "Diploma at film institutes"], ["FTII / SRFTI entrance", "CUET-UG"], null, "Moderate", "High", ["Storytelling", "Camera and editing", "Script writing", "Audience building"], "Write, shoot and edit videos or films, and work with actors, crew and clients.", ["Director", "Editor", "Content creator"]),
  C("musician", "Musician & Performing Artist", "Arts", "ASE", ["HUM"], { verb: 0.4 }, ["arts"], ["create", "freedom"], ["BPA / BA Music", "Conservatory training"], ["University auditions"], null, "Moderate", "Medium", ["Practice and discipline", "Performance", "Music production", "Networking"], "Practise, rehearse, record, perform and teach — often building a career across several roles.", ["Performer", "Music producer", "Music teacher"]),
  C("hotel", "Hotel & Hospitality Manager", "Hospitality & Travel", "ESC", ["HUM", "COM", "PCM", "PCB"], { verb: 0.8, num: 0.5 }, ["lang", "biz"], ["adventure", "lead", "help"], ["B.Sc Hospitality & Hotel Administration"], ["NCHM JEE"], [3, 7, 18], "High", "Low", ["Customer service", "Operations", "Languages", "Leadership"], "Make sure guests have a great stay — running front office, events, food service and teams.", ["Hotel manager", "Event manager", "Airline & cruise services"]),
  C("chef", "Chef & Culinary Artist", "Hospitality & Travel", "RAE", ["VOC", "HUM", "COM"], { space: 0.5, mech: 0.4 }, ["arts", "sports"], ["create", "adventure"], ["B.Sc Hospitality (culinary)", "Culinary diploma"], ["NCHM JEE", "Institute tests"], [2.5, 6, 18], "Moderate", "Low", ["Cooking techniques", "Food safety", "Creativity", "Working under pressure"], "Plan menus, cook for service, train kitchen staff and create new dishes.", ["Chef", "Pastry chef", "Restaurant owner"]),
  C("pilot", "Commercial Pilot", "Aviation & Maritime", "RIE", ["PCM"], { space: 1, num: 0.8, mech: 0.8 }, ["physci", "maths"], ["adventure", "money"], ["Commercial Pilot Licence (CPL) training — DGCA approved"], ["IGRUA entrance", "Airline cadet programmes", "DGCA medical & exams"], [12, 30, 60], "High", "Low", ["Situational awareness", "Physics and navigation", "Calm decisions", "Teamwork"], "Plan the route and weather, fly the aircraft with the co-pilot and keep every passenger safe.", ["First officer", "Captain", "Flight instructor"], ["Mathematics", "Science"]),
  C("merchant_navy", "Merchant Navy Officer", "Aviation & Maritime", "REI", ["PCM"], { mech: 1, space: 0.8, num: 0.6 }, ["physci", "maths"], ["adventure", "money"], ["B.Sc Nautical Science", "B.Tech Marine Engineering"], ["IMU CET"], [6, 15, 35], "Moderate", "Low", ["Navigation", "Marine engineering", "Discipline", "Leadership at sea"], "Navigate or run the engines of a cargo ship on long voyages across the world's oceans.", ["Deck officer", "Marine engineer", "Ship captain"], ["Mathematics", "Science"]),
  C("defence", "Defence Officer", "Law & Public Service", "RES", ["PCM", "HUM", "COM", "PCB"], { logic: 0.8, space: 0.6, mech: 0.5 }, ["sports", "physci"], ["adventure", "lead", "secure"], ["NDA (after Class 12)", "CDS / AFCAT (after graduation)"], ["NDA (UPSC) — PCM needed for Air Force & Navy", "CDS", "AFCAT"], [10, 15, 25], "Stable", "Low", ["Physical fitness", "Leadership", "Decision-making", "Teamwork"], "Lead soldiers, sailors or aircrew in training, operations and disaster relief.", ["Army officer", "Naval officer", "Air Force pilot"], []),
  C("sports", "Sports Professional & Coach", "Sports & Fitness", "RSE", ["HUM", "COM", "PCB", "VOC"], { mech: 0.6, space: 0.4 }, ["sports"], ["adventure", "freedom", "help"], ["B.P.Ed", "B.Sc Sports Science", "Coaching certifications"], ["University & SAI admissions"], [2.5, 6, 20], "Moderate", "Low", ["Athletic skill", "Coaching", "Nutrition basics", "Discipline"], "Train hard, compete, analyse performance and coach younger athletes.", ["Athlete", "Coach", "Sports analyst"], []),
  C("social_worker", "Social Worker & NGO Leader", "People & Wellbeing", "SEA", ["HUM"], { verb: 1 }, ["social", "lang"], ["help", "lead"], ["BSW → MSW"], ["CUET-UG", "TISS admission (PG)"], [3, 6, 12], "Moderate", "Low", ["Community work", "Empathy", "Project management", "Advocacy"], "Visit communities, run support programmes and connect families with help and services.", ["Community worker", "NGO programme manager", "Policy advocate"], ["Social Studies"]),
  C("economist", "Economist & Policy Analyst", "Law & Public Service", "ICE", ["COM", "HUM", "PCM"], { num: 1, logic: 1, verb: 0.6 }, ["biz", "maths", "social"], ["discover", "help"], ["BA (Hons) Economics → MA Economics"], ["CUET-UG", "ISI / IGIDR (PG)"], [5, 12, 30], "High", "Medium", ["Economics and statistics", "Research", "Writing reports", "Data tools"], "Study data on prices, jobs and growth and advise governments, banks or companies.", ["Economist", "Policy analyst", "Research associate"], ["Mathematics", "Social Studies"]),
  C("technician", "EV & Electrical Technician", "Skilled Trades", "RCI", ["VOC"], { mech: 1, space: 0.6 }, ["physci", "comp"], ["secure", "freedom"], ["ITI Electrician (2 years)", "Diploma in Electrical / Automobile Engineering"], ["State ITI & polytechnic admissions"], [2, 4, 8], "High", "Low", ["Wiring and safety", "EV systems", "Fault-finding", "Customer service"], "Install and repair electrical systems, EV chargers and batteries — and possibly run your own service.", ["EV technician", "Electrician", "Service centre owner"], []),
  C("product_manager", "Product Manager", "Technology", "EIA", ["PCM", "COM", "HUM"], { logic: 1, verb: 0.8, num: 0.6 }, ["comp", "biz"], ["lead", "create", "money"], ["B.Tech / BBA → MBA", "Any degree + product experience"], ["JEE Main", "IPMAT", "CAT (later)"], [8, 20, 50], "Very high", "Low", ["Understanding users", "Prioritising", "Data and metrics", "Leading without authority"], "Decide what to build next, write the plan and bring engineers, designers and marketers together.", ["Associate product manager", "Product lead", "Chief product officer"]),
  C("digital_marketer", "Digital Marketer & Social Media Manager", "Media & Communication", "EAC", ["COM", "HUM"], { verb: 0.8, num: 0.5 }, ["biz", "comp", "arts"], ["create", "freedom"], ["BBA / BMS / BA + digital marketing certifications"], ["CUET-UG", "IPMAT"], [3, 8, 20], "High", "High", ["Content creation", "SEO and analytics", "Social media", "Copywriting"], "Plan posts, run ads, track results and grow a brand's audience online.", ["Social media manager", "Performance marketer", "SEO specialist"]),
  C("lab_tech", "Medical Lab Technologist", "Healthcare", "ICR", ["PCB", "VOC"], { logic: 0.6, num: 0.5 }, ["bio"], ["secure", "help"], ["B.Sc Medical Lab Technology", "DMLT diploma"], ["State paramedical tests", "Institute tests"], [2.5, 5, 10], "High", "Medium", ["Lab equipment", "Sample testing", "Accuracy", "Hygiene and safety"], "Run blood and tissue tests that help doctors diagnose disease accurately.", ["Lab technologist", "Pathology lab supervisor"], ["Science"]),
  C("actuary", "Actuary", "Finance & Business", "CIE", ["PCM", "COM"], { num: 1.2, logic: 1 }, ["maths", "biz"], ["money", "secure", "discover"], ["B.Sc Actuarial Science / Mathematics / Statistics + IAI exams"], ["ACET (Institute of Actuaries of India)", "CUET-UG"], [6, 20, 50], "High", "Medium", ["Probability and statistics", "Financial maths", "Modelling", "Patience"], "Use maths to measure risk for insurance companies and pension funds.", ["Actuarial analyst", "Risk consultant", "Chief actuary"], ["Mathematics"]),
  // Future-ready careers (growing fast in India to 2030+: AI, semiconductors, clean energy, EVs, space, biotech, digital health)
  C("robotics", "Robotics & Automation Engineer", "Engineering", "RIC", ["PCM"], { mech: 1, logic: 0.9, num: 0.8 }, ["physci", "maths", "comp"], ["discover", "create"], ["B.Tech Mechatronics / Robotics", "B.Tech Mechanical or ECE + robotics electives"], ["JEE Main", "JEE Advanced", "State CETs"], [5, 14, 35], "Very high", "Low", ["Mechanics and electronics", "Programming (Python, C++)", "Sensors and control systems", "Prototyping"], "Design a robot arm for a factory line, program its movements, test it and fix what breaks.", ["Automation engineer", "Robotics programmer", "Controls engineer"], ["Mathematics", "Science"]),
  C("vlsi", "Semiconductor & Chip Design Engineer", "Engineering", "IRC", ["PCM"], { logic: 1, num: 1, space: 0.6 }, ["physci", "maths", "comp"], ["discover", "money", "secure"], ["B.Tech ECE / EEE", "M.Tech VLSI design"], ["JEE Main", "JEE Advanced", "GATE (for M.Tech)"], [8, 20, 50], "Very high", "Low", ["Digital electronics", "Verilog / chip design tools", "Physics of semiconductors", "Careful testing"], "Design and verify a tiny circuit block inside a chip, run simulations and work with fabrication teams.", ["VLSI design engineer", "Verification engineer", "Embedded engineer"], ["Mathematics", "Science"]),
  C("green_energy", "Renewable Energy Engineer", "Engineering", "RIS", ["PCM"], { num: 0.8, mech: 0.9, logic: 0.7 }, ["physci", "maths"], ["help", "discover", "secure"], ["B.Tech Electrical / Energy Engineering", "B.Tech Mechanical + renewable electives"], ["JEE Main", "State CETs"], [4, 12, 28], "Very high", "Low", ["Solar and wind systems", "Electrical engineering", "Project management", "Sustainability thinking"], "Plan a solar park, check site data, design how the panels connect to the grid and track its output.", ["Solar design engineer", "Grid integration engineer", "Energy auditor"], ["Mathematics", "Science"]),
  C("ev_engineer", "Electric Vehicle (EV) Engineer", "Engineering", "RIC", ["PCM"], { mech: 1, num: 0.8, logic: 0.8 }, ["physci", "maths", "comp"], ["discover", "create"], ["B.Tech Mechanical / Electrical / Automobile", "B.Tech EV technology"], ["JEE Main", "State CETs"], [4.5, 13, 30], "Very high", "Low", ["Batteries and power electronics", "Vehicle dynamics", "CAD and simulation", "Testing and safety"], "Test a new battery pack, analyse heat and range data and improve the design with the team.", ["Battery engineer", "Powertrain engineer", "EV service lead"], ["Mathematics", "Science"]),
  C("climate_analyst", "Climate & Sustainability Analyst", "Science & Research", "ISE", ["PCM", "PCB", "HUM", "COM"], { num: 0.8, verb: 0.7, logic: 0.8 }, ["social", "physci", "bio"], ["help", "discover"], ["B.Sc Environmental Science", "BA Geography / Economics + sustainability", "B.Tech + MBA (sustainability)"], ["CUET-UG", "JEE Main"], [4, 12, 30], "Very high", "Low", ["Data and carbon accounting", "Environmental science", "Policy and reporting (ESG)", "Clear communication"], "Measure a company's carbon footprint, suggest cuts and write the sustainability report.", ["ESG analyst", "Carbon consultant", "Climate researcher"], ["Science", "Social Studies"]),
  C("bioinformatics", "Bioinformatics & Genomics Scientist", "Science & Research", "ICR", ["PCB", "PCM"], { logic: 1, num: 0.9 }, ["bio", "comp", "maths"], ["discover", "help"], ["B.Tech Biotechnology / Bioinformatics", "B.Sc Life Sciences + coding", "B.Sc Genetics"], ["CUET-UG", "JEE Main", "IISER Aptitude Test"], [4, 12, 30], "Very high", "Low", ["Biology and genetics", "Python / R programming", "Statistics", "Lab and data skills"], "Analyse DNA data to find genes linked to a disease, using code and statistics.", ["Genomics analyst", "Computational biologist", "Clinical data scientist"], ["Science", "Mathematics"]),
  C("ux_designer", "UX / Product Designer", "Design", "AIE", ["PCM", "COM", "HUM"], { space: 0.9, verb: 0.7, logic: 0.6 }, ["arts", "comp"], ["create", "help", "freedom"], ["B.Des Interaction / UX Design", "B.Des Communication Design", "Any degree + UX portfolio"], ["UCEED", "NID DAT", "NIFT", "University design tests"], [5, 15, 35], "Very high", "Medium", ["User research", "Wireframing and prototyping (Figma)", "Visual design", "Empathy for users"], "Interview users, sketch screens for an app, test a prototype and refine it with engineers.", ["UX designer", "UI designer", "Product designer"], []),
  C("game_dev", "Game Developer & AR/VR Creator", "Technology", "AIR", ["PCM", "HUM", "COM"], { logic: 0.9, space: 0.9, num: 0.6 }, ["comp", "arts", "maths"], ["create", "freedom", "discover"], ["B.Tech CSE (gaming)", "B.Des / B.Sc Game Design", "BCA + Unity/Unreal courses"], ["JEE Main", "UCEED", "University tests"], [4, 12, 30], "High", "Medium", ["Programming (C#, C++)", "Unity / Unreal engines", "3D and level design", "Storytelling"], "Build a game level, script how characters move, fix bugs and playtest with the team.", ["Game programmer", "Level designer", "AR/VR developer"], ["Mathematics", "Computer Science"]),
  C("cloud_devops", "Cloud & DevOps Engineer", "Technology", "ICR", ["PCM", "COM"], { logic: 1, num: 0.7 }, ["comp", "maths"], ["money", "secure", "discover"], ["B.Tech CSE / IT", "BCA → MCA", "B.Sc CS + cloud certifications"], ["JEE Main", "CUET-UG", "State CETs"], [5, 15, 35], "Very high", "Medium", ["Linux and networking", "Cloud platforms", "Automation scripts", "Reliability and security"], "Keep apps used by millions running smoothly: automate deployments, watch dashboards and fix outages.", ["Cloud engineer", "Site reliability engineer", "DevOps engineer"], ["Mathematics", "Computer Science"]),
  C("drone_tech", "Drone (UAV) Engineer & Pilot", "Aviation & Maritime", "RIE", ["PCM", "VOC"], { mech: 1, space: 0.9, logic: 0.6 }, ["physci", "comp", "maths"], ["adventure", "discover"], ["B.Tech Aerospace / Mechatronics", "DGCA-approved Remote Pilot Certificate", "Diploma in drone technology"], ["JEE Main", "DGCA RPTO training"], [3, 9, 20], "Very high", "Low", ["Aerodynamics basics", "Electronics and sensors", "Flight planning and safety", "Mapping software"], "Plan a drone survey of a farm or bridge, fly it safely and turn the images into a map.", ["Drone pilot", "UAV design engineer", "Survey & mapping specialist"], ["Mathematics", "Science"]),
  C("space_scientist", "Space Scientist & Engineer", "Science & Research", "IRC", ["PCM"], { num: 1, logic: 1, space: 0.8 }, ["physci", "maths"], ["discover", "secure"], ["B.Tech at IIST (Avionics / Aerospace)", "B.Sc / BS-MS Physics (IISER, IISc)", "B.Tech Aerospace / ECE"], ["JEE Advanced (IIST)", "IISER Aptitude Test", "IAT", "JEE Main"], [6, 15, 30], "High", "Low", ["Physics and maths", "Programming and simulation", "Electronics", "Patience and precision"], "Analyse data from a satellite, test a component for launch or model an orbit.", ["ISRO scientist/engineer", "Satellite systems engineer", "Astrophysicist"], ["Mathematics", "Science"]),
  C("public_health", "Public Health Professional", "Healthcare", "SIE", ["PCB", "HUM"], { verb: 0.8, num: 0.7, logic: 0.6 }, ["bio", "social"], ["help", "discover", "lead"], ["B.Sc Public Health / Life Sciences → MPH", "MBBS / BDS / Nursing → MPH", "BA Sociology / Economics → MPH"], ["NEET-UG", "CUET-UG"], [4, 10, 25], "High", "Low", ["Epidemiology and data", "Health communication", "Programme management", "Empathy"], "Track a disease outbreak, plan a vaccination drive and explain health advice to communities.", ["Epidemiologist", "Health programme manager", "Health policy analyst"], ["Science"]),
  C("food_tech", "Food Technologist", "Science & Research", "IRC", ["PCB", "PCM"], { logic: 0.7, num: 0.7, mech: 0.5 }, ["bio", "physci"], ["create", "secure", "help"], ["B.Tech Food Technology", "B.Sc Food Science & Nutrition"], ["JEE Main", "CUET-UG", "ICAR (through CUET)", "NIFTEM entrance"], [3.5, 9, 20], "High", "Low", ["Chemistry and microbiology", "Food safety standards (FSSAI)", "Product development", "Quality testing"], "Develop a healthier snack, test its shelf life and check it meets food-safety rules.", ["Product developer", "Quality assurance manager", "Nutrition scientist"], ["Science"]),
  C("ai_policy", "Tech Policy & AI Ethics Specialist", "Law & Public Service", "ESI", ["HUM", "COM", "PCM"], { verb: 1, logic: 0.8 }, ["social", "lang", "comp"], ["help", "lead", "discover"], ["BA LLB / BA Political Science", "BA Public Policy", "B.Tech + MA Public Policy"], ["CLAT", "CUET-UG", "JEE Main"], [5, 14, 35], "Very high", "Low", ["Law and policy", "Understanding of AI and data", "Research and writing", "Debate and negotiation"], "Review how an AI product uses personal data, write guidance for the team and brief policymakers.", ["Tech policy analyst", "Data protection officer", "AI governance lead"], ["English", "Social Studies"]),
];
export const careerById = (id) => CAREERS.find((c) => c.id === id) || null;

/* ------------------------------------------------------------------ courses after Grade 12 */
const K = (id, title, years, streams, exams, careers, note) => ({ id, title, years, streams, exams, careers, note });
export const COURSES = [
  K("btech_robotics", "B.Tech Mechatronics / Robotics & Automation", 4, ["PCM"], ["JEE Main", "State CETs"], ["robotics", "drone_tech", "ev_engineer"], "Mechanics + electronics + coding — the core of factories, drones and EVs."),
  K("btech_vlsi", "B.Tech Electronics (ECE / VLSI)", 4, ["PCM"], ["JEE Main", "JEE Advanced", "State CETs"], ["vlsi", "ece", "space_scientist"], "India's semiconductor mission is creating chip-design and fabrication jobs."),
  K("btech_energy", "B.Tech Electrical / Renewable Energy", 4, ["PCM"], ["JEE Main", "State CETs"], ["green_energy", "ev_engineer"], "Solar, wind, storage and the power grid — central to India's net-zero goals."),
  K("iist", "B.Tech at IIST (Aerospace / Avionics)", 4, ["PCM"], ["JEE Advanced"], ["space_scientist", "aero"], "The Indian Institute of Space Science and Technology feeds ISRO."),
  K("bdes_ux", "B.Des Interaction / UX Design", 4, ["PCM", "COM", "HUM"], ["UCEED", "NID DAT", "NIFT"], ["ux_designer", "designer", "game_dev"], "Design apps and digital products people love to use; a portfolio matters most."),
  K("bsc_env", "B.Sc Environmental Science / Sustainability", 3, ["PCB", "PCM", "HUM"], ["CUET-UG"], ["climate_analyst", "env"], "Climate, ecology and ESG careers — combines science with policy."),
  K("btech_biotech", "B.Tech Biotechnology / Bioinformatics", 4, ["PCB", "PCM"], ["JEE Main", "CUET-UG", "State CETs"], ["bioinformatics", "biotech"], "Biology meets computing — genomics, vaccines and medical research."),
  K("btech_food", "B.Tech Food Technology", 4, ["PCB", "PCM"], ["JEE Main", "CUET-UG", "NIFTEM entrance"], ["food_tech"], "Food processing is one of India's largest industries."),
  K("ba_policy", "BA Public Policy / Political Science", 3, ["HUM", "COM", "PCM"], ["CUET-UG"], ["ai_policy", "civil_services"], "Policy, governance and the rules for new technology."),
  K("btech_cse", "B.Tech Computer Science", 4, ["PCM"], ["JEE Main", "JEE Advanced", "BITSAT", "State CETs"], ["software", "cyber", "product_manager"], "The most popular engineering branch; strong placements and many specialisations."),
  K("btech_ai", "B.Tech AI & Data Science", 4, ["PCM"], ["JEE Main", "State CETs"], ["ai_ds", "software"], "Maths-heavy and fast-growing; also offered as a CSE specialisation."),
  K("btech_core", "B.Tech Core Engineering (Civil / Mech / ECE / EE)", 4, ["PCM"], ["JEE Main", "JEE Advanced", "State CETs"], ["civil", "mech", "ece", "aero"], "Builds infrastructure, machines, chips and energy systems."),
  K("barch", "B.Arch Architecture", 5, ["PCM"], ["NATA", "JEE Main Paper 2"], ["architect"], "Combines art, maths and building science."),
  K("mbbs", "MBBS", 5.5, ["PCB"], ["NEET-UG"], ["doctor"], "Includes a one-year internship; specialisation (MD/MS) follows through NEET-PG."),
  K("bds", "BDS Dentistry", 5, ["PCB"], ["NEET-UG"], ["dentist"], "Includes a one-year internship."),
  K("nursing", "B.Sc Nursing", 4, ["PCB"], ["NEET-UG (many institutes)", "AIIMS & state nursing tests"], ["nurse"], "Strong demand in India and abroad."),
  K("bpharm", "B.Pharm", 4, ["PCB", "PCM"], ["State CETs"], ["pharma"], "Pharmacy practice, industry and research."),
  K("bpt", "BPT Physiotherapy", 4.5, ["PCB"], ["State CETs", "Institute tests"], ["physio"], "Includes a six-month internship."),
  K("bsc_sci", "B.Sc (Physics, Chemistry, Maths, Biology, Biotech…)", 3, ["PCM", "PCB"], ["CUET-UG", "IISER Aptitude Test", "NEST"], ["biotech", "env", "ai_ds"], "Foundation for research, teaching and M.Sc / PhD; IISERs and NISER offer 5-year BS-MS."),
  K("bsc_agri", "B.Sc (Hons) Agriculture", 4, ["PCB", "PCM"], ["CUET-UG (ICAR)", "State agriculture CETs"], ["agri"], "Agri-tech, food security and government agriculture careers."),
  K("bvsc", "B.V.Sc & Animal Husbandry", 5.5, ["PCB"], ["NEET-UG", "State veterinary admissions"], ["vet"], "Veterinary medicine and surgery."),
  K("bcom", "B.Com / B.Com (Hons)", 3, ["COM", "PCM"], ["CUET-UG"], ["ca", "fin_analyst"], "Often taken alongside CA, CS or CMA."),
  K("ca", "Chartered Accountancy (CA)", 4.5, ["COM", "PCM", "HUM", "PCB"], ["CA Foundation (ICAI)"], ["ca"], "Open to all streams; Commerce makes the Foundation easier. Includes practical articleship."),
  K("bba", "BBA / BMS (and IPM 5-year at IIMs)", 3, ["COM", "HUM", "PCM", "PCB"], ["IPMAT", "CUET-UG", "NPAT / SET"], ["marketing", "hr", "entrepreneur", "product_manager"], "Management foundation; many go on to an MBA."),
  K("ba_eco", "BA (Hons) Economics", 3, ["COM", "HUM", "PCM"], ["CUET-UG"], ["economist", "fin_analyst"], "Maths in Class 12 is required or preferred at top colleges."),
  K("llb", "Integrated Law (BA LLB / BBA LLB)", 5, ["HUM", "COM", "PCM", "PCB"], ["CLAT", "AILET", "MH CET Law"], ["lawyer"], "National Law Universities admit through CLAT."),
  K("ba_psy", "BA / B.Sc Psychology", 3, ["HUM", "PCB", "COM", "PCM"], ["CUET-UG"], ["psych", "hr"], "A master's degree is needed to practise; clinical work needs an RCI licence."),
  K("bjmc", "BA Journalism & Mass Communication", 3, ["HUM", "COM", "PCM", "PCB"], ["CUET-UG", "Institute tests"], ["journalist", "film", "digital_marketer"], "Reporting, film, advertising, PR and digital media."),
  K("bdes", "B.Des Design (Communication, Product, Fashion, UX)", 4, ["HUM", "COM", "PCM", "PCB"], ["NID DAT", "UCEED", "NIFT"], ["designer", "fashion", "animator"], "Portfolio and creativity matter as much as marks."),
  K("bhm", "B.Sc Hospitality & Hotel Administration", 3, ["HUM", "COM", "PCM", "PCB"], ["NCHM JEE"], ["hotel", "chef"], "Hotels, airlines, cruise lines and events."),
  K("itep", "Integrated Teacher Education (ITEP B.A./B.Sc. B.Ed.)", 4, ["HUM", "PCM", "PCB", "COM"], ["NCET"], ["teacher"], "Become a qualified school teacher in four years."),
  K("bsw", "Bachelor of Social Work (BSW)", 3, ["HUM", "COM", "PCB", "PCM"], ["CUET-UG"], ["social_worker"], "Community development, NGOs and CSR."),
  K("nda", "NDA — Defence Officer Training", 3, ["PCM", "HUM", "COM", "PCB"], ["NDA (UPSC) — Physics & Maths needed for Air Force and Navy wings"], ["defence"], "Free training with a degree and a commission as an officer."),
  K("cpl", "Commercial Pilot Licence", 1.5, ["PCM"], ["IGRUA entrance", "Airline cadet programmes", "DGCA exams & Class 1 medical"], ["pilot"], "Physics and Maths in Class 12 are mandatory; training is expensive — look for cadet programmes."),
  K("nautical", "B.Sc Nautical Science / B.Tech Marine Engineering", 3, ["PCM"], ["IMU CET"], ["merchant_navy"], "Sea-going careers with long contracts."),
  K("bca", "BCA (Computer Applications)", 3, ["PCM", "COM"], ["CUET-UG", "University tests"], ["software", "cyber"], "A route into IT without JEE; Maths in Class 12 is often required."),
  K("actuarial", "B.Sc Actuarial Science + IAI exams", 3, ["PCM", "COM"], ["ACET", "CUET-UG"], ["actuary"], "Professional exams can be taken alongside any maths-heavy degree."),
];

/* ------------------------------------------------------------------ opportunities */
export const EXAMS = [
  { name: "JEE Main", by: "NTA", for: "Engineering (NITs, IIITs, many colleges); gateway to JEE Advanced", when: "Twice a year — Class 12", streams: ["PCM"] },
  { name: "JEE Advanced", by: "IITs", for: "Admission to the IITs", when: "After JEE Main — Class 12", streams: ["PCM"] },
  { name: "NEET-UG", by: "NTA", for: "MBBS, BDS, AYUSH, veterinary and many nursing seats", when: "Once a year — Class 12", streams: ["PCB"] },
  { name: "CUET-UG", by: "NTA", for: "Central and many state & private universities — almost every subject", when: "Once a year — Class 12", streams: ["PCM", "PCB", "COM", "HUM"] },
  { name: "CLAT", by: "Consortium of NLUs", for: "5-year integrated law at National Law Universities", when: "Once a year — Class 12", streams: ["HUM", "COM", "PCM", "PCB"] },
  { name: "NID DAT / UCEED / NIFT", by: "NID · IIT Bombay · NIFT", for: "Design degrees (B.Des)", when: "Once a year — Class 12", streams: ["HUM", "COM", "PCM", "PCB"] },
  { name: "NATA", by: "Council of Architecture", for: "B.Arch admissions", when: "Several attempts a year — Class 12", streams: ["PCM"] },
  { name: "IPMAT", by: "IIM Indore / IIM Rohtak", for: "5-year integrated management programmes", when: "Once a year — Class 12", streams: ["COM", "HUM", "PCM", "PCB"] },
  { name: "CA Foundation", by: "ICAI", for: "First level of Chartered Accountancy", when: "Register after Class 10; sit after Class 12", streams: ["COM", "PCM", "HUM", "PCB"] },
  { name: "NDA", by: "UPSC", for: "Army, Navy and Air Force officer training", when: "Twice a year — Class 12 (age limits apply)", streams: ["PCM", "HUM", "COM", "PCB"] },
  { name: "NCHM JEE", by: "NTA", for: "Hotel management institutes", when: "Once a year — Class 12", streams: ["HUM", "COM", "PCM", "PCB"] },
  { name: "Science & Maths Olympiads", by: "HBCSE (national) · SOF and others", for: "Recognition, camps and international olympiad selection", when: "Every year — from Class 5 (SOF) and Class 8–12 (HBCSE)", streams: ["PCM", "PCB"] },
];
export const SCHOLARSHIPS = [
  { name: "NMMS — National Means-cum-Merit Scholarship", for: "Class 8 students from families below the income limit; support from Class 9 to 12", grades: [8], link: "scholarships.gov.in" },
  { name: "INSPIRE-SHE (DST)", for: "Top-ranked Class 12 students who take natural or basic sciences at college", grades: [12], link: "online-inspire.gov.in" },
  { name: "Central Sector Scheme of Scholarships", for: "Meritorious Class 12 students from families below the income limit, for college", grades: [12], link: "scholarships.gov.in" },
  { name: "AICTE Pragati & Saksham", for: "Girl students and students with disabilities in AICTE-approved technical degrees or diplomas", grades: [12], link: "aicte-india.org" },
  { name: "Post-Matric Scholarships (central & state)", for: "SC, ST, OBC, minority and other eligible students in Class 11 and beyond", grades: [10, 11, 12], link: "scholarships.gov.in" },
  { name: "Olympiad merit awards", for: "Medals, certificates and scholarships for top performers in national olympiads", grades: [5, 6, 7, 8, 9, 10, 11, 12], link: "olympiads.hbcse.tifr.res.in" },
];
export const OPPORTUNITY_NOTE = "Dates, eligibility and amounts change every year — always confirm on the official website before applying.";

/* ------------------------------------------------------------------ explorer clusters (Grades 5–7) */
export const CLUSTERS = {
  R: { title: "Builders & Makers", examples: ["Engineer", "Pilot", "Chef", "Athlete", "Farmer-scientist"], activities: ["Robotics or Lego club", "Model-making and science fair builds", "A sport you can practise every week"] },
  I: { title: "Scientists & Investigators", examples: ["Doctor", "Scientist", "Data scientist", "Astronomer", "Detective"], activities: ["Science or maths olympiad", "Coding club", "A nature journal or simple home experiments"] },
  A: { title: "Artists & Creators", examples: ["Designer", "Animator", "Writer", "Musician", "Architect"], activities: ["Art, music or drama club", "Write and illustrate a short story", "Make a short video or comic"] },
  S: { title: "Helpers & Teachers", examples: ["Teacher", "Nurse", "Psychologist", "Social worker", "Coach"], activities: ["Peer buddy or reading-helper programme", "A community or eco-club project", "Look after a class plant or pet"] },
  E: { title: "Leaders & Entrepreneurs", examples: ["Business founder", "Lawyer", "Manager", "Journalist", "Politician"], activities: ["Debate or Model UN", "Run a stall at the school fair", "Class monitor or house captain"] },
  C: { title: "Organisers & Planners", examples: ["Accountant", "Banker", "Librarian", "Data analyst", "Project manager"], activities: ["Plan a class event budget", "Chess or quiz club", "Keep a reading log or savings chart"] },
};

/* ------------------------------------------------------------------ wellbeing (counsellor screening) */
export const DOMAINS = [
  { key: "mood", name: "Mood & feelings" }, { key: "anxiety", name: "Worry & stress" }, { key: "social", name: "Friendships" },
  { key: "family", name: "Family & home" }, { key: "academic", name: "School & studies" }, { key: "safety", name: "Feeling safe" },
];
export const CONCERNS = ["Exam stress", "Academic decline", "Stream choice", "Career undecided", "Family pressure", "Peer conflict", "Low mood", "Attendance", "Sleep", "Self-confidence", "Bullying"];
export const HELPLINES = [
  { name: "Tele-MANAS (national mental health helpline)", number: "14416" },
  { name: "Emergency", number: "112" },
  { name: "Childline", number: "1098" },
];

/* ------------------------------------------------------------------ 2030+ outlook (indicative)
   Grounded in the WEF Future of Jobs Report 2025 for India (big data, AI/ML, fintech, software and
   security roles growing fastest; green transition and care roles growing), national missions
   (semiconductors, green hydrogen, EV, space) and healthcare demand. Used to flag "future-ready" careers. */
export const FUTURE = {
  ai_ds: "Among India's fastest-growing roles to 2030 as every sector adopts AI.",
  software: "Demand stays strong; developers who use AI tools well will lead.",
  cyber: "Security specialists are among the fastest-growing roles as everything moves online.",
  cloud_devops: "Cloud adoption keeps expanding across Indian businesses and government.",
  fin_analyst: "Fintech and data-driven finance are growing quickly in India.",
  robotics: "Factory automation and robotics are expanding with 'Make in India'.",
  vlsi: "India's Semiconductor Mission is building chip design and fabrication capacity.",
  green_energy: "India's 500 GW renewable target needs many energy engineers.",
  ev_engineer: "EV adoption targets are creating battery, motor and charging jobs.",
  climate_analyst: "Environmental stewardship is one of the fastest-growing skills worldwide.",
  bioinformatics: "Genomics and precision medicine are growing with cheaper DNA sequencing.",
  ux_designer: "Every app and digital service needs designers who understand users.",
  game_dev: "India's gaming and AR/VR market is one of the fastest growing in the world.",
  drone_tech: "Drone rules liberalised in 2021; agriculture, mapping and delivery are scaling up.",
  space_scientist: "Space is opening to private companies, alongside ISRO's expanding missions.",
  public_health: "Health systems need epidemiologists, data and programme managers.",
  nurse: "Care roles are among the largest-growing jobs globally.",
  psych: "Awareness of mental health is driving demand for qualified psychologists.",
  ai_policy: "New AI and data-protection laws need people who understand both tech and law.",
  product_manager: "Tech products are multiplying; PMs connect users, design and engineering.",
  digital_marketer: "Digital advertising keeps growing as India comes online.",
  food_tech: "Processed food and nutrition science are growing with food-safety standards.",
  physio: "An ageing population and sports science are raising demand.",
  technician: "Skilled EV, solar and electronics technicians are in short supply.",
};

/* ------------------------------------------------------------------ CBSE: Class 11 subject planning
   CBSE Senior Secondary scheme: five subjects (English/a language + four electives), an optional sixth.
   Skill electives listed are offered by CBSE; availability depends on the school. Indicative guidance. */
const CBSE_STREAM = {
  PCM: { core: ["English Core", "Physics", "Chemistry", "Mathematics"], fifth: ["Computer Science", "Informatics Practices", "Artificial Intelligence (skill)", "Physical Education", "Economics"] },
  PCB: { core: ["English Core", "Physics", "Chemistry", "Biology"], fifth: ["Mathematics (keeps engineering open — PCMB)", "Psychology", "Physical Education", "Biotechnology"] },
  COM: { core: ["English Core", "Accountancy", "Business Studies", "Economics"], fifth: ["Mathematics or Applied Mathematics", "Informatics Practices", "Financial Market Management (skill)", "Entrepreneurship"] },
  HUM: { core: ["English Core", "History", "Political Science", "Geography or Sociology"], fifth: ["Psychology", "Economics", "Fine Arts / Music", "Mass Media Studies (skill)", "Applied Mathematics", "Legal Studies"] },
  VOC: { core: ["Polytechnic diploma or ITI trade after Class 10"], fifth: ["Or stay in school with two CBSE skill subjects: Information Technology, Electronics & Hardware, Automotive, Beauty & Wellness, Tourism"] },
};
export function CBSE_PLAN(streamKeys, careers = []) {
  const plans = streamKeys.map((k) => ({ stream: k, name: STREAMS.find((s) => s.key === k)?.name || k, ...CBSE_STREAM[k] }));
  const notes = [
    "In Class 10, take Standard Mathematics (041) if Science (PCM) or Mathematics in Class 11 is possible — students who take Basic Mathematics (241) are generally limited to Applied Mathematics in Class 11.",
    "CBSE lets you add a sixth subject, often a skill subject such as Artificial Intelligence, Information Technology or Physical Activity Trainer — a low-pressure way to test an interest.",
    "Most degree courses check the Class 12 subject list (e.g. Mathematics for B.Tech/BCA/Economics Honours, Biology for NEET). Check the course page before you lock subjects.",
    "CUET-UG lets students from any stream apply to central universities in many subjects, so a stream choice narrows options less than it used to.",
  ];
  if (careers.some((c) => /design|architect|ux|animator|fashion/i.test(c.id + c.title))) notes.push("For design or architecture, start a sketchbook and portfolio in Class 11 — NID, NIFT, UCEED and NATA test drawing and creativity.");
  return { plans, notes };
}
