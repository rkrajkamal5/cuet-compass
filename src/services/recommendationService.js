import { queryAll } from '../../database/db.js';
import {
  calibrateScoreComparison,
  computeExpectedCutoff,
  UNAVAILABLE_CUTOFF_MESSAGE
} from './calibration.js';

export const ADMISSION_DISCLAIMER =
  'Important Notice: Recommendation tiers (Safer Options, Possible Options, Higher Competition) compare your score against available historical cutoffs using compatible scale calibration. They are NOT guaranteed admission predictions. Actual admission depends on each university’s current-year admission policy, CUET-UG subject mapping, normalized score calculation, seat availability, category rules, and official counselling rounds.';

export async function generateRecommendations(input) {
  const score = Number(input.score);
  if (!Number.isFinite(score) || score < 0 || score > 1200) {
    const err = new Error('Please enter a valid numeric CUET score between 0 and 1200.');
    err.status = 400;
    throw err;
  }

  const scoreScale =
    input.score_scale !== undefined && input.score_scale !== '' && Number.isFinite(Number(input.score_scale))
      ? Number(input.score_scale)
      : 800;
  if (scoreScale <= 0 || scoreScale > 1200) {
    const err = new Error('Score scale must be between 1 and 1200.');
    err.status = 400;
    throw err;
  }

  const course = input.course ? String(input.course).trim() : '';
  const state = input.state ? String(input.state).trim() : '';
  const category = input.category ? String(input.category).trim().toUpperCase() : 'UR';
  const institutionType = input.institution_type ? String(input.institution_type).trim() : '';
  const cutoffFilter = (input.cutoff_available || 'all').toLowerCase();
  const maxFee =
    input.max_fee !== undefined && input.max_fee !== '' && Number.isFinite(Number(input.max_fee))
      ? Number(input.max_fee)
      : null;

  // STAGE 1: College Eligibility Filtering (course, state, university type, fees — NO cutoff requirement!)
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
      query: { score, score_scale: scoreScale, course: course || 'All Courses', state: state || 'All India', category, max_fee: maxFee },
      rules: {
        safer: 'Calibrated score is at least +3.0% (+25 marks on an 800-scale) above the latest available cutoff.',
        possible: 'Calibrated score is within -3.0% to +2.99% (-20 to +24 marks on an 800-scale) of the latest available cutoff.',
        higher_competition: 'Calibrated score is more than 3.0% below the latest available cutoff.'
      },
      disclaimer: ADMISSION_DISCLAIMER,
      counts: {
        safer: 0,
        possible: 0,
        higher_competition: 0,
        without_cutoff: 0,
        verified_cutoff_programs: 0,
        estimated_suitability_programs: 0,
        total: 0
      },
      categories: { safer, possible, higher_competition: higherCompetition, without_cutoff: withoutCutoff }
    };
  }

  // STAGE 2: Score-Based Recommendation & Calibration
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

  let verifiedCutoffPrograms = 0;
  let estimatedSuitabilityPrograms = 0;

  for (const prog of matchingPrograms) {
    const programCutoffs = cutoffsByProgram.get(prog.college_course_id) || [];
    const numericCutoffs = programCutoffs.filter((c) => c.cutoff_score !== null && c.cutoff_score !== undefined);

    if (numericCutoffs.length === 0) {
      if (cutoffFilter === 'yes') continue;
      withoutCutoff.push({
        ...prog,
        student_score: score,
        student_scale: scoreScale,
        previous_year_cutoff: null,
        cutoff_year: null,
        score_difference: null,
        percent_difference: null,
        expected_cutoff: null,
        historical_cutoffs: [],
        suitability_basis: 'Cutoff Data Not Available',
        recommendation_category: 'Cutoff Data Not Available',
        data_status: 'unavailable',
        note: UNAVAILABLE_CUTOFF_MESSAGE
      });
      continue;
    }

    if (cutoffFilter === 'no') continue;

    // Prefer exact requested category; fall back to UR or available category transparently
    const exactCategoryRows = numericCutoffs.filter((c) => c.category.toUpperCase() === category);
    const urRows = numericCutoffs.filter((c) => c.category.toUpperCase() === 'UR');
    const chosenList = exactCategoryRows.length > 0 ? exactCategoryRows : (urRows.length > 0 ? urRows : numericCutoffs);
    const latest = chosenList[0];

    const calibration = calibrateScoreComparison(score, scoreScale, latest);
    const expected = computeExpectedCutoff(chosenList);

    const isVerified = latest.data_status === 'official' || latest.verification_status === 'verified';
    if (isVerified) verifiedCutoffPrograms++;
    else estimatedSuitabilityPrograms++;

    const suitabilityBasis = isVerified ? 'Historical Cutoff Available' : 'Estimated Admission Suitability';

    const enriched = {
      ...prog,
      student_score: score,
      student_scale: scoreScale,
      student_percent: calibration.student_percent,
      previous_year_cutoff: calibration.cutoff_score,
      cutoff_year: latest.year,
      academic_year: latest.academic_year || `${latest.year}-${String((latest.year + 1) % 100).padStart(2, '0')}`,
      cutoff_round: latest.round_name,
      cutoff_category_used: latest.category,
      category_fallback_used: exactCategoryRows.length === 0 && category !== latest.category,
      max_score_scale: latest.max_score || prog.cuet_max_score || null,
      scoring_methodology: latest.scoring_methodology || null,
      subject_combination: latest.subject_combination || prog.required_cuet_subjects || null,
      score_difference: calibration.raw_difference,
      percent_difference: calibration.percent_difference,
      scale_calibrated: calibration.scale_calibrated,
      calibration_note: calibration.calibration_note,
      expected_cutoff: expected,
      historical_cutoffs: chosenList.map((c) => ({
        year: c.year,
        academic_year: c.academic_year,
        round_name: c.round_name,
        category: c.category,
        cutoff_score: c.cutoff_score,
        cutoff_min: c.cutoff_min,
        cutoff_max: c.cutoff_max,
        max_score: c.max_score,
        scoring_methodology: c.scoring_methodology,
        data_status: c.data_status,
        verification_status: c.verification_status,
        source_url: c.source_url
      })),
      suitability_basis: suitabilityBasis,
      recommendation_category: calibration.tier,
      cutoff_data_status: latest.data_status,
      verification_status: latest.verification_status,
      cutoff_notes: latest.notes,
      cutoff_source_url: latest.source_url
    };

    if (calibration.tier === 'Safer Options') {
      safer.push(enriched);
    } else if (calibration.tier === 'Possible Options') {
      possible.push(enriched);
    } else {
      higherCompetition.push(enriched);
    }
  }

  safer.sort((a, b) => b.percent_difference - a.percent_difference);
  possible.sort((a, b) => b.percent_difference - a.percent_difference);
  higherCompetition.sort((a, b) => b.percent_difference - a.percent_difference);

  return {
    query: { score, score_scale: scoreScale, course: course || 'All Courses', state: state || 'All India', category, max_fee: maxFee, cutoff_available: cutoffFilter },
    rules: {
      safer: 'Calibrated score is at least +3.0% (+25 marks on an 800-scale) above the latest available cutoff.',
      possible: 'Calibrated score is within -3.0% to +2.99% (-20 to +24 marks on an 800-scale) of the latest available cutoff.',
      higher_competition: 'Calibrated score is more than 3.0% below the latest available cutoff.'
    },
    disclaimer: ADMISSION_DISCLAIMER,
    counts: {
      safer: safer.length,
      possible: possible.length,
      higher_competition: higherCompetition.length,
      without_cutoff: withoutCutoff.length,
      verified_cutoff_programs: verifiedCutoffPrograms,
      estimated_suitability_programs: estimatedSuitabilityPrograms,
      total: safer.length + possible.length + higherCompetition.length + withoutCutoff.length
    },
    categories: {
      safer,
      possible,
      higher_competition: higherCompetition,
      without_cutoff: withoutCutoff
    }
  };
}
