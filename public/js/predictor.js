import { apiFetch, dataStatusBadge, escapeHtml, formatFeeRange } from './api.js';
import { initLayout } from './layout.js';

initLayout('predictor');

const pScore = document.getElementById('pScore');
const pScale = document.getElementById('pScale');
const pCourse = document.getElementById('pCourse');
const pState = document.getElementById('pState');
const pCategory = document.getElementById('pCategory');
const pCutoffAvail = document.getElementById('pCutoffAvail');
const pMaxFee = document.getElementById('pMaxFee');
const form = document.getElementById('predictorForm');
const errBox = document.getElementById('predictorError');
const resultsEl = document.getElementById('predictorResults');

async function loadOptions() {
  const meta = await apiFetch('/api/meta');
  meta.courses.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.code;
    opt.textContent = `${c.short_name} — ${c.name}`;
    pCourse.appendChild(opt);
  });
  meta.states.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.name;
    opt.textContent = `${s.name} (${s.type === 'Union Territory' ? 'UT' : 'State'})`;
    pState.appendChild(opt);
  });

  const qs = new URLSearchParams(window.location.search);
  if (qs.get('score')) pScore.value = qs.get('score');
  if (qs.get('score_scale')) pScale.value = qs.get('score_scale');
  if (qs.get('course')) pCourse.value = qs.get('course');
  if (qs.get('state')) pState.value = qs.get('state');
  if (qs.get('category')) pCategory.value = qs.get('category');
  if (qs.get('cutoff_available')) pCutoffAvail.value = qs.get('cutoff_available');
  if (qs.get('max_fee')) pMaxFee.value = qs.get('max_fee');

  if (pScore.value.trim() !== '') {
    runPrediction();
  } else {
    resultsEl.innerHTML = `
      <div class="card cc-card p-4 text-center text-muted">
        Enter your CUET score above to see Safer, Possible, Higher Competition, and Cutoff Not Available options.
      </div>`;
  }
}

function renderTierCard(item, tierClass, badgeClass) {
  const pctDiff = item.percent_difference !== null && item.percent_difference !== undefined
    ? `${item.percent_difference > 0 ? '+' : ''}${item.percent_difference}%`
    : 'N/A';
  const rawDiff = item.score_difference !== null && item.score_difference !== undefined
    ? ` (${item.score_difference > 0 ? '+' : ''}${item.score_difference} marks)`
    : '';
  const trendHtml =
    item.historical_cutoffs && item.historical_cutoffs.length > 0
      ? item.historical_cutoffs
          .map((h) => `${escapeHtml(h.academic_year || h.year)} (${escapeHtml(h.category)}): ${escapeHtml(h.cutoff_score)}${h.max_score ? '/' + escapeHtml(h.max_score) : ''}`)
          .join(' | ')
      : 'Not Available';
  const expectedText = item.expected_cutoff
    ? `${item.expected_cutoff.value}${item.expected_cutoff.max_score ? '/' + item.expected_cutoff.max_score : ''} (Estimated)`
    : 'Not Available';
  const basisBadge =
    item.suitability_basis === 'Historical Cutoff Available'
      ? '<span class="badge badge-official">Historical Cutoff Available</span>'
      : '<span class="badge badge-estimated">Estimated Admission Suitability</span>';

  return `
    <div class="card cc-card ${tierClass} p-3 mb-3">
      <div class="row g-3 align-items-center">
        <div class="col-md-8">
          <div class="d-flex flex-wrap gap-2 mb-1">
            <span class="badge ${badgeClass}">${escapeHtml(item.recommendation_category)}</span>
            ${basisBadge}
            <span class="badge bg-light text-dark border">${escapeHtml(item.institution_type)}</span>
            ${dataStatusBadge(item.cutoff_data_status)}
          </div>
          <h5 class="fw-bold mb-1">
            <a href="/college.html?slug=${encodeURIComponent(item.slug)}" class="text-decoration-none">${escapeHtml(item.college_name)}</a>
          </h5>
          <p class="small text-muted mb-2">${escapeHtml(item.program_title)} • ${escapeHtml(item.city)}, ${escapeHtml(item.state)}</p>
          <div class="row g-2 small">
            <div class="col-sm-4"><strong>Previous Cutoff:</strong> ${escapeHtml(item.previous_year_cutoff)}${item.max_score_scale ? '/' + escapeHtml(item.max_score_scale) : ''} (${escapeHtml(item.academic_year || item.cutoff_year)})</div>
            <div class="col-sm-4"><strong>Your Score:</strong> ${escapeHtml(item.student_score)}/${escapeHtml(item.student_scale)} (${escapeHtml(item.student_percent)}%)</div>
            <div class="col-sm-4"><strong>Calibrated Diff:</strong> <span class="fw-bold">${escapeHtml(pctDiff)}${escapeHtml(rawDiff)}</span></div>
            <div class="col-sm-6"><strong>Historical Trend:</strong> ${trendHtml}</div>
            <div class="col-sm-6"><strong>Expected Cutoff:</strong> ${escapeHtml(expectedText)}</div>
            <div class="col-sm-6"><strong>Methodology:</strong> ${escapeHtml(item.scoring_methodology || 'Reference CUET Score')}</div>
            <div class="col-sm-6"><strong>Annual Fees:</strong> ${escapeHtml(formatFeeRange(item.annual_fee_min, item.annual_fee_max))}</div>
          </div>
          <div class="small text-info-emphasis mt-1">${escapeHtml(item.calibration_note || '')}</div>
          ${item.subject_combination ? `<div class="small text-muted mt-1"><strong>CUET Subjects:</strong> ${escapeHtml(item.subject_combination)}</div>` : ''}
          ${item.category_fallback_used ? `<div class="small text-muted mt-1">Note: Category-specific cutoff unavailable; compared against ${escapeHtml(item.cutoff_category_used)} cutoff.</div>` : ''}
          ${item.cutoff_notes ? `<div class="small text-muted mt-1">${escapeHtml(item.cutoff_notes)}</div>` : ''}
        </div>
        <div class="col-md-4 text-md-end d-flex flex-column gap-2">
          <a href="/college.html?slug=${encodeURIComponent(item.slug)}" class="btn btn-view-details">View College Profile</a>
          <a href="${escapeHtml(item.admission_portal_url || item.official_website)}" target="_blank" rel="noopener" class="btn btn-outline-primary btn-sm">Official Admission Portal ↗</a>
        </div>
      </div>
    </div>
  `;
}

function renderTierSection(title, items, tierClass, badgeClass, emptyText) {
  return `
    <div class="mb-4">
      <h4 class="fw-bold mb-2">${escapeHtml(title)} <span class="badge bg-secondary">${items.length}</span></h4>
      ${
        items.length === 0
          ? `<div class="card cc-card p-3 small text-muted">${escapeHtml(emptyText)}</div>`
          : items.map((item) => renderTierCard(item, tierClass, badgeClass)).join('')
      }
    </div>
  `;
}

async function runPrediction() {
  errBox.classList.add('d-none');
  const scoreVal = pScore.value.trim();
  if (scoreVal === '' || !Number.isFinite(Number(scoreVal)) || Number(scoreVal) < 0 || Number(scoreVal) > 1200) {
    errBox.textContent = 'Please enter a valid CUET score between 0 and 1200.';
    errBox.classList.remove('d-none');
    return;
  }

  resultsEl.innerHTML = '<div class="text-center py-4"><div class="spinner-border text-primary"></div><p class="small text-muted mt-2">Running Stage 1 filtering and Stage 2 score calibration...</p></div>';

  const params = new URLSearchParams();
  params.set('score', scoreVal);
  params.set('score_scale', pScale.value);
  if (pCourse.value) params.set('course', pCourse.value);
  if (pState.value) params.set('state', pState.value);
  if (pCategory.value) params.set('category', pCategory.value);
  if (pCutoffAvail.value) params.set('cutoff_available', pCutoffAvail.value);
  if (pMaxFee.value.trim()) params.set('max_fee', pMaxFee.value.trim());

  window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);

  try {
    const data = await apiFetch(`/api/recommend?${params.toString()}`);
    const c = data.categories;

    if (data.counts.total === 0) {
      resultsEl.innerHTML = `
        <div class="card cc-card p-4 text-center">
          <h5 class="fw-bold mb-2">No Matching Programs Found</h5>
          <p class="text-muted small mb-3">Try broadening your state, course, or fee filter to view participating institutions across India.</p>
          <div><a href="/colleges.html" class="btn btn-primary btn-sm">Explore All Colleges</a></div>
        </div>`;
      return;
    }

    const unlistedHtml =
      c.without_cutoff.length === 0
        ? ''
        : `
        <div class="mb-4">
          <h4 class="fw-bold mb-2">Cutoff Data Not Available <span class="badge bg-secondary">${c.without_cutoff.length}</span></h4>
          <p class="small text-muted">These institutions matched your Stage 1 course and location filters, but historical numeric cutoffs are unavailable. They are never excluded or falsely labeled as guaranteed safe options.</p>
          <div class="row g-3">
            ${c.without_cutoff
              .map(
                (u) => `
              <div class="col-md-6">
                <div class="card cc-card p-3 h-100">
                  <div class="d-flex justify-content-between align-items-start mb-1">
                    <span class="badge bg-primary-subtle text-primary">${escapeHtml(u.institution_type)}</span>
                    <span class="badge badge-unavailable">Cutoff Data Not Available</span>
                  </div>
                  <h6 class="fw-bold mb-1"><a href="/college.html?slug=${encodeURIComponent(u.slug)}" class="text-decoration-none">${escapeHtml(u.college_name)}</a></h6>
                  <div class="small text-muted mb-1">${escapeHtml(u.program_title)} • ${escapeHtml(u.city)}, ${escapeHtml(u.state)}</div>
                  <div class="small text-muted fst-italic mb-2">${escapeHtml(u.note)}</div>
                  <div class="small mb-2"><strong>Fees:</strong> ${escapeHtml(formatFeeRange(u.annual_fee_min, u.annual_fee_max))}</div>
                  <div class="mt-auto d-flex gap-2">
                    <a href="/college.html?slug=${encodeURIComponent(u.slug)}" class="btn btn-sm btn-view-details">View Details</a>
                    <a href="${escapeHtml(u.admission_portal_url || u.official_website)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary">Admission Portal ↗</a>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>`;

    resultsEl.innerHTML = `
      <div class="alert alert-warning small mb-4">
        <strong>Academic Disclaimer:</strong> ${escapeHtml(data.disclaimer)}
      </div>

      <div class="row g-3 mb-4">
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value">${data.counts.total}</div><div class="small text-muted">Total Matching</div></div></div>
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value text-success">${data.counts.safer}</div><div class="small text-muted">Safer Options</div></div></div>
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value text-primary">${data.counts.possible}</div><div class="small text-muted">Possible Options</div></div></div>
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value text-warning">${data.counts.higher_competition}</div><div class="small text-muted">Higher Comp.</div></div></div>
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value text-success">${data.counts.verified_cutoff_programs}</div><div class="small text-muted">Verified Cutoff</div></div></div>
        <div class="col-6 col-md-2"><div class="cc-stat-tile"><div class="cc-stat-value text-secondary">${data.counts.without_cutoff}</div><div class="small text-muted">Cutoff Unavail.</div></div></div>
      </div>

      ${renderTierSection('Safer Options', c.safer, 'tier-safer', 'bg-success', 'No colleges with verified/reference cutoffs fell 3.0%+ below your calibrated score for these filters.')}
      ${renderTierSection('Possible Options', c.possible, 'tier-possible', 'bg-primary', 'No colleges fell within ±3.0% of your calibrated score for these filters.')}
      ${renderTierSection('Higher Competition', c.higher_competition, 'tier-higher', 'bg-warning text-dark', 'No colleges fell in the Higher Competition bracket for these filters.')}
      ${unlistedHtml}
    `;
  } catch (err) {
    resultsEl.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  runPrediction();
});

loadOptions();
