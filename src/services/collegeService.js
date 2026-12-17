import { queryAll, queryOne } from '../../database/db.js';

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function computeExpectedCutoff(cutoffsForCourse) {
  // Compute an estimated next-cycle expected cutoff ONLY when >= 2 distinct years of numeric cutoff data exist.
  const byYear = new Map();
  for (const row of cutoffsForCourse) {
    if (row.cutoff_score === null || row.cutoff_score === undefined) continue;
    const yr = Number(row.year);
    const val = Number(row.cutoff_score);
    if (!Number.isFinite(yr) || !Number.isFinite(val)) continue;
    if (!byYear.has(yr) || val > byYear.get(yr)) {
      byYear.set(yr, val);
    }
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  if (years.length < 2) {
    return null;
  }
  const latestYr = years[years.length - 1];
  const prevYr = years[years.length - 2];
  const delta = byYear.get(latestYr) - byYear.get(prevYr);
  // Bounded damped trend projection (clamped to +/- 15 marks so historical anomalies don't skew wildly)
  const boundedShift = Math.max(-15, Math.min(15, Math.round(delta * 0.5)));
  return {
    value: Math.round(byYear.get(latestYr) + boundedShift),
    methodology: `Estimated using ${years.length}-year historical trend (${prevYr}–${latestYr}); not an official university prediction.`,
    data_status: 'estimated'
  };
}

export async function getMetaData() {
  const [states, courses, institutionTypes, cities, stats] = await Promise.all([
    queryAll('SELECT id, name, code, type, region FROM states_uts ORDER BY name ASC'),
    queryAll('SELECT id, code, name, short_name, stream, duration_years, typical_semesters FROM courses ORDER BY id ASC'),
    queryAll('SELECT DISTINCT institution_type FROM colleges ORDER BY institution_type ASC'),
    queryAll('SELECT DISTINCT city, state_id FROM colleges ORDER BY city ASC'),
    queryOne(`
      SELECT
        (SELECT COUNT(*) FROM colleges) AS total_colleges,
        (SELECT COUNT(DISTINCT state_id) FROM colleges) AS covered_states,
        (SELECT COUNT(*) FROM courses) AS total_courses,
        (SELECT COUNT(*) FROM cutoffs) AS total_cutoffs,
        (SELECT COUNT(*) FROM data_sources) AS total_sources
    `)
  ]);

  return {
    states,
    courses,
    institution_types: institutionTypes.map((r) => r.institution_type),
    cities: cities.map((r) => ({ city: r.city, state_id: r.state_id })),
    stats: {
      total_colleges: Number(stats?.total_colleges || 0),
      covered_states: Number(stats?.covered_states || 0),
      total_states_uts: states.length,
      total_courses: Number(stats?.total_courses || 0),
      total_cutoffs: Number(stats?.total_cutoffs || 0),
      total_sources: Number(stats?.total_sources || 0)
    }
  };
}

export async function searchColleges(filters = {}) {
  const where = [];
  const params = [];

  if (filters.q) {
    const like = `%${filters.q.trim()}%`;
    where.push(
      '(LOWER(c.name) LIKE LOWER(?) OR LOWER(c.university_affiliation) LIKE LOWER(?) OR LOWER(c.city) LIKE LOWER(?) OR LOWER(s.name) LIKE LOWER(?))'
    );
    params.push(like, like, like, like);
  }

  if (filters.state) {
    where.push('(LOWER(s.name) = LOWER(?) OR LOWER(s.code) = LOWER(?))');
    params.push(filters.state.trim(), filters.state.trim());
  }

  if (filters.city) {
    where.push('LOWER(c.city) LIKE LOWER(?)');
    params.push(`%${filters.city.trim()}%`);
  }

  if (filters.institution_type) {
    where.push('LOWER(c.institution_type) = LOWER(?)');
    params.push(filters.institution_type.trim());
  }

  if (filters.governance) {
    where.push('LOWER(c.governance) = LOWER(?)');
    params.push(filters.governance.trim());
  }

  if (filters.admission_availability) {
    where.push('LOWER(c.admission_availability) = LOWER(?)');
    params.push(filters.admission_availability.trim());
  }

  if (filters.course) {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN courses cr ON cr.id = cc.course_id
      WHERE cc.college_id = c.id
        AND (LOWER(cr.code) = LOWER(?) OR LOWER(cr.short_name) = LOWER(?) OR LOWER(cc.program_title) LIKE LOWER(?))
    )`);
    const courseVal = filters.course.trim();
    params.push(courseVal, courseVal, `%${courseVal}%`);
  }

  if (filters.max_fee !== undefined && filters.max_fee !== '' && Number.isFinite(Number(filters.max_fee))) {
    const maxFee = Number(filters.max_fee);
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      WHERE cc.college_id = c.id
        AND cc.annual_fee_min IS NOT NULL
        AND cc.annual_fee_min <= ?
    )`);
    params.push(maxFee);
  }

  if (filters.score !== undefined && filters.score !== '' && Number.isFinite(Number(filters.score))) {
    const score = Number(filters.score);
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id
        AND ct.cutoff_score IS NOT NULL
        AND ct.cutoff_score <= ?
    )`);
    params.push(score);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const courseSubqueryFilter = filters.course
    ? `AND (LOWER(cr2.code) = LOWER('${filters.course.trim().replace(/'/g, "''")}') OR LOWER(cr2.short_name) = LOWER('${filters.course.trim().replace(/'/g, "''")}'))`
    : '';

  const sortMap = {
    name_asc: 'name ASC',
    name_desc: 'name DESC',
    fees_asc: 'CASE WHEN min_annual_fee IS NULL THEN 1 ELSE 0 END, min_annual_fee ASC, name ASC',
    cutoff_desc: 'CASE WHEN max_cutoff IS NULL THEN 1 ELSE 0 END, max_cutoff DESC, name ASC',
    cutoff_asc: 'CASE WHEN min_cutoff IS NULL THEN 1 ELSE 0 END, min_cutoff ASC, name ASC',
    type_asc: 'institution_type ASC, name ASC'
  };

  const orderBy = sortMap[filters.sort] || sortMap.name_asc;
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 24));
  const offset = (page - 1) * limit;

  const baseSelect = `
    SELECT
      c.id, c.slug, c.name, c.short_name, c.university_affiliation, c.institution_type,
      c.governance, s.name AS state, s.code AS state_code, s.region, c.city,
      c.established_year, c.official_website, c.admission_portal_url, c.image_url, c.logo_url,
      c.short_intro, c.admission_availability, c.data_status, c.source_url, c.last_verified_at,
      (
        SELECT MIN(cc2.annual_fee_min)
        FROM college_courses cc2
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND cc2.annual_fee_min IS NOT NULL ${courseSubqueryFilter}
      ) AS min_annual_fee,
      (
        SELECT MAX(cc2.annual_fee_max)
        FROM college_courses cc2
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND cc2.annual_fee_max IS NOT NULL ${courseSubqueryFilter}
      ) AS max_annual_fee,
      (
        SELECT MIN(ct2.cutoff_score)
        FROM cutoffs ct2
        JOIN college_courses cc2 ON cc2.id = ct2.college_course_id
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL ${courseSubqueryFilter}
      ) AS min_cutoff,
      (
        SELECT MAX(ct2.cutoff_score)
        FROM cutoffs ct2
        JOIN college_courses cc2 ON cc2.id = ct2.college_course_id
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL ${courseSubqueryFilter}
      ) AS max_cutoff
    FROM colleges c
    JOIN states_uts s ON s.id = c.state_id
    ${whereClause}
  `;

  const countRow = await queryOne(`SELECT COUNT(*) AS total FROM colleges c JOIN states_uts s ON s.id = c.state_id ${whereClause}`, params);
  const rows = await queryAll(
    `SELECT * FROM (${baseSelect}) AS college_results ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const collegeIds = rows.map((r) => r.id);
  let coursesByCollege = new Map();
  if (collegeIds.length > 0) {
    const placeholders = collegeIds.map(() => '?').join(',');
    const courseRows = await queryAll(
      `SELECT cc.college_id, cr.code AS course_code, cr.short_name, cc.program_title,
              cc.annual_fee_min, cc.annual_fee_max, cc.fee_data_status
       FROM college_courses cc
       JOIN courses cr ON cr.id = cc.course_id
       WHERE cc.college_id IN (${placeholders})
       ORDER BY cc.id ASC`,
      collegeIds
    );
    for (const cr of courseRows) {
      if (!coursesByCollege.has(cr.college_id)) {
        coursesByCollege.set(cr.college_id, []);
      }
      coursesByCollege.get(cr.college_id).push(cr);
    }
  }

  const items = rows.map((row) => ({
    ...row,
    courses: coursesByCollege.get(row.id) || []
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      total: Number(countRow?.total || 0),
      total_pages: Math.ceil(Number(countRow?.total || 0) / limit) || 1
    }
  };
}

export async function getCollegeDetails(idOrSlug) {
  const isNumericId = /^\d+$/.test(String(idOrSlug));
  const college = await queryOne(
    `SELECT c.*, s.name AS state, s.code AS state_code, s.type AS state_type, s.region
     FROM colleges c
     JOIN states_uts s ON s.id = c.state_id
     WHERE ${isNumericId ? 'c.id = ?' : 'c.slug = ?'}`,
    [isNumericId ? Number(idOrSlug) : String(idOrSlug)]
  );

  if (!college) return null;

  const courseRows = await queryAll(
    `SELECT cc.*, cr.code AS course_code, cr.name AS course_name, cr.short_name AS course_short_name, cr.stream
     FROM college_courses cc
     JOIN courses cr ON cr.id = cc.course_id
     WHERE cc.college_id = ?
     ORDER BY cc.id ASC`,
    [college.id]
  );

  const enrichedCourses = [];
  for (const cc of courseRows) {
    const [fees, cutoffs] = await Promise.all([
      queryAll('SELECT * FROM fee_structures WHERE college_course_id = ? ORDER BY id ASC', [cc.id]),
      queryAll('SELECT * FROM cutoffs WHERE college_course_id = ? ORDER BY year DESC, category ASC', [cc.id])
    ]);
    const expectedCutoff = computeExpectedCutoff(cutoffs);
    enrichedCourses.push({
      ...cc,
      fees,
      cutoffs,
      expected_cutoff: expectedCutoff
    });
  }

  return {
    ...college,
    gallery: safeJsonParse(college.gallery_json, []),
    facilities: safeJsonParse(college.facilities_json, {}),
    admission_process: safeJsonParse(college.admission_process_json, {}),
    courses: enrichedCourses
  };
}

export async function getCollegesForComparison(identifiers = []) {
  const cleanIds = identifiers.slice(0, 4).filter(Boolean);
  const results = [];
  for (const idOrSlug of cleanIds) {
    const detail = await getCollegeDetails(idOrSlug);
    if (detail) {
      results.push(detail);
    }
  }
  return results;
}
