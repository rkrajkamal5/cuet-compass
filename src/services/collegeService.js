import { queryAll, queryOne } from '../../database/db.js';
import {
  calibrateScoreComparison,
  computeExpectedCutoff,
  UNAVAILABLE_CUTOFF_MESSAGE
} from './calibration.js';

export { computeExpectedCutoff };

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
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
        (SELECT COUNT(*) FROM cutoffs WHERE cutoff_score IS NOT NULL) AS total_cutoffs,
        (SELECT COUNT(DISTINCT college_id) FROM cutoffs WHERE cutoff_score IS NOT NULL) AS colleges_with_cutoffs,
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
      colleges_with_cutoffs: Number(stats?.colleges_with_cutoffs || 0),
      total_sources: Number(stats?.total_sources || 0)
    }
  };
}

export async function searchColleges(filters = {}) {
  const where = [];
  const params = [];

  // STAGE 1: College Eligibility & Discovery Filters (never require cutoffs unless explicitly requested)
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

  const courseVal = filters.course ? filters.course.trim() : '';
  if (courseVal) {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN courses cr ON cr.id = cc.course_id
      WHERE cc.college_id = c.id
        AND (LOWER(cr.code) = LOWER(?) OR LOWER(cr.short_name) = LOWER(?) OR LOWER(cc.program_title) LIKE LOWER(?))
    )`);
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

  const cutoffAvailable = (filters.cutoff_available || 'all').toLowerCase();
  if (cutoffAvailable === 'yes') {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id AND ct.cutoff_score IS NOT NULL
    )`);
  } else if (cutoffAvailable === 'no') {
    where.push(`NOT EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id AND ct.cutoff_score IS NOT NULL
    )`);
  }

  if (filters.category && filters.category !== 'ALL' && cutoffAvailable === 'yes') {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id AND LOWER(ct.category) = LOWER(?) AND ct.cutoff_score IS NOT NULL
    )`);
    params.push(filters.category.trim());
  }

  if (filters.max_cutoff !== undefined && filters.max_cutoff !== '' && Number.isFinite(Number(filters.max_cutoff))) {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id AND ct.cutoff_score IS NOT NULL AND ct.cutoff_score <= ?
    )`);
    params.push(Number(filters.max_cutoff));
  }

  if (filters.min_cutoff !== undefined && filters.min_cutoff !== '' && Number.isFinite(Number(filters.min_cutoff))) {
    where.push(`EXISTS (
      SELECT 1 FROM college_courses cc
      JOIN cutoffs ct ON ct.college_course_id = cc.id
      WHERE cc.college_id = c.id AND ct.cutoff_score IS NOT NULL AND ct.cutoff_score >= ?
    )`);
    params.push(Number(filters.min_cutoff));
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const safeCourseLiteral = courseVal.replace(/'/g, "''");
  const courseSubqueryFilter = courseVal
    ? `AND (LOWER(cr2.code) = LOWER('${safeCourseLiteral}') OR LOWER(cr2.short_name) = LOWER('${safeCourseLiteral}'))`
    : '';

  const categoryVal = filters.category ? filters.category.trim().toUpperCase() : '';
  const safeCatLiteral = categoryVal.replace(/'/g, "''");
  const catSubqueryFilter =
    categoryVal && categoryVal !== 'ALL' ? `AND UPPER(ct2.category) = UPPER('${safeCatLiteral}')` : '';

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
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL ${courseSubqueryFilter} ${catSubqueryFilter}
      ) AS min_cutoff,
      (
        SELECT MAX(ct2.cutoff_score)
        FROM cutoffs ct2
        JOIN college_courses cc2 ON cc2.id = ct2.college_course_id
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL ${courseSubqueryFilter} ${catSubqueryFilter}
      ) AS max_cutoff,
      (
        SELECT COUNT(*)
        FROM cutoffs ct2
        JOIN college_courses cc2 ON cc2.id = ct2.college_course_id
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL ${courseSubqueryFilter}
      ) AS cutoff_record_count,
      (
        SELECT COUNT(*)
        FROM cutoffs ct2
        JOIN college_courses cc2 ON cc2.id = ct2.college_course_id
        JOIN courses cr2 ON cr2.id = cc2.course_id
        WHERE cc2.college_id = c.id AND ct2.cutoff_score IS NOT NULL
          AND (ct2.data_status = 'official' OR ct2.verification_status = 'verified')
          ${courseSubqueryFilter}
      ) AS verified_cutoff_count
    FROM colleges c
    JOIN states_uts s ON s.id = c.state_id
    ${whereClause}
  `;

  // Fetch all Stage-1 matching colleges (small dataset <= ~500, enables accurate two-stage calibration & summary counts)
  const allRows = await queryAll(`SELECT * FROM (${baseSelect}) AS college_results ORDER BY name ASC`, params);

  const hasScore = filters.score !== undefined && filters.score !== '' && Number.isFinite(Number(filters.score));
  const studentScore = hasScore ? Number(filters.score) : null;
  const studentScale =
    filters.score_scale !== undefined && filters.score_scale !== '' && Number.isFinite(Number(filters.score_scale))
      ? Number(filters.score_scale)
      : 800;

  let cutoffRowsByCollege = new Map();
  if (allRows.length > 0) {
    const ids = allRows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const cutoffs = await queryAll(
      `SELECT ct.*, cc.college_id, cr.code AS course_code, cr.short_name AS course_short_name
       FROM cutoffs ct
       JOIN college_courses cc ON cc.id = ct.college_course_id
       JOIN courses cr ON cr.id = cc.course_id
       WHERE cc.college_id IN (${ph}) AND ct.cutoff_score IS NOT NULL
       ORDER BY ct.year DESC, ct.cutoff_score ASC`,
      ids
    );
    for (const ct of cutoffs) {
      if (courseVal && ct.course_code.toLowerCase() !== courseVal.toLowerCase() && ct.course_short_name.toLowerCase() !== courseVal.toLowerCase()) {
        continue;
      }
      if (!cutoffRowsByCollege.has(ct.college_id)) {
        cutoffRowsByCollege.set(ct.college_id, []);
      }
      cutoffRowsByCollege.get(ct.college_id).push(ct);
    }
  }

  let withVerifiedCutoff = 0;
  let withEstimatedSuitability = 0;
  let withoutCutoffData = 0;

  const enriched = allRows.map((row) => {
    const cRows = cutoffRowsByCollege.get(row.id) || [];
    const verifiedRows = cRows.filter((r) => r.data_status === 'official' || r.verification_status === 'verified');
    let cutoffGroup = 'cutoff_unavailable';
    if (verifiedRows.length > 0) {
      cutoffGroup = 'historical_cutoff_available';
      withVerifiedCutoff++;
    } else if (cRows.length > 0) {
      cutoffGroup = 'estimated_suitability';
      withEstimatedSuitability++;
    } else {
      withoutCutoffData++;
    }

    let scoreMatch = null;
    if (hasScore && cRows.length > 0) {
      const catMatches = categoryVal ? cRows.filter((r) => r.category.toUpperCase() === categoryVal) : [];
      const chosen = catMatches.length > 0 ? catMatches[0] : cRows[0];
      const cal = calibrateScoreComparison(studentScore, studentScale, chosen);
      scoreMatch = {
        ...cal,
        year: chosen.year,
        academic_year: chosen.academic_year,
        category_used: chosen.category,
        round_name: chosen.round_name,
        scoring_methodology: chosen.scoring_methodology,
        data_status: chosen.data_status
      };
    }

    return {
      ...row,
      cutoff_group: cutoffGroup,
      cutoff_message:
        cutoffGroup === 'cutoff_unavailable' ? UNAVAILABLE_CUTOFF_MESSAGE : null,
      score_match: scoreMatch
    };
  });

  // Sort Stage 2 results cleanly
  const sortKey = filters.sort || (hasScore ? 'score_suitability' : 'name_asc');
  enriched.sort((a, b) => {
    if (sortKey === 'score_suitability' && hasScore) {
      const rank = (item) => {
        if (!item.score_match) return 4;
        if (item.score_match.tier === 'Safer Options') return 1;
        if (item.score_match.tier === 'Possible Options') return 2;
        return 3;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (a.score_match && b.score_match) {
        return b.score_match.percent_difference - a.score_match.percent_difference;
      }
      return a.name.localeCompare(b.name);
    }
    if (sortKey === 'fees_asc') {
      if (a.min_annual_fee == null && b.min_annual_fee == null) return a.name.localeCompare(b.name);
      if (a.min_annual_fee == null) return 1;
      if (b.min_annual_fee == null) return -1;
      return a.min_annual_fee - b.min_annual_fee || a.name.localeCompare(b.name);
    }
    if (sortKey === 'cutoff_desc') {
      if (a.max_cutoff == null && b.max_cutoff == null) return a.name.localeCompare(b.name);
      if (a.max_cutoff == null) return 1;
      if (b.max_cutoff == null) return -1;
      return b.max_cutoff - a.max_cutoff || a.name.localeCompare(b.name);
    }
    if (sortKey === 'cutoff_asc') {
      if (a.min_cutoff == null && b.min_cutoff == null) return a.name.localeCompare(b.name);
      if (a.min_cutoff == null) return 1;
      if (b.min_cutoff == null) return -1;
      return a.min_cutoff - b.min_cutoff || a.name.localeCompare(b.name);
    }
    if (sortKey === 'type_asc') {
      return a.institution_type.localeCompare(b.institution_type) || a.name.localeCompare(b.name);
    }
    if (sortKey === 'name_desc') {
      return b.name.localeCompare(a.name);
    }
    return a.name.localeCompare(b.name);
  });

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 24));
  const offset = (page - 1) * limit;
  const pagedRows = enriched.slice(offset, offset + limit);

  const collegeIds = pagedRows.map((r) => r.id);
  const coursesByCollege = new Map();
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

  const items = pagedRows.map((row) => ({
    ...row,
    courses: coursesByCollege.get(row.id) || []
  }));

  return {
    items,
    summary: {
      total_matching: enriched.length,
      with_verified_cutoff: withVerifiedCutoff,
      with_estimated_suitability: withEstimatedSuitability,
      without_cutoff_data: withoutCutoffData
    },
    pagination: {
      page,
      limit,
      total: enriched.length,
      total_pages: Math.ceil(enriched.length / limit) || 1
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
