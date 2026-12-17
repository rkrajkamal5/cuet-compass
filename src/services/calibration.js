export const UNAVAILABLE_CUTOFF_MESSAGE =
  'Historical CUET cutoff data is currently unavailable for this college.';

export function computeExpectedCutoff(cutoffsForCourse = []) {
  // Group by compatible scoring methodology + max_score so incompatible scales (e.g. 800 vs 1000) are never mixed.
  const groups = new Map();
  for (const row of cutoffsForCourse) {
    if (row.cutoff_score === null || row.cutoff_score === undefined) continue;
    const yr = Number(row.year);
    const val = Number(row.cutoff_score);
    if (!Number.isFinite(yr) || !Number.isFinite(val)) continue;
    const key = `${row.scoring_methodology || 'default'}|${row.max_score || 'none'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  // Pick the group with the most distinct years (tie-break by latest year)
  let bestGroup = null;
  let bestYears = [];
  for (const rows of groups.values()) {
    const byYear = new Map();
    for (const r of rows) {
      const yr = Number(r.year);
      const val = Number(r.cutoff_score);
      if (!byYear.has(yr) || val > byYear.get(yr)) {
        byYear.set(yr, val);
      }
    }
    const years = [...byYear.keys()].sort((a, b) => a - b);
    if (years.length >= 2 && years.length >= bestYears.length) {
      bestGroup = { byYear, sample: rows[0] };
      bestYears = years;
    }
  }

  if (!bestGroup || bestYears.length < 2) {
    return null;
  }

  const latestYr = bestYears[bestYears.length - 1];
  const prevYr = bestYears[bestYears.length - 2];
  const latestVal = bestGroup.byYear.get(latestYr);
  const prevVal = bestGroup.byYear.get(prevYr);
  const delta = latestVal - prevVal;
  const maxScale = bestGroup.sample.max_score ? Number(bestGroup.sample.max_score) : null;
  const maxShift = maxScale === 100 ? 4 : 15;
  const boundedShift = Math.max(-maxShift, Math.min(maxShift, delta * 0.5));
  const projected = maxScale === 100
    ? Number((latestVal + boundedShift).toFixed(2))
    : Math.round(latestVal + boundedShift);

  return {
    value: projected,
    max_score: maxScale,
    scoring_methodology: bestGroup.sample.scoring_methodology || null,
    methodology: `Estimated using ${bestYears.length}-year compatible historical trend (${prevYr}–${latestYr}); not an official university prediction.`,
    data_status: 'estimated'
  };
}

export function calibrateScoreComparison(studentScore, studentScale, cutoffRow) {
  const score = Number(studentScore);
  const scale = Number(studentScale) > 0 ? Number(studentScale) : 800;
  const cutoffScore = Number(cutoffRow.cutoff_score);
  const cutoffMax = cutoffRow.max_score ? Number(cutoffRow.max_score) : null;

  const studentPercent = Number(((score / scale) * 100).toFixed(2));

  if (cutoffMax && cutoffMax > 0) {
    const cutoffPercent = Number(((cutoffScore / cutoffMax) * 100).toFixed(2));
    const percentDiff = Number((studentPercent - cutoffPercent).toFixed(2));
    const sameScale = cutoffMax === scale;
    const rawDiff = sameScale ? Number((score - cutoffScore).toFixed(2)) : null;

    let tier = 'Higher Competition';
    if (percentDiff >= 3.0) {
      tier = 'Safer Options';
    } else if (percentDiff >= -3.0) {
      tier = 'Possible Options';
    }

    const calibrationNote = sameScale
      ? `Direct comparison on ${scale}-mark scale (${cutoffPercent}% cutoff vs ${studentPercent}% yours).`
      : `Scale calibrated: Your ${score}/${scale} (${studentPercent}%) compared with ${cutoffScore}/${cutoffMax} (${cutoffPercent}%) [${cutoffRow.scoring_methodology || 'Normalized'}].`;

    return {
      student_score: score,
      student_scale: scale,
      student_percent: studentPercent,
      cutoff_score: cutoffScore,
      cutoff_max_score: cutoffMax,
      cutoff_percent: cutoffPercent,
      raw_difference: rawDiff,
      percent_difference: percentDiff,
      scale_calibrated: !sameScale,
      calibration_note: calibrationNote,
      tier
    };
  }

  // Fallback when historical cutoff has no max_score metadata
  const rawDiff = Number((score - cutoffScore).toFixed(2));
  const percentDiff = Number(((rawDiff / scale) * 100).toFixed(2));
  let tier = 'Higher Competition';
  if (rawDiff >= 25) tier = 'Safer Options';
  else if (rawDiff >= -20) tier = 'Possible Options';

  return {
    student_score: score,
    student_scale: scale,
    student_percent: studentPercent,
    cutoff_score: cutoffScore,
    cutoff_max_score: null,
    cutoff_percent: null,
    raw_difference: rawDiff,
    percent_difference: percentDiff,
    scale_calibrated: false,
    calibration_note: 'Historical cutoff scale unspecified; compared directly with caution.',
    tier
  };
}
