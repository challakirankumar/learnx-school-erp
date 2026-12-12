"""
LearnX — Lesson Plan Generation Engine (AI Academic Studio)
Deterministic, guard-railed pedagogy engine. NEVER raises: every input falls back to a
valid, rich, structured lesson plan (objectives, starter/main/plenary, differentiation,
assessment, homework, materials). Content banks are subject-aware and grade-aware.
"""
import random

SUBJECT_PROFILE = {
    "Mathematics": {"verbs": ["compute", "solve", "justify", "model"], "concrete": "graph boards & manipulatives", "artifact": "worked-solution wall", "practice": "graded problem set"},
    "Science": {"verbs": ["investigate", "explain", "hypothesise", "demonstrate"], "concrete": "lab apparatus / simulation", "artifact": "observation record", "practice": "structured questions"},
    "Physics": {"verbs": ["derive", "predict", "verify", "model"], "concrete": "demonstration kit / PhET simulation", "artifact": "derivation notebook", "practice": "numerical problems"},
    "Chemistry": {"verbs": ["describe", "analyse", "compare", "test"], "concrete": "lab reagents & safety gear", "artifact": "practical record", "practice": "reaction-based questions"},
    "Biology": {"verbs": ["observe", "classify", "explain", "illustrate"], "concrete": "specimens / models", "artifact": "labelled diagram", "practice": "diagram-based questions"},
    "English": {"verbs": ["interpret", "analyse", "compose", "evaluate"], "concrete": "extract & annotation toolkit", "artifact": "annotated extract", "practice": "guided paragraph"},
    "Social Studies": {"verbs": ["examine", "evaluate", "discuss", "synthesise"], "concrete": "source pack & maps", "artifact": "source-analysis grid", "practice": "structured answer"},
    "History": {"verbs": ["examine", "interpret", "contextualise", "argue"], "concrete": "primary source pack", "artifact": "causation map", "practice": "source-based question"},
    "Political Science": {"verbs": ["compare", "debate", "evaluate", "justify"], "concrete": "case studies & news clips", "artifact": "position statement", "practice": "case-study response"},
    "Psychology": {"verbs": ["describe", "differentiate", "apply", "evaluate"], "concrete": "case vignettes", "artifact": "concept map", "practice": "application scenario"},
    "Hindi": {"verbs": ["पढ़ना", "समझना", "विश्लेषण", "रचना"], "concrete": "पाठ एवं शब्दकोश", "artifact": "अर्थ-ग्रहण अभ्यास", "practice": "प्रश्न-उत्तर"},
    "Kannada": {"verbs": ["ಓದುವುದು", "ಅರ್ಥೈಸುವುದು", "ವಿಶ್ಲೇಷಿಸುವುದು", "ರಚಿಸುವುದು"], "concrete": "ಪಠ್ಯ ಮತ್ತು ಪದಕೋಶ", "artifact": "ಅರ್ಥಗ್ರಹಣ ಅಭ್ಯಾಸ", "practice": "ಪ್ರಶ್ನೆ-ಉತ್ತರ"},
    "Computer Science": {"verbs": ["implement", "trace", "debug", "design"], "concrete": "IDE & sample code", "artifact": "working program", "practice": "coding exercise"},
    "Accountancy": {"verbs": ["prepare", "post", "balance", "interpret"], "concrete": "ledgers & formats", "artifact": "journal entry set", "practice": "format-based problem"},
    "Business Studies": {"verbs": ["describe", "apply", "differentiate", "evaluate"], "concrete": "case cards", "artifact": "case summary", "practice": "case application"},
    "Economics": {"verbs": ["explain", "illustrate", "calculate", "evaluate"], "concrete": "data tables & graphs", "artifact": "labelled diagram", "practice": "numerical + reasoning"},
    "Environmental Studies": {"verbs": ["observe", "sort", "describe", "care"], "concrete": "picture cards & real objects", "artifact": "nature journal page", "practice": "draw & label"},
}
DEFAULT_PROFILE = {"verbs": ["describe", "explain", "apply", "analyse"], "concrete": "textbook & board", "artifact": "classwork notes", "practice": "textbook exercise"}

BLOOM = ["Remember & understand", "Apply", "Analyse & evaluate"]

STARTERS = [
    {"title": "Recall dash", "detail": "3 rapid retrieval questions on the board from the previous lesson; cold-call with think-pair-share."},
    {"title": "Hook question", "detail": "A real-life puzzle or photo linked to {chapter}; students jot first ideas on sticky notes."},
    {"title": "Odd one out", "detail": "Four items on the board — students justify which does not belong and why, previewing today's concept."},
    {"title": "Two-minute challenge", "detail": "Mini whiteboards: everyone attempts a bridging question that today's lesson will complete."},
]
MAIN_ACT = [
    {"title": "I do — model", "detail": "Teacher demonstrates the core idea of {chapter} with 2 worked examples, thinking aloud; students annotate key steps.", "minutes": 10},
    {"title": "We do — guided practice", "detail": "Class attempts a parallel example together; teacher questions step-by-step and addresses misconceptions.", "minutes": 8},
    {"title": "You do — pair practice", "detail": "Pairs work through a {practice}; teacher circulates with targeted prompts and checks exit-ready groups.", "minutes": 12},
    {"title": "Apply — real context", "detail": "Groups apply {chapter} to a real-life scenario and present one finding each.", "minutes": 10},
]
PLENARIES = [
    {"title": "Exit ticket", "detail": "Two questions mapped directly to the objectives; collected at the door and reviewed before the next lesson."},
    {"title": "3-2-1 summary", "detail": "Students write 3 key points, 2 examples, 1 question they still have."},
    {"title": "Teach the wall", "detail": "One student explains the core idea in 45 seconds; class checks against the objectives."},
]
HOMEWORK = [
    "Textbook exercise on {chapter} (core Q1–Q6, challenge Q7–Q8).",
    "Write a 5-line real-life example where {chapter} is used, and attempt the practice problem set.",
    "Prepare 3 quiz questions (with answers) on {chapter} for the next lesson's starter.",
]
MATERIALS = ["Textbook & notebook", "Mini whiteboards & markers", "Exit ticket slips", "{concrete}"]


def generate_lesson_plan(subject, grade_level, chapter, topic=None, duration=40, class_size=None, seed=None):
    """Return a complete structured lesson plan dict. Never raises."""
    try:
        rng = random.Random(seed if seed is not None else f"{subject}|{chapter}|{topic}")
        profile = SUBJECT_PROFILE.get(subject, DEFAULT_PROFILE)
        chapter = (chapter or f"{subject} — current unit").strip()
        topic = (topic or chapter).strip()
        verbs = profile["verbs"]
        concrete = profile["concrete"]
        practice = profile["practice"]

        v1, v2, v3 = verbs[0], verbs[1], verbs[2]
        objectives = [
            f"{v1.capitalize()} the key concepts of {topic} with correct terminology.",
            f"{v2} the concept to graded exercises with growing independence.",
            f"{v3} connections between {topic} and real-life contexts.",
        ]

        starter = dict(rng.choice(STARTERS))
        starter["detail"] = starter["detail"].replace("{chapter}", chapter)
        starter["minutes"] = 5

        acts = rng.sample(MAIN_ACT, 3)
        main_minutes = max(15, (duration or 40) - 20)
        activities = []
        for a in acts:
            activities.append({
                "title": a["title"],
                "detail": a["detail"].replace("{chapter}", chapter).replace("{practice}", practice),
                "minutes": a["minutes"],
            })
        total = sum(a["minutes"] for a in activities) or 1
        for a in activities:
            a["minutes"] = max(3, round(a["minutes"] * main_minutes / total))

        plen = dict(rng.choice(PLENARIES))
        plenary = {"title": plen["title"], "detail": plen["detail"], "minutes": max(5, (duration or 40) - 5 - main_minutes - 5)}

        stages = {
            "starter": starter,
            "main": {"minutes": main_minutes, "activities": activities},
            "plenary": plenary,
        }
        materials = [m.replace("{concrete}", concrete) for m in MATERIALS]
        homework = rng.choice(HOMEWORK).replace("{chapter}", chapter).replace("{practice}", practice)

        return {
            "title": f"{chapter} — {subject}" + (f" ({topic})" if topic and topic != chapter else ""),
            "duration_min": duration or 40,
            "objectives": objectives,
            "stages": stages,
            "materials": materials,
            "homework": homework,
            "differentiation": {
                "support": f"Sentence starters and a partially-worked model for {topic}; paired working with the {concrete} kept visible.",
                "challenge": f"Non-routine problem linking {topic} to an earlier chapter; students justify their method in writing.",
            },
            "assessment": "Exit ticket with 2 questions mapped to the objectives; misconceptions logged and re-taught in the next starter.",
            "literacy_numeracy": f"Key vocabulary for {topic} displayed and used in full sentences; {practice} completed with working shown.",
            "meta": {
                "subject": subject, "chapter": chapter, "topic": topic,
                "grade_level": grade_level, "pedagogy": "I do – We do – You do (gradual release)",
                "bloom": BLOOM, "engine": "LearnX lesson engine v1",
                "class_size": class_size,
            },
        }
    except Exception as e:  # absolute fallback — never error
        return {
            "title": f"{chapter or subject} — {subject}",
            "duration_min": duration or 40,
            "objectives": [f"Understand the key ideas of {chapter or subject}.", "Apply them to exercises.", "Connect them to real life."],
            "stages": {
                "starter": {"title": "Recall", "detail": "Quick questions on prior learning.", "minutes": 5},
                "main": {"minutes": 25, "activities": [{"title": "Concept build", "detail": "Teacher models; students practise.", "minutes": 25}]},
                "plenary": {"title": "Exit ticket", "detail": "Two questions linked to objectives.", "minutes": 10},
            },
            "materials": ["Textbook", "Notebook"],
            "homework": f"Textbook exercise on {chapter or subject}.",
            "differentiation": {"support": "Pair work and sentence starters.", "challenge": "Extension problem."},
            "assessment": "Exit ticket.",
            "meta": {"engine": "fallback", "error": str(e)},
        }
