import { queryAll } from '../../database/db.js';
import { computeExpectedCutoff } from './collegeService.js';

export const ADMISSION_DISCLAIMER =
  'Important Notice: Recommendation tiers (Safer, Possible, Higher Competition) are rule-based comparisons against available historical reference cutoffs. They are NOT guaranteed admission predictions. Actual admission depends on the university’s current-year admission policy, CUET-UG subject combination mapping, normalized score calculation, seat matrix, category reservation, and official counselling rounds.';

export async function generateRecommendations(input) {
  const score = Number(input.score);
  if (!Number.isFinite(score) || score < 0 || score > 1200) {
    const err = new Error('Please enter a valid numeric CUET score between 0 and 1200.');
    err.status = 400;
    throw err;
  }

  const course = input.course ? String(input.course).trim() : '';
  const state = input.state ? String(input.state).trim() : '';
  const category = input.category ? String(input.category).trim().toUpperCase() : 'UR';
  const institutionType = input.institution_type ? String(input.institution_type).trim() : '';
  const maxFee =
    input.max_fee !== undefined && input.max_fee !== '' && Number.isFinite(Number(input.max_fee))
      ? Number(input.max_fee)
      : null;

  const where = [];
  const params = [];

  if (course) {
    where.push('(LOWER(cr.code) = LOWER(?) OR LOWER(cr.short_name) = LOWER(?) OR LOWER(cc.program_title) LIKE LOWER(?))');
    params.push(course, course, `%${course}%`);
  }
  if (state) {
    where.push('(LOWER(s.name) = LOWER(?) OR LOWER(s.code) = LOWER(?))');
    params.push(state, state);
  }
  if (institutionType) {
    where.push('LOWER(c.institution_type) = LOWER(?)');
    params.push(institutionType);
  }
  if (maxFee !== null) {
    where.push('(cc.annual_fee_min IS NOT NULL AND cc.annual_fee_min <= ?)');
    params.push(maxFee);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const matchingPrograms = await queryAll(
    `SELECT
      cc.id AS college_course_id,
      cc.program_title,
      cc.duration_years,
      cc.required_cuet_subjects,
      cc.cuet_max_score,
      cc.annual_fee_min,
      cc.annual_fee_max,
      cc.fee_notes,
      cc.fee_data_status,
      cc.source_url AS program_source_url,
      cr.code AS course_code,
      cr.short_name AS course_short_name,
      c.id AS college_id,
      c.slug,
      c.name AS college_name,
      c.short_name AS college_short_name,
      c.university_affiliation,
      c.institution_type,
      c.governance,
      c.city,
      c.image_url,
      c.official_website,
      c.admission_portal_url,
      c.admission_availability,
      c.last_verified_at,
      s.name AS state,
      s.code AS state_code
    FROM college_courses cc
    JOIN courses cr ON cr.id = cc.course_id
    JOIN colleges c ON c.id = cc.college_id
    JOIN states_uts s ON s.id = c.state_id
    ${whereClause}
    ORDER BY c.name ASC`,
    params
  );

  const safer = [];
  const possible = [];
  const higherCompetition = [];
  const withoutCutoff = [];

  if (matchingPrograms.length === 0) {
    return {
      query: { score, course: course || 'All Courses', state: state || 'All India', category, max_fee: maxFee },
      rules: {
        safer: 'Student score is at least 25 marks above the latest available cutoff.',
        possible: 'Student score is within -20 to +24 marks of the latest available cutoff.',
        higher_competition: 'Student score is more than 20 marks below the latest available cutoff.'
      },
      disclaimer: ADMISSION_DISCLAIMER,
      counts: { safer: 0, possible: 0, higher_competition: 0, without_cutoff: 0, total: 0 },
      categories: { safer, possible, higher_competition: higherCompetition, without_cutoff: withoutCutoff }
    };
  }

  const ccIds = matchingPrograms.map((p) => p.college_course_id);
  const placeholders = ccIds.map(() => '?').join(',');
  const allCutoffs = await queryAll(
    `SELECT * FROM cutoffs WHERE college_course_id IN (${placeholders}) ORDER BY year DESC, cutoff_score DESC`,
    ccIds
  );

  const cutoffsByProgram = new Map();
  for (const row of allCutoffs) {
    if (!cutoffsByProgram.has(row.college_course_id)) {
      cutoffsByProgram.set(row.college_course_id, []);
    }
    cutoffsByProgram.get(row.college_course_id).push(row);
  }

  for (const prog of matchingPrograms) {
    const programCutoffs = cutoffsByProgram.get(prog.college_course_id) || [];
    const numericCutoffs = programCutoffs.filter((c) => c.cutoff_score !== null && c.cutoff_score !== undefined);

    if (numericCutoffs.length === 0) {
      withoutCutoff.push({
        ...prog,
        student_score: score,
        previous_year_cutoff: null,
        cutoff_year: null,
        score_difference: null,
        expected_cutoff: null,
        historical_cutoffs: [],
        recommendation_category: 'Cutoff Not Available',
        data_status: 'unavailable',
        note: 'Official numeric cutoff is Not Available. Check the university admission portal for round-wise allocation rules.'
      });
      continue;
    }

    // Prefer exact requested category; fall back to UR or All if requested category is unavailable
    const exactCategoryRows = numericCutoffs.filter((c) => c.category.toUpperCase() === category);
    const chosenList = exactCategoryRows.length > 0 ? exactCategoryRows : numericCutoffs;
    const latest = chosenList[0];
    const cutoffValue = Number(latest.cutoff_score);
    const diff = Number((score - cutoffValue).toFixed(2));
    const expected = computeExpectedCutoff(chosenList);

    let tier = 'Higher Competition';
    if (diff >= 25) {
      tier = 'Safer Options';
    } else if (diff >= -20) {
      tier = 'Possible Options';
    }

    const enriched = {
      ...prog,
      student_score: score,
      previous_year_cutoff: cutoffValue,
      cutoff_year: latest.year,
      cutoff_round: latest.round_name,
      cutoff_category_used: latest.category,
      category_fallback_used: exactCategoryRows.length === 0 && category !== latest.category,
      max_score_scale: latest.max_score || prog.cuet_max_score || null,
      score_difference: diff,
      expected_cutoff: expected,
      historical_cutoffs: chosenList.map((c) => ({
        year: c.year,
        round_name: c.round_name,
        category: c.category,
        cutoff_score: c.cutoff_score,
        max_score: c.max_score,
        data_status: c.data_status,
        source_url: c.source_url
      })),
      recommendation_category: tier,
      cutoff_data_status: latest.data_status,
      cutoff_notes: latest.notes,
      cutoff_source_url: latest.source_url
    };

    if (tier === 'Safer Options') {
      safer.push(enriched);
    } else if (tier === 'Possible Options') {
      possible.push(enriched);
    } else {
      higherCompetition.push(enriched);
    }
  }

  safer.sort((a, b) => b.score_difference - a.score_difference);
  possible.sort((a, b) => b.score_difference - a.score_difference);
  higherCompetition.sort((a, b) => b.score_difference - a.score_difference);

  return {
    query: { score, course: course || 'All Courses', state: state || 'All India', category, max_fee: maxFee },
    rules: {
      safer: 'Student score is at least 25 marks above the latest available cutoff.',
      possible: 'Student score is within -20 to +24 marks of the latest available cutoff.',
      higher_competition: 'Student score is more than 20 marks below the latest available cutoff.'
    },
    disclaimer: ADMISSION_DISCLAIMER,
    counts: {
      safer: safer.length,
      possible: possible.length,
      higher_competition: higherCompetition.length,
      without_cutoff: withoutCutoff.length,
      total: matchingPrograms.length
    },
    categories: {
      safer,
      possible,
      higher_competition: higherCompetition,
      without_cutoff: withoutCutoff
    }
  };
}
