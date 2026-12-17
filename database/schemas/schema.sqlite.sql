PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS states_uts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    code TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('State', 'Union Territory')),
    region TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS data_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    url TEXT NOT NULL,
    description TEXT,
    last_verified_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS colleges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    short_name TEXT,
    university_affiliation TEXT NOT NULL,
    institution_type TEXT NOT NULL,
    governance TEXT NOT NULL CHECK (governance IN ('Government', 'Private', 'Public-Private')),
    state_id INTEGER NOT NULL,
    city TEXT NOT NULL,
    address TEXT,
    established_year INTEGER,
    aishe_code TEXT,
    naac_grade TEXT,
    official_website TEXT NOT NULL,
    admission_portal_url TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    logo_url TEXT,
    image_url TEXT,
    gallery_json TEXT DEFAULT '[]',
    short_intro TEXT NOT NULL,
    history TEXT,
    achievements TEXT,
    campus_info TEXT,
    facilities_json TEXT DEFAULT '{}',
    admission_process_json TEXT DEFAULT '{}',
    admission_availability TEXT NOT NULL DEFAULT 'Check Official Portal',
    data_status TEXT NOT NULL DEFAULT 'official' CHECK (data_status IN ('official', 'mixed', 'estimated')),
    source_url TEXT NOT NULL,
    last_verified_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (state_id) REFERENCES states_uts(id)
);

CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    stream TEXT NOT NULL,
    duration_years REAL NOT NULL DEFAULT 3,
    typical_semesters INTEGER NOT NULL DEFAULT 6,
    description TEXT,
    typical_cuet_subjects TEXT,
    career_scope TEXT
);

CREATE TABLE IF NOT EXISTS college_courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    college_id INTEGER NOT NULL,
    course_id INTEGER NOT NULL,
    program_title TEXT NOT NULL,
    duration_years REAL NOT NULL DEFAULT 3,
    total_semesters INTEGER NOT NULL DEFAULT 6,
    eligibility_criteria TEXT,
    required_cuet_subjects TEXT,
    cuet_max_score INTEGER,
    admission_requirements TEXT,
    intake_seats INTEGER,
    annual_fee_min INTEGER,
    annual_fee_max INTEGER,
    total_estimated_fee INTEGER,
    fee_notes TEXT,
    fee_data_status TEXT NOT NULL DEFAULT 'unavailable' CHECK (fee_data_status IN ('official', 'estimated', 'unavailable')),
    fee_source_url TEXT,
    source_url TEXT NOT NULL,
    last_verified_at TEXT NOT NULL,
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS fee_structures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    college_course_id INTEGER NOT NULL,
    category TEXT NOT NULL DEFAULT 'General / All Categories',
    sem_1 INTEGER,
    sem_2 INTEGER,
    sem_3 INTEGER,
    sem_4 INTEGER,
    sem_5 INTEGER,
    sem_6 INTEGER,
    sem_7 INTEGER,
    sem_8 INTEGER,
    sem_9 INTEGER,
    sem_10 INTEGER,
    admission_fee INTEGER,
    tuition_fee_annual INTEGER,
    exam_fee_annual INTEGER,
    hostel_fee_annual INTEGER,
    other_charges INTEGER,
    total_estimated_cost INTEGER,
    fee_summary_label TEXT,
    data_status TEXT NOT NULL DEFAULT 'unavailable' CHECK (data_status IN ('official', 'estimated', 'unavailable')),
    source_url TEXT,
    last_verified_at TEXT NOT NULL,
    FOREIGN KEY (college_course_id) REFERENCES college_courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cutoffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    college_course_id INTEGER NOT NULL,
    year INTEGER NOT NULL,
    round_name TEXT NOT NULL DEFAULT 'Reference Round',
    category TEXT NOT NULL DEFAULT 'UR',
    cutoff_score REAL,
    max_score REAL,
    percentile REAL,
    data_status TEXT NOT NULL DEFAULT 'official' CHECK (data_status IN ('official', 'estimated')),
    notes TEXT,
    source_url TEXT NOT NULL,
    last_verified_at TEXT NOT NULL,
    FOREIGN KEY (college_course_id) REFERENCES college_courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS corrections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    college_id INTEGER,
    college_name TEXT,
    submitter_name TEXT NOT NULL,
    submitter_email TEXT NOT NULL,
    submission_type TEXT NOT NULL DEFAULT 'correction' CHECK (submission_type IN ('correction', 'new_college', 'contact')),
    field_name TEXT,
    current_value TEXT,
    suggested_value TEXT,
    source_url TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'resolved')),
    admin_notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'superadmin',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_colleges_state ON colleges(state_id);
CREATE INDEX IF NOT EXISTS idx_colleges_type ON colleges(institution_type);
CREATE INDEX IF NOT EXISTS idx_college_courses_college ON college_courses(college_id);
CREATE INDEX IF NOT EXISTS idx_college_courses_course ON college_courses(course_id);
CREATE INDEX IF NOT EXISTS idx_cutoffs_cc ON cutoffs(college_course_id, year);
CREATE INDEX IF NOT EXISTS idx_fees_cc ON fee_structures(college_course_id);
