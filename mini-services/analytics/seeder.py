#!/usr/bin/env python3
"""
LearnX School Management System — Database Seeder
Silver Oak High School: 2500 students, 150 teachers, grades 1-12, full academic data.
Creates /home/z/my-project/db/school.db (SQLite, WAL mode) with realistic interconnected data.
"""
import sqlite3, random, hashlib, os
from datetime import date, datetime, timedelta

random.seed(20261014)

DB_PATH = "/home/z/my-project/db/school.db"
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

def now_iso():
    return datetime.now().isoformat(timespec="seconds")

def hash_password(password: str, salt: str = None):
    salt = salt or os.urandom(8).hex()
    h = hashlib.sha256((salt + password).encode()).hexdigest()
    return f"{salt}:{h}"

TODAY = date(2026, 10, 14)  # deterministic "today" anchor

# ---------------------------------------------------------------- name pools
BOY_NAMES = ["Aarav","Vivaan","Aditya","Vihaan","Arjun","Sai","Reyansh","Krishna","Ishaan","Rudra","Ayaan","Tanish","Kabir","Aryan","Ved","Dhruv","Rohan","Karan","Nikhil","Rahul","Siddharth","Varun","Adarsh","Anil","Bharat","Chirag","Devansh","Farhan","Gaurav","Harsh","Imran","Jatin","Kunal","Lakshya","Manav","Nitin","Omkar","Pranav","Qasim","Ritesh"]
GIRL_NAMES = ["Ananya","Diya","Aadhya","Sanvi","Pari","Anika","Navya","Myra","Aarohi","Ira","Saanvi","Tanvi","Riya","Kiara","Mihi","Prisha","Sara","Aisha","Bhavya","Charvi","Divya","Esha","Fatima","Gauri","Hiral","Isha","Jiya","Kavya","Lavanya","Meera","Nisha","Ojaswini","Piya","Ruhi","Sneha","Tara","Uhika","Vanya","Yashika","Zara"]
SURNAMES = ["Sharma","Verma","Patel","Reddy","Rao","Iyer","Nair","Gupta","Mehta","Joshi","Kulkarni","Desai","Chauhan","Singh","Kumar","Das","Bose","Malhotra","Kapoor","Chopra","Banerjee","Mukherjee","Pillai","Menon","Shetty","Hegde","Rai","Naidu","Goud","Shah","Jain","Agarwal","Bansal","Goel","Khanna","Sethi","Bhat","Kamath","Pai","Prabhu","Naik","Kadam","Pawar","Jadhav","Thakur","Pandey","Yadav","Mishra","Tiwari","Saxena"]
LOCALITIES = ["Indiranagar","Koramangala","Whitefield","Jayanagar","Basavanagudi","Malleshwaram","HSR Layout","BTM Layout","Electronic City","Hebbal","Yelahanka","Marathahalli","Rajajinagar","Vijayanagar","Banashankari","Sarjapur Road","Kundalahalli","KR Puram","Ulsoor","Frazer Town"]
BLOOD = ["A+","B+","O+","AB+","A-","B-","O-","AB-"]
HOUSES = ["Agni","Akash","Prithvi","Vayu"]
QUALIFICATIONS = ["M.Sc, B.Ed","M.A, B.Ed","B.Sc, B.Ed","M.Com, B.Ed","MCA","B.Tech, B.Ed","M.A, M.Phil","B.P.Ed, M.P.Ed","M.F.A","B.F.A","MBA"]
COLORS = ["#6366f1","#8b5cf6","#ec4899","#f97316","#10b981","#0ea5e9","#f43f5e","#14b8a6"]

DEPARTMENTS = ["Mathematics","Science","English","Social Studies","Hindi","Kannada","Computer Science","Physical Education","Arts & Music","Commerce","Administration"]

ALL_SUBJECTS = [
    ("English","ENG","CORE",100),("Mathematics","MAT","CORE",100),("Science","SCI","CORE",100),
    ("Social Studies","SST","CORE",100),("Hindi","HIN","LANGUAGE",100),("Kannada","KAN","LANGUAGE",100),
    ("Environmental Studies","EVS","CORE",100),("Computer Science","CSC","CORE",100),
    ("Physical Education","PHY_ED","ACTIVITY",50),("Art","ART","ACTIVITY",50),("Music","MUS","ACTIVITY",50),
    ("Physics","PHY","CORE",100),("Chemistry","CHE","CORE",100),("Biology","BIO","CORE",100),
    ("Accountancy","ACC","CORE",100),("Business Studies","BST","CORE",100),("Economics","ECO","CORE",100),
    ("History","HIS","CORE",100),("Political Science","POL","CORE",100),("Psychology","PSY","CORE",100),
]
SUBJECT_BY_CODE = {s[1]: s for s in ALL_SUBJECTS}

DEPT_SUBJECTS = {
    "Mathematics": ["MAT"],
    "Science": ["SCI","PHY","CHE","BIO"],
    "English": ["ENG"],
    "Social Studies": ["SST","HIS","POL","EVS"],
    "Hindi": ["HIN"],
    "Kannada": ["KAN"],
    "Computer Science": ["CSC"],
    "Physical Education": ["PHY_ED"],
    "Arts & Music": ["ART","MUS","PSY"],
    "Commerce": ["ACC","BST","ECO"],
    "Administration": [],
}

def subjects_for_grade(level: int, stream: str = None):
    if level <= 5:
        return ["ENG","MAT","EVS","HIN","CSC","PHY_ED","ART","MUS"]
    if level <= 8:
        return ["ENG","MAT","SCI","SST","HIN","KAN","CSC","PHY_ED","ART"]
    if level <= 10:
        return ["ENG","MAT","SCI","SST","HIN","CSC","PHY_ED"]
    if stream == "Science":
        return ["ENG","PHY","CHE","MAT","CSC","PHY_ED"]
    if stream == "Commerce":
        return ["ENG","ACC","BST","ECO","MAT","PHY_ED"]
    return ["ENG","HIS","POL","ECO","PSY","PHY_ED"]

STREAMS_11_12 = ["Science","Science","Commerce","Humanities"]

def school_days_back(n_days: int):
    days, d = [], TODAY
    while len(days) < n_days:
        if d.weekday() < 5:
            days.append(d)
        d -= timedelta(days=1)
    return list(reversed(days))

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL, teacher_id INTEGER,
  avatar_color TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT, expires_at TEXT
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS departments (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE IF NOT EXISTS academic_years (
  id INTEGER PRIMARY KEY, name TEXT, start_date TEXT, end_date TEXT, is_current INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY, employee_no TEXT UNIQUE, first_name TEXT, last_name TEXT, full_name TEXT,
  gender TEXT, email TEXT, phone TEXT, department_id INTEGER, designation TEXT,
  qualification TEXT, joining_date TEXT, experience_years INTEGER, status TEXT DEFAULT 'ACTIVE',
  specialty TEXT
);
CREATE TABLE IF NOT EXISTS grades (id INTEGER PRIMARY KEY, level INTEGER UNIQUE, name TEXT);
CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY, grade_id INTEGER NOT NULL, name TEXT, capacity INTEGER,
  class_teacher_id INTEGER, room TEXT, stream TEXT
);
CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY, name TEXT, code TEXT UNIQUE, type TEXT, max_marks INTEGER
);
CREATE TABLE IF NOT EXISTS class_subjects (
  id INTEGER PRIMARY KEY, section_id INTEGER NOT NULL, subject_id INTEGER NOT NULL, teacher_id INTEGER
);
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY, admission_no TEXT UNIQUE, roll_no INTEGER, first_name TEXT, last_name TEXT,
  full_name TEXT, gender TEXT, dob TEXT, blood_group TEXT, guardian_name TEXT, guardian_relation TEXT,
  guardian_phone TEXT, guardian_email TEXT, address TEXT, city TEXT, admission_date TEXT,
  section_id INTEGER NOT NULL, status TEXT DEFAULT 'ACTIVE', transport INTEGER DEFAULT 0,
  bus_route_id INTEGER, category TEXT, house TEXT, photo_color TEXT
);
CREATE TABLE IF NOT EXISTS attendance_sessions (
  id INTEGER PRIMARY KEY, section_id INTEGER NOT NULL, session_date TEXT NOT NULL,
  submitted_by INTEGER, submitted_at TEXT, status TEXT, reviewed_by INTEGER, reviewed_at TEXT,
  total INTEGER, present INTEGER, absent INTEGER, late INTEGER, remarks TEXT,
  UNIQUE(section_id, session_date)
);
CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
  status TEXT NOT NULL, remarks TEXT, UNIQUE(session_id, student_id)
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY, name TEXT, term TEXT, academic_year_id INTEGER,
  start_date TEXT, end_date TEXT, status TEXT
);
CREATE TABLE IF NOT EXISTS marks (
  id INTEGER PRIMARY KEY, exam_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
  subject_id INTEGER NOT NULL, marks_obtained REAL, max_marks INTEGER, grade TEXT,
  remarks TEXT, entered_by INTEGER, entered_at TEXT,
  UNIQUE(exam_id, student_id, subject_id)
);
CREATE TABLE IF NOT EXISTS fee_structures (
  id INTEGER PRIMARY KEY, grade_id INTEGER, academic_year_id INTEGER,
  tuition_annual REAL, activities_annual REAL, transport_annual REAL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, invoice_no TEXT UNIQUE, student_id INTEGER NOT NULL, term TEXT,
  tuition REAL, transport REAL, activities REAL, amount REAL, paid_amount REAL DEFAULT 0,
  due_date TEXT, issued_date TEXT, status TEXT
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL, receipt_no TEXT UNIQUE,
  amount REAL, method TEXT, paid_at TEXT, recorded_by INTEGER
);
CREATE TABLE IF NOT EXISTS admissions (
  id INTEGER PRIMARY KEY, application_no TEXT UNIQUE, student_name TEXT, gender TEXT, dob TEXT,
  grade_applied_id INTEGER, guardian_name TEXT, phone TEXT, email TEXT, source TEXT,
  status TEXT, applied_at TEXT, notes TEXT, flag TEXT
);
CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY, teacher_id INTEGER, leave_type TEXT, from_date TEXT, to_date TEXT,
  reason TEXT, status TEXT, applied_at TEXT, reviewed_by INTEGER
);
CREATE TABLE IF NOT EXISTS bus_routes (
  id INTEGER PRIMARY KEY, name TEXT, driver TEXT, driver_phone TEXT, vehicle_no TEXT,
  capacity INTEGER, stops TEXT, wing TEXT
);
CREATE TABLE IF NOT EXISTS bus_trips (
  id INTEGER PRIMARY KEY, route_id INTEGER, trip_date TEXT, shift TEXT, status TEXT,
  departure TEXT, eta TEXT, students_onboard INTEGER
);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY, title TEXT, body TEXT, audience TEXT, priority TEXT,
  posted_by INTEGER, posted_at TEXT, status TEXT DEFAULT 'ACTIVE'
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_role TEXT, title TEXT, body TEXT, type TEXT,
  ref_module TEXT, ref_id INTEGER, is_read INTEGER DEFAULT 0, created_at TEXT
);
CREATE TABLE IF NOT EXISTS timetable_slots (
  id INTEGER PRIMARY KEY, section_id INTEGER, day TEXT, period INTEGER,
  subject_id INTEGER, teacher_id INTEGER, start_time TEXT, end_time TEXT
);
CREATE TABLE IF NOT EXISTS lms_content (
  id INTEGER PRIMARY KEY, section_id INTEGER, subject_id INTEGER, title TEXT, type TEXT,
  body TEXT, due_date TEXT, created_by INTEGER, created_at TEXT
);
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY, user_name TEXT, action TEXT, module TEXT, details TEXT, created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_students_section ON students(section_id);
CREATE INDEX IF NOT EXISTS idx_students_name ON students(full_name);
CREATE INDEX IF NOT EXISTS idx_att_rec_session ON attendance_records(session_id);
CREATE INDEX IF NOT EXISTS idx_att_rec_student ON attendance_records(student_id);
CREATE INDEX IF NOT EXISTS idx_marks_student ON marks(student_id);
CREATE INDEX IF NOT EXISTS idx_marks_exam ON marks(exam_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_invoices_student ON invoices(student_id);
CREATE INDEX IF NOT EXISTS idx_tt_section ON timetable_slots(section_id);
CREATE INDEX IF NOT EXISTS idx_cs_section ON class_subjects(section_id);
CREATE INDEX IF NOT EXISTS idx_lms_section ON lms_content(section_id);
"""

def seed():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    for suffix in ("-wal","-shm"):
        p = DB_PATH + suffix
        if os.path.exists(p): os.remove(p)
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA)
    c = conn.cursor()
    t0 = datetime.now()

    # ---------------- settings & academic year
    c.executemany("INSERT INTO settings(key,value) VALUES(?,?)", [
        ("school_name","Silver Oak High School"),
        ("school_tagline","Approvals first. Operations and boardroom when you need them."),
        ("school_address","12, Silver Oak Avenue, Indiranagar, Bengaluru 560038"),
        ("school_phone","+91 80 4123 5600"),
        ("school_email","office@silveroak.edu.in"),
        ("principal_name","Dr. Meenakshi Iyer"),
        ("academic_year","2026-27"),
        ("session_start","08:00 AM"),("session_end","03:15 PM"),
        ("affiliation","CBSE — Affiliation No. 830012"),
        ("grade_scale","CBSE 10-point"),
        ("campus","All HQ"),
    ])
    c.execute("INSERT INTO academic_years(name,start_date,end_date,is_current) VALUES('2026-27','2026-06-01','2027-03-31',1)")
    ay_id = c.lastrowid

    # ---------------- departments
    dept_ids = {}
    for d in DEPARTMENTS:
        c.execute("INSERT INTO departments(name) VALUES(?)",(d,))
        dept_ids[d] = c.lastrowid

    # ---------------- teachers (150)
    used_emails = set()
    teacher_rows = {}
    t_id = 1
    designations_pool = ["Teacher"]*95 + ["Senior Teacher"]*28
    random.shuffle(designations_pool)
    def add_teacher(fn, ln, g, dept, desig):
        nonlocal t_id
        email = f"{fn.lower().replace(' ','').replace('.','')}.{ln.lower()}@silveroak.edu.in"
        i = 2
        while email in used_emails:
            email = f"{fn.lower().replace(' ','').replace('.','')}.{ln.lower()}{i}@silveroak.edu.in"; i += 1
        used_emails.add(email)
        exp = random.randint(3, 28) if desig != "Principal" else 26
        qual = "Ph.D" if desig == "Principal" else random.choice(QUALIFICATIONS)
        join = date(2010 + random.randint(0,15), random.randint(1,12), random.randint(1,28)).isoformat()
        spec_codes = DEPT_SUBJECTS[dept]
        spec = SUBJECT_BY_CODE[spec_codes[0]][0] if spec_codes else "School Administration"
        teacher_rows[t_id] = (t_id, f"SOHS/T/{t_id:03d}", fn, ln, f"{fn} {ln}", g, email,
                              f"+91 9{random.randint(70,99)}{random.randint(1000000,9999999)}",
                              dept_ids[dept], desig, qual, join, exp, "ACTIVE", spec, dept)
        t_id += 1
        return t_id - 1

    principal_id = add_teacher("Dr. Meenakshi","Iyer","F","Administration","Principal")
    vp_id = add_teacher("Ravi","Shankar","M","Administration","Vice Principal")
    dept_plan = {"Mathematics":(2,11),"Science":(2,14),"English":(2,10),"Social Studies":(2,8),
                 "Hindi":(1,7),"Kannada":(1,5),"Computer Science":(1,7),"Physical Education":(1,6),
                 "Arts & Music":(1,6),"Commerce":(1,6)}
    for dept, (n_hod, n_t) in dept_plan.items():
        for i in range(n_hod):
            g = random.choice(["M","F"])
            add_teacher(random.choice(BOY_NAMES if g=="M" else GIRL_NAMES), random.choice(SURNAMES), g, dept, "HOD")
        for i in range(n_t):
            g = random.choice(["M","F"])
            add_teacher(random.choice(BOY_NAMES if g=="M" else GIRL_NAMES), random.choice(SURNAMES), g, dept, designations_pool.pop())
    while t_id <= 150:
        g = random.choice(["M","F"])
        dept = random.choice(list(dept_plan.keys()))
        add_teacher(random.choice(BOY_NAMES if g=="M" else GIRL_NAMES), random.choice(SURNAMES), g, dept, "Teacher")
    c.executemany("INSERT INTO teachers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  [r[:15] for r in teacher_rows.values()])

    # ---------------- grades & sections
    grade_ids = {}
    for lv in range(1, 13):
        c.execute("INSERT INTO grades(level,name) VALUES(?,?)",(lv, f"Grade {lv}"))
        grade_ids[lv] = c.lastrowid

    # class teacher pools by band
    band_teachers = {"primary":[], "middle":[], "high":[]}
    for tid, r in teacher_rows.items():
        if r[9] in ("Principal","Vice Principal"): continue
        dept = r[15]
        band = ("primary" if dept in ("English","Hindi","Arts & Music","Physical Education") else
                "middle" if dept in ("Mathematics","Science","Kannada","Social Studies","Computer Science") else "high")
        band_teachers[band].append(tid)

    section_rows = []; section_meta = {}
    sid = 1
    for lv in range(1, 13):
        n_sec, cap = (5, 45) if lv <= 10 else (4, 55)
        band = "primary" if lv <= 5 else "middle" if lv <= 8 else "high"
        for i in range(n_sec):
            sname = chr(65+i)
            stream = STREAMS_11_12[i] if lv >= 11 else None
            pool = band_teachers[band] + band_teachers["middle"]
            ct = random.choice(pool)
            section_rows.append((sid, grade_ids[lv], sname, cap, ct, f"{'ABCDE'[i]}-{100+lv}", stream))
            section_meta[sid] = {"id": sid, "level": lv, "name": sname, "stream": stream, "grade_id": grade_ids[lv]}
            sid += 1
    c.executemany("INSERT INTO sections VALUES(?,?,?,?,?,?,?)", section_rows)
    all_sections = list(section_meta.values())

    # ---------------- subjects
    subject_ids = {}
    for (name, code, typ, mm) in ALL_SUBJECTS:
        c.execute("INSERT INTO subjects(name,code,type,max_marks) VALUES(?,?,?,?)",(name,code,typ,mm))
        subject_ids[code] = c.lastrowid

    # ---------------- class_subjects with teacher assignment
    dept_by_subj = {}
    for dept, codes in DEPT_SUBJECTS.items():
        for code in codes: dept_by_subj.setdefault(code, []).append(dept)
    teacher_by_dept = {}
    for tid, r in teacher_rows.items():
        if r[9] in ("Principal","Vice Principal"): continue
        teacher_by_dept.setdefault(r[15], []).append(tid)
    cs_rows = []; cs_id = 1
    section_subjects = {}
    cs_teacher = {}
    for s in all_sections:
        codes = subjects_for_grade(s["level"], s["stream"])
        subj_rows = []
        for code in codes:
            dept = random.choice(dept_by_subj[code])
            pool = teacher_by_dept.get(dept) or teacher_by_dept["English"]
            tid = random.choice(pool)
            cs_rows.append((cs_id, s["id"], subject_ids[code], tid))
            cs_teacher[(s["id"], subject_ids[code])] = tid
            subj_rows.append(subject_ids[code]); cs_id += 1
        section_subjects[s["id"]] = subj_rows
    c.executemany("INSERT INTO class_subjects VALUES(?,?,?,?)", cs_rows)

    # ---------------- students (2500)
    student_rows = []; st_id = 1
    admission_seq = {}
    for s in all_sections:
        lv = s["level"]
        n = 50 if lv >= 11 else 42
        base_year = 2026 - lv + 1
        for i in range(1, n+1):
            g = random.choice(["M","F"])
            fn = random.choice(BOY_NAMES if g=="M" else GIRL_NAMES)
            ln = random.choice(SURNAMES)
            adm_year = base_year + random.choice([0,0,0,0,0,0,0,0,1,1,2])
            admission_seq[adm_year] = admission_seq.get(adm_year, random.randint(10, 300)) + 1
            adm_no = f"SOHS/{adm_year}/{admission_seq[adm_year]:04d}"
            dob_year = 2026 - lv - 5 - (1 if random.random() < 0.5 else 0)
            dob = date(dob_year, random.randint(1,12), random.randint(1,28)).isoformat()
            guardian_fn = random.choice(BOY_NAMES)
            mother = random.random() > 0.85
            guardian = f"{random.choice(GIRL_NAMES)} {ln}" if mother else f"{guardian_fn} {ln}"
            relation = "Mother" if mother else "Father"
            phone = f"+91 9{random.randint(70,99)}{random.randint(1000000,9999999)}"
            gemail = f"{guardian.split()[0].lower()}.{ln.lower()}{random.randint(1,99)}@gmail.com"
            transport = 1 if random.random() < 0.31 else 0
            student_rows.append((st_id, adm_no, i, fn, ln, f"{fn} {ln}", g, dob,
                random.choice(BLOOD), guardian, relation, phone, gemail,
                f"{random.randint(1,99)}, {random.choice(LOCALITIES)}", "Bengaluru",
                f"{adm_year}-06-{random.randint(1,28):02d}", s["id"], "ACTIVE", transport, None,
                random.choices(["General","OBC","SC","ST","EWS"], weights=[58,20,10,6,6])[0],
                random.choice(HOUSES), random.choice(COLORS)))
            st_id += 1
    assert len(student_rows) == 2500, f"student count {len(student_rows)}"
    c.executemany("INSERT INTO students VALUES(" + ",".join(["?"]*23) + ")", student_rows)
    students_by_section = {}
    for r in student_rows:
        students_by_section.setdefault(r[16], []).append(r)
    level_by_section = {s["id"]: s["level"] for s in all_sections}

    # ---------------- bus routes + assign transport students
    route_defs = [("RT-01 Indiranagar Loop","Ramesh K","KA-01-EF-2201","primary"),
                  ("RT-02 Koramangala","Suresh B","KA-01-EF-2202","primary"),
                  ("RT-03 Whitefield","Mohan L","KA-01-EF-2203","primary"),
                  ("RT-04 Jayanagar","Girish P","KA-01-EF-2204","primary"),
                  ("RT-05 Malleshwaram","Anand S","KA-01-EF-2205","middle"),
                  ("RT-06 HSR Layout","Naveen K","KA-01-EF-2206","middle"),
                  ("RT-07 BTM Layout","Prakash M","KA-01-EF-2207","middle"),
                  ("RT-08 Electronic City","Dinesh R","KA-01-EF-2208","middle"),
                  ("RT-09 Hebbal","Vinod H","KA-01-EF-2209","high"),
                  ("RT-10 Yelahanka","Mahesh D","KA-01-EF-2210","high"),
                  ("RT-11 Marathahalli","Suresh N","KA-01-EF-2211","high"),
                  ("RT-12 Rajajinagar","Gopal V","KA-01-EF-2212","high")]
    route_ids = {}
    for (nm, drv, veh, wing) in route_defs:
        stops = ", ".join(random.sample(LOCALITIES, 4))
        c.execute("INSERT INTO bus_routes(name,driver,driver_phone,vehicle_no,capacity,stops,wing) VALUES(?,?,?,?,?,?,?)",
                  (nm, drv, f"+91 98450 {random.randint(11000,11999)}", veh, random.randint(38, 48), stops, wing))
        route_ids[wing] = route_ids.get(wing, []) + [c.lastrowid]
    for r in student_rows:
        if r[19] == 1:
            lv = level_by_section[r[16]]
            band = "primary" if lv<=5 else "middle" if lv<=8 else "high"
            c.execute("UPDATE students SET bus_route_id=? WHERE id=?", (random.choice(route_ids[band]), r[0]))

    # ---------------- attendance (last 30 school days)
    days = school_days_back(30)
    att_session_rows = []; att_record_rows = []
    propensity = {r[0]: (random.uniform(0.70, 0.86) if random.random() < 0.055 else random.uniform(0.90, 0.995)) for r in student_rows}
    asid = 1; arid = 1
    section_teacher = {r[0]: r[4] for r in section_rows}
    for d in days:
        is_today = (d == TODAY)
        for s in all_sections:
            if is_today and random.random() > 0.62:
                continue
            studs = students_by_section[s["id"]]
            if is_today:
                status, rev_by, rev_at = "SUBMITTED", None, None
                submitted_at = f"{d.isoformat()} 08:{random.randint(10,55)}:00"
            else:
                status = "APPROVED" if random.random() < 0.93 else "SUBMITTED"
                rev_by = section_teacher[s["id"]] if status == "APPROVED" else None
                rev_at = f"{d.isoformat()} 10:{random.randint(10,59)}:00" if status == "APPROVED" else None
                submitted_at = f"{d.isoformat()} 08:{random.randint(10,55)}:00"
            counts = {"PRESENT":0,"ABSENT":0,"LATE":0,"EXCUSED":0}
            for stu in studs:
                p = propensity[stu[0]]
                st = random.choices(["PRESENT","ABSENT","LATE","EXCUSED"], weights=[p, (1-p)*0.72, (1-p)*0.18, (1-p)*0.10])[0]
                counts[st] += 1
                att_record_rows.append((arid, asid, stu[0], st, None)); arid += 1
            att_session_rows.append((asid, s["id"], d.isoformat(), section_teacher[s["id"]], submitted_at, status,
                                     rev_by, rev_at, len(studs), counts["PRESENT"], counts["ABSENT"], counts["LATE"], None))
            asid += 1
    c.executemany("INSERT INTO attendance_sessions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", att_session_rows)
    c.executemany("INSERT INTO attendance_records VALUES(?,?,?,?,?)", att_record_rows)

    # ---------------- exams & marks
    exam_defs = [("Unit Test 1","Term 1","2026-08-03","2026-08-08","COMPLETED"),
                 ("Mid Term Exam","Term 1","2026-09-14","2026-09-24","COMPLETED"),
                 ("Unit Test 2","Term 1","2026-10-06","2026-10-10","MARKS_ENTRY"),
                 ("Final Exam","Term 2","2026-12-01","2026-12-12","SCHEDULED")]
    exam_ids = {}
    for (nm, term, sd, ed, stt) in exam_defs:
        c.execute("INSERT INTO exams(name,term,academic_year_id,start_date,end_date,status) VALUES(?,?,?,?,?,?)",
                  (nm, term, ay_id, sd, ed, stt))
        exam_ids[nm] = c.lastrowid
    subj_max = {subject_ids[code]: SUBJECT_BY_CODE[code][3] for code in subject_ids}
    ability = {r[0]: min(0.98, max(0.30, random.gauss(0.68, 0.13))) for r in student_rows}
    subj_bias = {}; exam_diff = {}
    marks_rows = []; mid = 1
    def marks_for_exam(exam_name, completion=None):
        nonlocal mid
        ex_id = exam_ids[exam_name]
        end_date = next(d[3] for d in exam_defs if d[0] == exam_name)
        for s in all_sections:
            if completion is not None and random.random() > completion:
                continue
            studs = students_by_section[s["id"]]
            for subj in section_subjects[s["id"]]:
                mm = subj_max[subj]
                exf = exam_diff.setdefault((ex_id, subj), random.gauss(0, 0.035))
                teacher = cs_teacher.get((s["id"], subj))
                for stu in studs:
                    key = (stu[0], subj)
                    if key not in subj_bias:
                        subj_bias[key] = random.gauss(0, 0.07)
                    frac = min(1.0, max(0.15, ability[stu[0]] + subj_bias.get(key, 0) + exf + random.gauss(0, 0.05)))
                    m = round(frac * mm)
                    pct = m / mm * 100
                    grade = ("A+" if pct>=91 else "A" if pct>=81 else "B+" if pct>=71 else "B" if pct>=61 else "C" if pct>=51 else "D" if pct>=41 else "E")
                    marks_rows.append((mid, ex_id, stu[0], subj, m, mm, grade, None, teacher, f"{end_date} 14:30:00")); mid += 1
    marks_for_exam("Unit Test 1")
    marks_for_exam("Mid Term Exam")
    marks_for_exam("Unit Test 2", completion=0.55)
    c.executemany("INSERT INTO marks VALUES(?,?,?,?,?,?,?,?,?,?)", marks_rows)

    # ---------------- fees
    tuition_map = {1:42000,2:42000,3:42000,4:42000,5:42000,6:48000,7:48000,8:48000,9:54000,10:54000,11:60000,12:60000}
    for lv, t in tuition_map.items():
        c.execute("INSERT INTO fee_structures(grade_id,academic_year_id,tuition_annual,activities_annual,transport_annual) VALUES(?,?,?,?,?)",
                  (grade_ids[lv], ay_id, t, 8000, 18000))
    inv_rows = []; pay_rows = []; inv_id = 1; pay_id = 1; rec_seq = 1
    t1_seq = 1; t2_seq = 1
    def rand_paytime(m_from_d, m_to_d):
        m = random.randint(m_from_d[0], m_to_d[0])
        dmin = m_from_d[1] if m == m_from_d[0] else 1
        dmax = m_to_d[1] if m == m_to_d[0] else 28
        return f"2026-{m:02d}-{random.randint(dmin, dmax):02d} {random.randint(9,16):02d}:{random.randint(10,59)}:00"
    for stu in student_rows:
        lv = level_by_section[stu[16]]
        tuition, act, trans = tuition_map[lv]/2, 8000/2, (18000/2 if stu[19] else 0)
        total = tuition + act + trans
        t1_roll = random.random()
        if t1_roll < 0.88: t1_status, paid1 = "PAID", total
        elif t1_roll < 0.95: t1_status, paid1 = "PARTIAL", round(total*random.uniform(0.35,0.7))
        else: t1_status, paid1 = "OVERDUE", 0
        inv_rows.append((inv_id, f"INV-2026-T1-{t1_seq:05d}", stu[0], "Term 1", tuition, trans, act, total, paid1,
                         "2026-07-15", "2026-06-20", t1_status))
        cur_inv = inv_id; inv_id += 1; t1_seq += 1
        if paid1 > 0:
            n_pay = 1 if t1_status == "PAID" else random.choice([1,1,2])
            alloc = []
            for k in range(n_pay):
                alloc.append(round(paid1/(n_pay-k)) if k < n_pay-1 else paid1 - sum(alloc))
            for amt in alloc:
                pay_rows.append((pay_id, cur_inv, f"RCP-2026-{rec_seq:05d}", amt,
                                 random.choices(["UPI","Cash","Card","NEFT"], weights=[45,25,17,13])[0],
                                 rand_paytime((6,20),(10,13)), 1))
                pay_id += 1; rec_seq += 1
        t2_paid = random.random() < 0.18
        inv_rows.append((inv_id, f"INV-2026-T2-{t2_seq:05d}", stu[0], "Term 2", tuition, trans, act, total,
                         total if t2_paid else 0, "2026-11-15", "2026-10-01",
                         "PAID" if t2_paid else "PENDING"))
        if t2_paid:
            pay_rows.append((pay_id, inv_id, f"RCP-2026-{rec_seq:05d}", total,
                             random.choices(["UPI","Cash","Card","NEFT"], weights=[50,22,15,13])[0],
                             f"2026-10-{random.randint(1,13):02d} {random.randint(9,15):02d}:{random.randint(10,59)}:00", 1))
            pay_id += 1; rec_seq += 1
        inv_id += 1; t2_seq += 1
    c.executemany("INSERT INTO invoices VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", inv_rows)
    c.executemany("INSERT INTO payments VALUES(?,?,?,?,?,?,?)", pay_rows)

    # ---------------- admissions pipeline
    adm_statuses = [("NEW",16),("REVIEW",13),("INTERVIEW",9),("OFFERED",7),("ACCEPTED",6),("REJECTED",5),("WAITLISTED",11)]
    adm_rows = []; a_id = 1
    for (stt, n) in adm_statuses:
        for _ in range(n):
            g = random.choice(["M","F"])
            fn = random.choice(BOY_NAMES if g=="M" else GIRL_NAMES); ln = random.choice(SURNAMES)
            lv_applied = random.choice([1,1,2,2,3,5,6,8,9,11,11,12])
            adm_rows.append((a_id, f"APP-2026-{a_id:04d}", f"{fn} {ln}", g,
                             date(2026-lv_applied-5, random.randint(1,12), random.randint(1,28)).isoformat(),
                             grade_ids[lv_applied], f"{random.choice(BOY_NAMES)} {ln}",
                             f"+91 9{random.randint(70,99)}{random.randint(1000000,9999999)}",
                             f"{fn.lower()}.{ln.lower()}@gmail.com",
                             random.choices(["Website","Walk-in","Referral","Campaign"], weights=[42,28,18,12])[0],
                             stt, (TODAY - timedelta(days=random.randint(0, 24))).isoformat(),
                             random.choice(["Sibling of current student","Transfer from Delhi school","Strong in sports — swimmer","Needs scholarship assessment","Parent is alumni",""]),
                             random.choices(["REGULAR","FAST_TRACK","SCHOLARSHIP"], weights=[74,14,12])[0]))
            a_id += 1
    c.executemany("INSERT INTO admissions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", adm_rows)

    # ---------------- leave requests
    leave_rows = []; l_id = 1
    leave_types = ["Casual Leave","Sick Leave","Earned Leave","On Duty"]
    for i in range(9):
        tid = random.choice(list(teacher_rows.keys()))
        fd = TODAY + timedelta(days=random.randint(1, 10))
        leave_rows.append((l_id, tid, random.choice(leave_types), fd.isoformat(), (fd + timedelta(days=random.randint(0, 3))).isoformat(),
                           random.choice(["Family function out of station","Medical procedure — doctor advised rest","Attending CBSE workshop","Personal work","Wedding in the family"]),
                           "PENDING", (TODAY - timedelta(days=random.randint(0, 5))).isoformat(), None)); l_id += 1
    for i in range(7):
        tid = random.choice(list(teacher_rows.keys()))
        fd = TODAY - timedelta(days=random.randint(5, 20))
        stt = random.choice(["APPROVED","APPROVED","REJECTED"])
        leave_rows.append((l_id, tid, random.choice(leave_types), fd.isoformat(), (fd + timedelta(days=random.randint(0, 2))).isoformat(),
                           random.choice(["Fever and cold","CBSE training program","Family emergency","Exam duty at another center"]),
                           stt, (fd - timedelta(days=1)).isoformat(), principal_id)); l_id += 1
    c.executemany("INSERT INTO leave_requests VALUES(?,?,?,?,?,?,?,?,?)", leave_rows)

    # ---------------- bus trips (today)
    for (nm, drv, veh, wing) in route_defs:
        rid = [k for k in route_ids.get(wing, [])]
        # get actual route id by name
        r_id = c.execute("SELECT id FROM bus_routes WHERE name=?", (nm,)).fetchone()[0]
        c.execute("INSERT INTO bus_trips(route_id,trip_date,shift,status,departure,eta,students_onboard) VALUES(?,?,?,?,?,?,?)",
                  (r_id, TODAY.isoformat(), "MORNING", "COMPLETED", "06:45", "07:55", random.randint(22, 40)))
        afternoon_status = random.choices(["IN_TRANSIT","ON_TIME","DELAYED","SCHEDULED","COMPLETED"], weights=[30,35,15,10,10])[0]
        c.execute("INSERT INTO bus_trips(route_id,trip_date,shift,status,departure,eta,students_onboard) VALUES(?,?,?,?,?,?,?)",
                  (r_id, TODAY.isoformat(), "AFTERNOON", afternoon_status,
                   "15:20", f"16:{random.randint(10,59)}", random.randint(20, 40)))

    # ---------------- announcements
    ann = [
        ("Annual Day 2026 — Auditions Begin","Auditions for Annual Day cultural programs start this Friday in the main auditorium. Class teachers must share the participant list by Wednesday.","ALL","HIGH",principal_id,5),
        ("Term 2 Fee Payment Window Open","Term 2 invoices are now available on the parent portal. The last date for payment without late fee is Nov 15, 2026.","PARENTS","URGENT",1,8),
        ("Science Fair — Project Registration","Grades 6-12 can register science fair projects with their science teachers till Oct 22. Top 3 projects represent the school at the CBSE regional fair.","STUDENTS","NORMAL",vp_id,6),
        ("Parent-Teacher Meeting — Term 1 Review","PTM for all grades is scheduled on Oct 24, 9:00 AM - 1:00 PM. Term 1 report cards will be handed over during the meeting.","PARENTS","HIGH",principal_id,7),
        ("Staff Meeting — Exam Analysis","All HODs and class teachers to attend the Term 1 exam analysis meeting on Oct 16 at 3:45 PM in the conference room.","TEACHERS","NORMAL",vp_id,3),
        ("Unit Test 2 Marks Entry Deadline","Teachers must complete UT-2 mark entry on LearnX by Oct 17. Reports will be locked for report card generation after the deadline.","TEACHERS","URGENT",1,2),
        ("Inter-House Cricket Tournament","Knockout rounds begin next week. House captains submit team sheets to the PE department.","STUDENTS","NORMAL",vp_id,9),
        ("Library Week — Book Fair","The Scholastic book fair is in the library all week. Students get a 10% discount with their ID cards.","ALL","NORMAL",vp_id,10),
    ]
    for (t, b, aud, pri, by, days_ago) in ann:
        c.execute("INSERT INTO announcements(title,body,audience,priority,posted_by,posted_at,status) VALUES(?,?,?,?,?,?,?)",
                  (t, b, aud, pri, by, (TODAY - timedelta(days=days_ago)).isoformat() + f" {random.randint(9,16):02d}:{random.randint(10,59)}:00", "ACTIVE"))

    # ---------------- notifications
    notifs = [
        ("ALL","9 fee invoices became overdue today","Term 1 invoices past due date require follow-up","FINANCE",None),
        ("ALL","16 new admission applications","New applications awaiting first review","ADMISSIONS",None),
        ("ALL","Unit Test 2 marks pending for 26 sections","Mark entry deadline is Oct 17","ACADEMICS",None),
        ("ALL","3 bus trips running late","Afternoon routes RT-03, RT-07, RT-11 delayed by ~10 minutes","OPERATIONS",None),
        ("ALL","9 leave requests pending approval","Teachers' leave requests need principal action","STAFF",None),
        ("ALL","Attendance registers pending for today","22 sections have not submitted today's register yet","OPERATIONS",None),
        ("ALL","Science fair registrations close Oct 22","42 of 80 seats filled","ACADEMICS",None),
        ("ALL","PTM scheduled for Oct 24","Invites sent to all parents","COMMUNICATION",None),
        ("ALL","Library book fair ends this week","All students welcome","LMS",None),
        ("ALL","Mid term exam analysis published","Class-wise analysis available in Report Studio","REPORTS",None),
        ("ALL","2 sections below 85% attendance this month","Grade 7-C and Grade 9-B need attention","ACADEMICS",None),
    ]
    for (role, t, b, typ, ref) in notifs:
        c.execute("INSERT INTO notifications(user_role,title,body,type,ref_module,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,0,?)",
                  (role, t, b, typ, ref, None, (TODAY - timedelta(days=random.randint(0,4))).isoformat() + " 09:30:00"))

    # ---------------- timetable
    periods = [("08:00","08:45"),("08:45","09:30"),("09:50","10:35"),("10:35","11:20"),
               ("12:10","12:55"),("12:55","13:40"),("13:50","14:35"),("14:35","15:15")]
    days = ["Monday","Tuesday","Wednesday","Thursday","Friday"]
    tt_rows = []; tt_id = 1
    for s in all_sections:
        subs = section_subjects[s["id"]]
        weights = [3 if subj_max[x] == 100 else 1 for x in subs]
        for d in days:
            for p in range(1, 9):
                si = random.choices(range(len(subs)), weights=weights)[0]
                subj = subs[si]
                tt_rows.append((tt_id, s["id"], d, p, subj, cs_teacher.get((s["id"], subj)),
                                periods[p-1][0], periods[p-1][1])); tt_id += 1
    c.executemany("INSERT INTO timetable_slots VALUES(?,?,?,?,?,?,?,?)", tt_rows)

    # ---------------- LMS content
    lesson_tpl = [("Introduction to {topic}","LESSON","Core concepts, real-life examples and in-class activity for {topic}."),
                  ("{topic} — Practice Worksheet","ASSIGNMENT","Solve exercises 1-15 from the worksheet. Show all working steps. Submit on LearnX or in class."),
                  ("{topic} — Reading Notes","NOTES","Summary notes with key definitions, formulas and solved examples for {topic}."),
                  ("{topic} — Recorded Session","VIDEO","Recorded classroom session covering {topic}. Watch before the next class.")]
    topics = {"ENG":["Tenses","Story Writing","Poem: The Road Not Taken","Comprehension Skills","Formal Letters"],
              "MAT":["Fractions","Linear Equations","Triangles","Statistics","Quadratic Equations","Percentage"],
              "SCI":["Photosynthesis","Laws of Motion","Acids & Bases","The Solar System","Electricity"],
              "SST":["The French Revolution","Monsoon Climate","Indian Constitution","Resources & Development"],
              "EVS":["Plants Around Us","Water Conservation","Our Earth","Food & Health"],
              "HIN":["पद्य वाचन","पत्र लेखन","कहानी लेखन","व्याकरण"],
              "KAN":["ಗದ್ಯ ವಾಚನ","ಪತ್ರ ಬರವಣಿಗೆ","ವ್ಯಾಕರಣ"],
              "CSC":["Python Basics","HTML & CSS","Spreadsheets","Algorithmic Thinking"],
              "PHY_ED":["Athletics Fundamentals","Kabaddi Rules","Yoga for Focus"],
              "ART":["Perspective Drawing","Warli Folk Art","Color Theory"],
              "MUS":["Rhythm & Taal","Keyboard Basics"],
              "PHY":["Kinematics","Newton's Laws","Work & Energy","Optics"],
              "CHE":["Atomic Structure","Chemical Bonding","The Periodic Table"],
              "BIO":["Cell Structure","Genetics","Human Physiology"],
              "ACC":["Journal Entries","Ledger Posting","Final Accounts"],
              "BST":["Management Principles","Marketing Basics"],
              "ECO":["Demand & Supply","National Income"],
              "HIS":["Colonial India","The World Wars"],
              "POL":["Fundamental Rights","Federalism"],
              "PSY":["Learning Theories","Memory & Forgetting"]}
    code_by_sid = {v: k for k, v in subject_ids.items()}
    lms_rows = []; l_id = 1
    for s in all_sections:
        for subj in section_subjects[s["id"]]:
            if random.random() < 0.16:
                code = code_by_sid[subj]
                topic = random.choice(topics[code])
                (t, typ, body) = random.choice(lesson_tpl)
                due = (TODAY + timedelta(days=random.randint(2, 12))).isoformat() if typ == "ASSIGNMENT" else None
                created = TODAY - timedelta(days=random.randint(1, 20))
                lms_rows.append((l_id, s["id"], subj, t.format(topic=topic), typ, body.format(topic=topic), due,
                                 cs_teacher.get((s["id"], subj)), created.isoformat() + " 10:00:00")); l_id += 1
    c.executemany("INSERT INTO lms_content VALUES(?,?,?,?,?,?,?,?,?)", lms_rows)

    # ---------------- users
    users = [
        ("School Admin","admin@silveroak.edu.in","admin123","SUPER_ADMIN",None,"#4f46e5"),
        ("Dr. Meenakshi Iyer","principal@silveroak.edu.in","principal123","PRINCIPAL",principal_id,"#8b5cf6"),
        ("Ravi Shankar","vp@silveroak.edu.in","vp123","PRINCIPAL",vp_id,"#0ea5e9"),
        ("Anitha Rao","accounts@silveroak.edu.in","accounts123","ACCOUNTANT",None,"#10b981"),
    ]
    for (nm, em, pw, role, tid, color) in users:
        c.execute("INSERT INTO users(name,email,password_hash,role,teacher_id,avatar_color,created_at) VALUES(?,?,?,?,?,?,?)",
                  (nm, em, hash_password(pw), role, tid, color, "2026-06-01 09:00:00"))
    for s in all_sections[:12]:
        tid = section_rows[s["id"]-1][4]
        tr = teacher_rows[tid]
        try:
            c.execute("INSERT INTO users(name,email,password_hash,role,teacher_id,avatar_color,created_at) VALUES(?,?,?,?,?,?,?)",
                      (tr[4], tr[6], hash_password("teacher123"), "TEACHER", tid, "#f97316", "2026-06-01 09:00:00"))
        except sqlite3.IntegrityError:
            pass

    # ---------------- activity log
    acts = [
        ("School Admin","seeded database","SYSTEM","Full school dataset generated: 2500 students, 150 teachers, 58 sections"),
        ("School Admin","created academic year","ADMINISTRATION","2026-27 set as current academic year"),
        ("Dr. Meenakshi Iyer","approved attendance registers","OPERATIONS","Approved 42 attendance registers"),
        ("School Admin","published fee invoices","FINANCE","Term 2 invoices issued to 2500 students"),
        ("Anitha Rao","recorded payments","FINANCE","450 Term 2 payments recorded"),
        ("Dr. Meenakshi Iyer","scheduled exams","ACADEMICS","Final Exam scheduled for Dec 1-12"),
        ("School Admin","posted announcement","COMMUNICATION","Term 2 fee payment window announcement"),
    ]
    for i, (u, a, m, d) in enumerate(acts):
        c.execute("INSERT INTO activity_log(user_name,action,module,details,created_at) VALUES(?,?,?,?,?)",
                  (u, a, m, d, (TODAY - timedelta(days=i)).isoformat() + " 10:00:00"))

    conn.commit()
    stats = {}
    for t in ["users","teachers","students","sections","class_subjects","attendance_sessions","attendance_records","marks","invoices","payments","admissions","leave_requests","timetable_slots","lms_content","bus_routes","bus_trips"]:
        stats[t] = c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
    conn.close()
    print("Seeded:", stats)
    print(f"Done in {(datetime.now()-t0).total_seconds():.1f}s -> {DB_PATH}")

if __name__ == "__main__":
    seed()
