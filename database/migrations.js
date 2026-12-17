import { execute, getDb, queryAll, queryOne } from './db.js';

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150);
}

async function ensureColumn(conn, tableName, colName, sqlType) {
  if (conn.type === 'sqlite') {
    const cols = await queryAll(`PRAGMA table_info(${tableName})`);
    if (!cols.some((c) => c.name === colName)) {
      await execute(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${sqlType}`);
    }
    return;
  }

  if (conn.type === 'postgres') {
    await conn.pool.query(`ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS ${colName} ${sqlType}`);
    return;
  }

  if (conn.type === 'mysql') {
    const existing = await queryOne(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [tableName, colName]
    );
    if (!existing) {
      await execute(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${sqlType}`);
    }
  }
}

export async function runSchemaMigrations() {
  const conn = await getDb();

  // 1. Ensure universities table exists across all engines
  if (conn.type === 'postgres') {
    await conn.pool.query(`
      CREATE TABLE IF NOT EXISTS universities (
        id SERIAL PRIMARY KEY,
        slug VARCHAR(180) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL UNIQUE,
        university_type VARCHAR(80),
        official_website TEXT,
        scoring_note TEXT
      )
    `);
  } else if (conn.type === 'mysql') {
    await conn.pool.query(`
      CREATE TABLE IF NOT EXISTS universities (
        id INT AUTO_INCREMENT PRIMARY KEY,
        slug VARCHAR(180) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL UNIQUE,
        university_type VARCHAR(80),
        official_website TEXT,
        scoring_note TEXT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  } else {
    conn.db.exec(`
      CREATE TABLE IF NOT EXISTS universities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE,
        university_type TEXT,
        official_website TEXT,
        scoring_note TEXT
      );
    `);
  }

  // 2. Non-destructive column additions on colleges and cutoffs
  const textType = 'TEXT';
  const vc120 = conn.type === 'sqlite' ? 'TEXT' : 'VARCHAR(120)';
  const vc60 = conn.type === 'sqlite' ? 'TEXT' : 'VARCHAR(60)';
  const vc40 = conn.type === 'sqlite' ? 'TEXT' : 'VARCHAR(40)';
  const floatType = conn.type === 'mysql' ? 'DECIMAL(8,2)' : 'REAL';

  await ensureColumn(conn, 'colleges', 'university_id', 'INTEGER');

  await ensureColumn(conn, 'cutoffs', 'university_id', 'INTEGER');
  await ensureColumn(conn, 'cutoffs', 'college_id', 'INTEGER');
  await ensureColumn(conn, 'cutoffs', 'course_id', 'INTEGER');
  await ensureColumn(conn, 'cutoffs', 'academic_year', vc40);
  await ensureColumn(conn, 'cutoffs', 'subject_combination', textType);
  await ensureColumn(conn, 'cutoffs', 'scoring_methodology', vc120);
  await ensureColumn(conn, 'cutoffs', 'score_type', vc60);
  await ensureColumn(conn, 'cutoffs', 'cutoff_min', floatType);
  await ensureColumn(conn, 'cutoffs', 'cutoff_max', floatType);
  await ensureColumn(conn, 'cutoffs', 'verification_status', vc40);
}

export async function backfillUniversityAndCutoffLinks() {
  // 3. Populate universities table from existing colleges without modifying college records destructively
  const colleges = await queryAll(
    'SELECT id, university_affiliation, institution_type, official_website, university_id FROM colleges'
  );

  for (const col of colleges) {
    const uniName = String(col.university_affiliation || '').trim();
    if (!uniName) continue;
    let uni = await queryOne('SELECT id FROM universities WHERE name = ?', [uniName]);
    if (!uni) {
      const baseSlug = slugify(uniName);
      const conflict = await queryOne('SELECT id FROM universities WHERE slug = ?', [baseSlug]);
      const finalSlug = conflict ? `${baseSlug}-${col.id}` : baseSlug;
      const ins = await execute(
        'INSERT INTO universities (slug, name, university_type, official_website) VALUES (?, ?, ?, ?)',
        [finalSlug, uniName, col.institution_type, col.official_website]
      );
      uni = { id: ins.lastInsertRowid };
    }
    if (!col.university_id && uni?.id) {
      await execute('UPDATE colleges SET university_id = ? WHERE id = ?', [uni.id, col.id]);
    }
  }

  // 4. Backfill university_id, college_id, course_id, academic_year, verification_status on existing cutoffs
  const existingCutoffs = await queryAll(`
    SELECT ct.id, ct.college_course_id, ct.year, ct.data_status, ct.max_score,
           ct.university_id, ct.college_id, ct.course_id, ct.academic_year,
           ct.scoring_methodology, ct.verification_status,
           cc.college_id AS cc_college_id, cc.course_id AS cc_course_id, cc.required_cuet_subjects,
           c.university_id AS c_university_id
    FROM cutoffs ct
    JOIN college_courses cc ON cc.id = ct.college_course_id
    JOIN colleges c ON c.id = cc.college_id
  `);

  for (const ct of existingCutoffs) {
    const needsBackfill =
      !ct.university_id || !ct.college_id || !ct.course_id || !ct.academic_year || !ct.verification_status;
    if (!needsBackfill) continue;

    const acYear = ct.academic_year || `${ct.year}-${String((ct.year + 1) % 100).padStart(2, '0')}`;
    const verStatus = ct.verification_status || (ct.data_status === 'official' ? 'verified' : 'reference');
    const method =
      ct.scoring_methodology ||
      (ct.max_score === 100
        ? 'Normalized Percentage (0-100)'
        : ct.max_score
          ? `Composite CUET Score (Out of ${Math.round(ct.max_score)})`
          : 'Reference CUET Benchmark');

    await execute(
      `UPDATE cutoffs
       SET university_id = COALESCE(university_id, ?),
           college_id = COALESCE(college_id, ?),
           course_id = COALESCE(course_id, ?),
           academic_year = COALESCE(academic_year, ?),
           subject_combination = COALESCE(subject_combination, ?),
           scoring_methodology = COALESCE(scoring_methodology, ?),
           verification_status = COALESCE(verification_status, ?)
       WHERE id = ?`,
      [
        ct.c_university_id || null,
        ct.cc_college_id,
        ct.cc_course_id,
        acYear,
        ct.required_cuet_subjects || null,
        method,
        verStatus,
        ct.id
      ]
    );
  }
}
