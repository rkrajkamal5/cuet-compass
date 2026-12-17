CREATE TABLE IF NOT EXISTS states_uts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    code VARCHAR(10) NOT NULL UNIQUE,
    type ENUM('State', 'Union Territory') NOT NULL,
    region VARCHAR(60) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS data_sources (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(80) NOT NULL,
    url TEXT NOT NULL,
    description TEXT,
    last_verified_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS colleges (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(180) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    short_name VARCHAR(80),
    university_affiliation VARCHAR(255) NOT NULL,
    institution_type VARCHAR(80) NOT NULL,
    governance ENUM('Government', 'Private', 'Public-Private') NOT NULL,
    state_id INT NOT NULL,
    city VARCHAR(120) NOT NULL,
    address TEXT,
    established_year INT,
    aishe_code VARCHAR(40),
    naac_grade VARCHAR(20),
    official_website TEXT NOT NULL,
    admission_portal_url TEXT,
    contact_email VARCHAR(160),
    contact_phone VARCHAR(80),
    logo_url TEXT,
    image_url TEXT,
    gallery_json LONGTEXT,
    short_intro TEXT NOT NULL,
    history TEXT,
    achievements TEXT,
    campus_info TEXT,
    facilities_json LONGTEXT,
    admission_process_json LONGTEXT,
    admission_availability VARCHAR(120) NOT NULL DEFAULT 'Check Official Portal',
    data_status ENUM('official', 'mixed', 'estimated') NOT NULL DEFAULT 'official',
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (state_id) REFERENCES states_uts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS courses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    short_name VARCHAR(60) NOT NULL,
    stream VARCHAR(80) NOT NULL,
    duration_years DECIMAL(3,1) NOT NULL DEFAULT 3.0,
    typical_semesters INT NOT NULL DEFAULT 6,
    description TEXT,
    typical_cuet_subjects TEXT,
    career_scope TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS college_courses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    college_id INT NOT NULL,
    course_id INT NOT NULL,
    program_title VARCHAR(255) NOT NULL,
    duration_years DECIMAL(3,1) NOT NULL DEFAULT 3.0,
    total_semesters INT NOT NULL DEFAULT 6,
    eligibility_criteria TEXT,
    required_cuet_subjects TEXT,
    cuet_max_score INT,
    admission_requirements TEXT,
    intake_seats INT,
    annual_fee_min INT,
    annual_fee_max INT,
    total_estimated_fee INT,
    fee_notes TEXT,
    fee_data_status ENUM('official', 'estimated', 'unavailable') NOT NULL DEFAULT 'unavailable',
    fee_source_url TEXT,
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS fee_structures (
    id INT AUTO_INCREMENT PRIMARY KEY,
    college_course_id INT NOT NULL,
    category VARCHAR(120) NOT NULL DEFAULT 'General / All Categories',
    sem_1 INT,
    sem_2 INT,
    sem_3 INT,
    sem_4 INT,
    sem_5 INT,
    sem_6 INT,
    sem_7 INT,
    sem_8 INT,
    sem_9 INT,
    sem_10 INT,
    admission_fee INT,
    tuition_fee_annual INT,
    exam_fee_annual INT,
    hostel_fee_annual INT,
    other_charges INT,
    total_estimated_cost INT,
    fee_summary_label TEXT,
    data_status ENUM('official', 'estimated', 'unavailable') NOT NULL DEFAULT 'unavailable',
    source_url TEXT,
    last_verified_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (college_course_id) REFERENCES college_courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cutoffs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    college_course_id INT NOT NULL,
    year INT NOT NULL,
    round_name VARCHAR(100) NOT NULL DEFAULT 'Reference Round',
    category VARCHAR(40) NOT NULL DEFAULT 'UR',
    cutoff_score DECIMAL(7,2),
    max_score DECIMAL(7,2),
    percentile DECIMAL(6,2),
    data_status ENUM('official', 'estimated') NOT NULL DEFAULT 'official',
    notes TEXT,
    source_url TEXT NOT NULL,
    last_verified_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (college_course_id) REFERENCES college_courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS corrections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    college_id INT NULL,
    college_name VARCHAR(255),
    submitter_name VARCHAR(160) NOT NULL,
    submitter_email VARCHAR(160) NOT NULL,
    submission_type ENUM('correction', 'new_college', 'contact') NOT NULL DEFAULT 'correction',
    field_name VARCHAR(120),
    current_value TEXT,
    suggested_value TEXT,
    source_url TEXT,
    message TEXT NOT NULL,
    status ENUM('pending', 'approved', 'rejected', 'resolved') NOT NULL DEFAULT 'pending',
    admin_notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(160) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'superadmin',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
