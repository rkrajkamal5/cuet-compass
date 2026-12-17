import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { env } from '../src/config/env.js';
import { execSchema, execute, queryOne } from './db.js';
import { INDIAN_STATES_UTS } from './seed/states.js';
import { VERIFIED_DATA_SOURCES } from './seed/sources.js';
import { COLLEGES_SEED, COURSES_SEED } from './seed/colleges_seed.js';
import { VERIFIED_CUTOFFS_SEED } from './seed/cutoffs_verified.js';
import { backfillUniversityAndCutoffLinks, runSchemaMigrations } from './migrations.js';
import { hashPassword, verifyPassword } from '../src/middleware/auth.js';

export async function initializeDatabase() {
  const schemaFile =
    env.dbClient === 'postgres'
      ? 'schema.postgres.sql'
      : env.dbClient === 'mysql'
        ? 'schema.mysql.sql'
        : 'schema.sqlite.sql';

  const schemaPath = path.join(env.rootDir, 'database', 'schemas', schemaFile);
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await execSchema(schemaSql);
  await runSchemaMigrations();

  await seedStates();
  await seedSources();
  await seedCourses();
  await seedColleges();
  await backfillUniversityAndCutoffLinks();
  await seedVerifiedCutoffs();
  await backfillUniversityAndCutoffLinks();
  await bootstrapAdmin();
}

async function seedStates() {
  for (const state of INDIAN_STATES_UTS) {
    const existing = await queryOne('SELECT id FROM states_uts WHERE code = ?', [state.code]);
    if (!existing) {
      await execute('INSERT INTO states_uts (name, code, type, region) VALUES (?, ?, ?, ?)', [
        state.name,
        state.code,
        state.type,
        state.region
      ]);
    }
  }
}

async function seedSources() {
  const existingCount = await queryOne('SELECT COUNT(*) AS cnt FROM data_sources');
  if (Number(existingCount?.cnt || 0) > 0) return;

  for (const src of VERIFIED_DATA_SOURCES) {
    await execute(
      'INSERT INTO data_sources (name, category, url, description, last_verified_at) VALUES (?, ?, ?, ?, ?)',
      [src.name, src.category, src.url, src.description, src.last_verified_at]
    );
  }
}

async function seedCourses() {
  for (const course of COURSES_SEED) {
    const existing = await queryOne('SELECT id FROM courses WHERE code = ?', [course.code]);
    if (!existing) {
      await execute(
        `INSERT INTO courses (code, name, short_name, stream, duration_years, typical_semesters, description, typical_cuet_subjects, career_scope)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          course.code,
          course.name,
          course.short_name,
          course.stream,
          course.duration_years,
          course.typical_semesters,
          course.description,
          course.typical_cuet_subjects,
          course.career_scope
        ]
      );
    }
  }
}

async function loadImageMap() {
  const mapPath = path.join(env.rootDir, 'database', 'seed', 'image_map.json');
  if (!fs.existsSync(mapPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  } catch {
    return {};
  }
}

async function seedColleges() {
  const imageMap = await loadImageMap();

  for (const item of COLLEGES_SEED) {
    const stateRow = await queryOne('SELECT id FROM states_uts WHERE name = ?', [item.state]);
    if (!stateRow) continue;

    const resolvedImageUrl = imageMap[item.slug] || item.image_url || '/images/colleges/default-campus.svg';
    const existingCollege = await queryOne('SELECT id, image_url FROM colleges WHERE slug = ?', [item.slug]);
    if (existingCollege) {
      if (resolvedImageUrl && resolvedImageUrl !== '/images/colleges/default-campus.svg' && existingCollege.image_url !== resolvedImageUrl) {
        await execute('UPDATE colleges SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
          resolvedImageUrl,
          existingCollege.id
        ]);
      }
      continue;
    }

    const collegeRes = await execute(
      `INSERT INTO colleges (
        slug, name, short_name, university_affiliation, institution_type, governance,
        state_id, city, address, established_year, aishe_code, naac_grade,
        official_website, admission_portal_url, contact_email, contact_phone,
        logo_url, image_url, gallery_json, short_intro, history, achievements, campus_info,
        facilities_json, admission_process_json, admission_availability,
        data_status, source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.slug,
        item.name,
        item.short_name || null,
        item.university_affiliation,
        item.institution_type,
        item.governance,
        stateRow.id,
        item.city,
        item.address || null,
        item.established_year || null,
        item.aishe_code || null,
        item.naac_grade || null,
        item.official_website,
        item.admission_portal_url || item.official_website,
        item.contact_email || null,
        item.contact_phone || null,
        item.logo_url || '/images/colleges/default-crest.svg',
        resolvedImageUrl,
        JSON.stringify(item.gallery || []),
        item.short_intro,
        item.history || null,
        item.achievements || null,
        item.campus_info || null,
        JSON.stringify(item.facilities || {}),
        JSON.stringify(item.admission_process || {}),
        item.admission_availability || 'Check Official Portal',
        item.data_status || 'official',
        item.source_url,
        item.last_verified_at
      ]
    );

    const collegeId = collegeRes.lastInsertRowid;

    for (const c of item.courses || []) {
      const courseRow = await queryOne('SELECT id, duration_years, typical_semesters FROM courses WHERE code = ?', [
        c.course_code
      ]);
      if (!courseRow) continue;

      const ccRes = await execute(
        `INSERT INTO college_courses (
          college_id, course_id, program_title, duration_years, total_semesters,
          eligibility_criteria, required_cuet_subjects, cuet_max_score, admission_requirements,
          intake_seats, annual_fee_min, annual_fee_max, total_estimated_fee,
          fee_notes, fee_data_status, fee_source_url, source_url, last_verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          collegeId,
          courseRow.id,
          c.program_title,
          c.duration_years || courseRow.duration_years,
          c.total_semesters || courseRow.typical_semesters,
          c.eligibility_criteria || null,
          c.required_cuet_subjects || null,
          c.cuet_max_score || null,
          c.admission_requirements || null,
          c.intake_seats || null,
          c.annual_fee_min ?? null,
          c.annual_fee_max ?? null,
          c.total_estimated_fee ?? null,
          c.fee_notes || null,
          c.fee_data_status || 'unavailable',
          c.fee_source_url || null,
          c.source_url || item.source_url,
          item.last_verified_at
        ]
      );

      const ccId = ccRes.lastInsertRowid;

      for (const fee of c.fees || []) {
        await execute(
          `INSERT INTO fee_structures (
            college_course_id, category, sem_1, sem_2, sem_3, sem_4, sem_5, sem_6, sem_7, sem_8, sem_9, sem_10,
            admission_fee, tuition_fee_annual, exam_fee_annual, hostel_fee_annual, other_charges, total_estimated_cost,
            fee_summary_label, data_status, source_url, last_verified_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ccId,
            fee.category || 'General / All Categories',
            fee.sem_1 ?? null,
            fee.sem_2 ?? null,
            fee.sem_3 ?? null,
            fee.sem_4 ?? null,
            fee.sem_5 ?? null,
            fee.sem_6 ?? null,
            fee.sem_7 ?? null,
            fee.sem_8 ?? null,
            fee.sem_9 ?? null,
            fee.sem_10 ?? null,
            fee.admission_fee ?? null,
            fee.tuition_fee_annual ?? null,
            fee.exam_fee_annual ?? null,
            fee.hostel_fee_annual ?? null,
            fee.other_charges ?? null,
            fee.total_estimated_cost ?? null,
            fee.fee_summary_label || null,
            fee.data_status || 'unavailable',
            fee.source_url || item.source_url,
            item.last_verified_at
          ]
        );
      }

      for (const cutoff of c.cutoffs || []) {
        await execute(
          `INSERT INTO cutoffs (
            college_course_id, year, round_name, category, cutoff_score, max_score, percentile,
            data_status, notes, source_url, last_verified_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ccId,
            cutoff.year,
            cutoff.round_name || 'Reference Round',
            cutoff.category || 'UR',
            cutoff.cutoff_score ?? null,
            cutoff.max_score ?? null,
            cutoff.percentile ?? null,
            cutoff.data_status || 'official',
            cutoff.notes || null,
            cutoff.source_url || item.source_url,
            item.last_verified_at
          ]
        );
      }
    }
  }
}

async function seedVerifiedCutoffs() {
  for (const item of VERIFIED_CUTOFFS_SEED) {
    const college = await queryOne('SELECT id, university_id FROM colleges WHERE slug = ?', [item.college_slug]);
    const course = await queryOne('SELECT id FROM courses WHERE code = ?', [item.course_code]);
    if (!college || !course) continue;

    const cc = await queryOne(
      'SELECT id FROM college_courses WHERE college_id = ? AND course_id = ?',
      [college.id, course.id]
    );
    if (!cc) continue;

    const existing = await queryOne(
      `SELECT id FROM cutoffs
       WHERE college_course_id = ? AND year = ? AND category = ? AND round_name = ?`,
      [cc.id, item.year, item.category, item.round_name]
    );
    if (existing) continue;

    await execute(
      `INSERT INTO cutoffs (
        college_course_id, university_id, college_id, course_id,
        year, academic_year, round_name, category, cutoff_score,
        cutoff_min, cutoff_max, max_score, subject_combination,
        scoring_methodology, score_type, data_status, verification_status,
        notes, source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cc.id,
        college.university_id || null,
        college.id,
        course.id,
        item.year,
        item.academic_year,
        item.round_name,
        item.category,
        item.cutoff_score ?? null,
        item.cutoff_min ?? null,
        item.cutoff_max ?? null,
        item.max_score ?? null,
        item.subject_combination || null,
        item.scoring_methodology || null,
        item.score_type || 'official_merit_score',
        item.data_status || 'official',
        item.verification_status || 'verified',
        item.notes || null,
        item.source_url,
        item.last_verified_at
      ]
    );
  }
}

async function bootstrapAdmin() {
  if (!env.adminPassword || env.adminPassword.startsWith('ReplaceWith')) {
    return;
  }

  const existingAdmin = await queryOne('SELECT id, password_hash FROM admins WHERE email = ?', [env.adminEmail]);
  if (existingAdmin) {
    if (!verifyPassword(env.adminPassword, existingAdmin.password_hash)) {
      await execute('UPDATE admins SET password_hash = ? WHERE id = ?', [
        hashPassword(env.adminPassword),
        existingAdmin.id
      ]);
    }
    return;
  }

  await execute('INSERT INTO admins (email, name, password_hash, role) VALUES (?, ?, ?, ?)', [
    env.adminEmail,
    'CUET Compass Admin',
    hashPassword(env.adminPassword),
    'superadmin'
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  initializeDatabase()
    .then(() => {
      console.log(`Database initialized successfully (${env.dbClient}).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Database initialization failed:', err);
      process.exit(1);
    });
}
