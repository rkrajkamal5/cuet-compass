CREATE TABLE IF NOT EXISTS states_uts (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    code VARCHAR(10) NOT NULL UNIQUE,
    type VARCHAR(30) NOT NULL CHECK (type IN ('State', 'Union Territory')),
    region VARCHAR(60) NOT NULL
);

CREATE TABLE IF NOT EXISTS data_sources (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL,
    url TEXT NOT NULL,
    description TEXT,
    last_verified_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS colleges (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(180) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    short_name VARCHAR(80),
    university_affiliation VARCHAR(255) NOT NULL,
    institution_type VARCHAR(80) NOT NULL,
    governance VARCHAR(30) NOT NULL CHECK (governance IN ('Government', 'Private', 'Public-Private')),
    state_id INTEGER NOT NULL REFERENCES states_uts(id),
    city VARCHAR(120) NOT NULL,
    address TEXT,
    established_year INTEGER,
    aishe_code VARCHAR(40),
    naac_grade VARCHAR(20),
    official_website TEXT NOT NULL,
    admission_portal_url TEXT,
    contact_email VARCHAR(160),
    contact_phone VARCHAR(80),
    logo_url TEXT,
    image_url TEXT,
    gallery_json TEXT DEFAULT '[]',
    short_intro TEXT NOT NULL,
    history TEXT,
    achievements TEXT,
    campus_info TEXT,
    facilities_json TEXT DEFAULT '{}',
    admission_process_json TEXT DEFAULT '{}',
    admission_availability VARCHAR(120) NOT NULL DEFAULT 'Check Official Portal',
    data_status VARCHAR(20) NOT NULL DEFAULT 'official' CHECK (data_status IN ('official', 'mixed', 'estimated')),
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS courses (
    id SERIAL PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    short_name VARCHAR(60) NOT NULL,
    stream VARCHAR(80) NOT NULL,
    duration_years REAL NOT NULL DEFAULT 3,
    typical_semesters INTEGER NOT NULL DEFAULT 6,
    description TEXT,
    typical_cuet_subjects TEXT,
    career_scope TEXT
);

CREATE TABLE IF NOT EXISTS college_courses (
    id SERIAL PRIMARY KEY,
    college_id INTEGER NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    program_title VARCHAR(255) NOT NULL,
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
    fee_data_status VARCHAR(20) NOT NULL DEFAULT 'unavailable' CHECK (fee_data_status IN ('official', 'estimated', 'unavailable')),
    fee_source_url TEXT,
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS fee_structures (
    id SERIAL PRIMARY KEY,
    college_course_id INTEGER NOT NULL REFERENCES college_courses(id) ON DELETE CASCADE,
    category VARCHAR(120) NOT NULL DEFAULT 'General / All Categories',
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
    data_status VARCHAR(20) NOT NULL DEFAULT 'unavailable' CHECK (data_status IN ('official', 'estimated', 'unavailable')),
    source_url TEXT,
    last_verified_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS cutoffs (
    id SERIAL PRIMARY KEY,
    college_course_id INTEGER NOT NULL REFERENCES college_courses(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    round_name VARCHAR(100) NOT NULL DEFAULT 'Reference Round',
    category VARCHAR(40) NOT NULL DEFAULT 'UR',
    cutoff_score REAL,
    max_score REAL,
    percentile REAL,
    data_status VARCHAR(20) NOT NULL DEFAULT 'official' CHECK (data_status IN ('official', 'estimated')),
    notes TEXT,
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS corrections (
    id SERIAL PRIMARY KEY,
    college_id INTEGER REFERENCES colleges(id) ON DELETE SET NULL,
    college_name VARCHAR(255),
    submitter_name VARCHAR(160) NOT NULL,
    submitter_email VARCHAR(160) NOT NULL,
    submission_type VARCHAR(30) NOT NULL DEFAULT 'correction' CHECK (submission_type IN ('correction', 'new_college', 'contact')),
    field_name VARCHAR(120),
    current_value TEXT,
    suggested_value TEXT,
    source_url TEXT,
    message TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'resolved')),
    admin_notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admins (
    id SERIAL PRIMARY KEY,
    email VARCHAR(160) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'superadmin',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_colleges_state ON colleges(state_id);
CREATE INDEX IF NOT EXISTS idx_colleges_type ON colleges(institution_type);
CREATE INDEX IF NOT EXISTS idx_college_courses_college ON college_courses(college_id);
CREATE INDEX IF NOT EXISTS idx_college_courses_course ON college_courses(course_id);
CREATE INDEX IF NOT EXISTS idx_cutoffs_cc ON cutoffs(college_course_id, year);
CREATE INDEX IF NOT EXISTS idx_fees_cc ON fee_structures(college_course_id);
