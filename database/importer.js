import { parse } from 'csv-parse/sync';
import { execute, queryOne } from './db.js';

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150);
}

function toNullableInt(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function toNullableFloat(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export async function importCollegeRecords(records, mode = 'upsert') {
  if (!Array.isArray(records)) {
    throw new Error('Import payload must be an array of college objects.');
  }

  const summary = {
    total: records.length,
    inserted: 0,
    updated: 0,
    skipped: 0,
    errors: []
  };

  const today = new Date().toISOString().slice(0, 10);

  for (let i = 0; i < records.length; i++) {
    const raw = records[i];
    try {
      const name = String(raw.name || '').trim();
      const stateName = String(raw.state || '').trim();
      const city = String(raw.city || '').trim();
      const officialWebsite = String(raw.official_website || raw.website || '').trim();
      const sourceUrl = String(raw.source_url || officialWebsite).trim();

      if (!name || !stateName || !city || !officialWebsite) {
        summary.skipped++;
        summary.errors.push(`Row ${i + 1}: Missing required field (name, state, city, or official_website).`);
        continue;
      }

      const stateRow = await queryOne(
        'SELECT id FROM states_uts WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?)',
        [stateName, stateName]
      );
      if (!stateRow) {
        summary.skipped++;
        summary.errors.push(`Row ${i + 1}: Unknown Indian State/UT "${stateName}".`);
        continue;
      }

      const slug = raw.slug ? slugify(raw.slug) : slugify(`${name}-${city}`);
      const existing = await queryOne('SELECT id FROM colleges WHERE slug = ?', [slug]);

      const verifiedAt = String(raw.last_verified_at || today).slice(0, 10);
      const institutionType = String(raw.institution_type || 'Affiliated College').trim();
      const governance = ['Government', 'Private', 'Public-Private'].includes(raw.governance)
        ? raw.governance
        : institutionType.includes('Private')
          ? 'Private'
          : 'Government';
      const dataStatus = ['official', 'mixed', 'estimated'].includes(raw.data_status)
        ? raw.data_status
        : 'official';

      let collegeId;
      if (existing) {
        if (mode === 'insert_only') {
          summary.skipped++;
          continue;
        }
        collegeId = existing.id;
        await execute(
          `UPDATE colleges SET
            name = ?, university_affiliation = ?, institution_type = ?, governance = ?,
            state_id = ?, city = ?, established_year = ?, official_website = ?,
            admission_portal_url = ?, short_intro = ?, data_status = ?, source_url = ?,
            last_verified_at = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            name,
            String(raw.university_affiliation || name),
            institutionType,
            governance,
            stateRow.id,
            city,
            toNullableInt(raw.established_year),
            officialWebsite,
            String(raw.admission_portal_url || officialWebsite),
            String(raw.short_intro || `${name} located in ${city}, ${stateName}.`),
            dataStatus,
            sourceUrl,
            verifiedAt,
            collegeId
          ]
        );
        summary.updated++;
      } else {
        const res = await execute(
          `INSERT INTO colleges (
            slug, name, short_name, university_affiliation, institution_type, governance,
            state_id, city, established_year, aishe_code, official_website, admission_portal_url,
            image_url, logo_url, short_intro, admission_availability, data_status, source_url, last_verified_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            slug,
            name,
            raw.short_name || null,
            String(raw.university_affiliation || name),
            institutionType,
            governance,
            stateRow.id,
            city,
            toNullableInt(raw.established_year),
            raw.aishe_code || null,
            officialWebsite,
            String(raw.admission_portal_url || officialWebsite),
            raw.image_url || '/images/colleges/default-campus.svg',
            raw.logo_url || '/images/colleges/default-crest.svg',
            String(raw.short_intro || `${name} located in ${city}, ${stateName}.`),
            String(raw.admission_availability || 'Check Official Portal'),
            dataStatus,
            sourceUrl,
            verifiedAt
          ]
        );
        collegeId = res.lastInsertRowid;
        summary.inserted++;
      }

      // Optional single-row course/cutoff/fee import (for flat CSV sheets)
      if (raw.course_code) {
        const courseCode = String(raw.course_code).trim().toUpperCase();
        let courseRow = await queryOne('SELECT id, duration_years, typical_semesters FROM courses WHERE code = ?', [
          courseCode
        ]);
        if (!courseRow) {
          const newCourseRes = await execute(
            `INSERT INTO courses (code, name, short_name, stream, duration_years, typical_semesters)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [courseCode, raw.program_title || courseCode, courseCode, 'Undergraduate', 3, 6]
          );
          courseRow = { id: newCourseRes.lastInsertRowid, duration_years: 3, typical_semesters: 6 };
        }

        const programTitle = String(raw.program_title || courseCode).trim();
        let ccRow = await queryOne(
          'SELECT id FROM college_courses WHERE college_id = ? AND course_id = ? AND program_title = ?',
          [collegeId, courseRow.id, programTitle]
        );

        const feeMin = toNullableInt(raw.annual_fee_min);
        const feeMax = toNullableInt(raw.annual_fee_max);
        const feeStatus = feeMin !== null || feeMax !== null ? (raw.fee_data_status || dataStatus) : 'unavailable';

        if (!ccRow) {
          const ccRes = await execute(
            `INSERT INTO college_courses (
              college_id, course_id, program_title, duration_years, total_semesters,
              required_cuet_subjects, annual_fee_min, annual_fee_max, fee_data_status,
              fee_source_url, source_url, last_verified_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              collegeId,
              courseRow.id,
              programTitle,
              courseRow.duration_years,
              courseRow.typical_semesters,
              raw.required_cuet_subjects || null,
              feeMin,
              feeMax,
              feeStatus,
              raw.fee_source_url || sourceUrl,
              sourceUrl,
              verifiedAt
            ]
          );
          ccRow = { id: ccRes.lastInsertRowid };
        }

        const cutoffScore = toNullableFloat(raw.cutoff_score);
        if (cutoffScore !== null && raw.cutoff_year) {
          const yr = Number(raw.cutoff_year);
          const acYr = raw.academic_year || `${yr}-${String((yr + 1) % 100).padStart(2, '0')}`;
          const isEst = raw.cutoff_data_status === 'estimated';
          await execute(
            `INSERT INTO cutoffs (
              college_course_id, college_id, course_id, year, academic_year,
              round_name, category, cutoff_score, max_score, scoring_methodology,
              data_status, verification_status, notes, source_url, last_verified_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              ccRow.id,
              collegeId,
              courseRow.id,
              yr,
              acYr,
              String(raw.round_name || 'Imported Round'),
              String(raw.category || 'UR'),
              cutoffScore,
              toNullableFloat(raw.max_score),
              raw.scoring_methodology || null,
              isEst ? 'estimated' : 'official',
              isEst ? 'reference' : 'verified',
              raw.cutoff_notes || null,
              raw.cutoff_source_url || sourceUrl,
              verifiedAt
            ]
          );
        }
      }
    } catch (err) {
      summary.skipped++;
      summary.errors.push(`Row ${i + 1}: ${err.message}`);
    }
  }

  return summary;
}

export function parseCsvRecords(csvText) {
  return parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  });
}
