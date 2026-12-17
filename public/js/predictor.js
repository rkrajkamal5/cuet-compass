import { apiFetch, dataStatusBadge, escapeHtml, formatFeeRange } from './api.js';
import { initLayout } from './layout.js';

initLayout('predictor');

const pScore = document.getElementById('pScore');
const pCourse = document.getElementById('pCourse');
const pState = document.getElementById('pState');
const pCategory = document.getElementById('pCategory');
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
  if (qs.get('course')) pCourse.value = qs.get('course');
  if (qs.get('state')) pState.value = qs.get('state');
  if (qs.get('category')) pCategory.value = qs.get('category');
  if (qs.get('max_fee')) pMaxFee.value = qs.get('max_fee');

  if (pScore.value.trim() !== '') {
    runPrediction();
  } else {
    resultsEl.innerHTML = `
      <div class="card cc-card p-4 text-center text-muted">
        Enter your CUET score above to see personalized Safer, Possible, and Higher Competition college recommendations.
      </div>`;
  }
}

function renderTierCard(item, tierClass, badgeClass) {
  const diffSign = item.score_difference > 0 ? `+${item.score_difference}` : String(item.score_difference);
  const trendHtml =
    item.historical_cutoffs && item.historical_cutoffs.length > 0
      ? item.historical_cutoffs
          .map((h) => `${escapeHtml(h.year)} (${escapeHtml(h.category)}): ${escapeHtml(h.cutoff_score)}`)
          .join(' | ')
      : 'Not Available';
  const expectedText = item.expected_cutoff
    ? `${item.expected_cutoff.value} (Estimated)`
    : 'Not Available';

  return `
    <div class="card cc-card ${tierClass} p-3 mb-3">
      <div class="row g-3 align-items-center">
        <div class="col-md-8">
          <div class="d-flex flex-wrap gap-2 mb-1">
            <span class="badge ${badgeClass}">${escapeHtml(item.recommendation_category)}</span>
            <span class="badge bg-light text-dark border">${escapeHtml(item.institution_type)}</span>
            ${dataStatusBadge(item.cutoff_data_status)}
          </div>
          <h5 class="fw-bold mb-1">
            <a href="/college.html?slug=${encodeURIComponent(item.slug)}" class="text-decoration-none">${escapeHtml(item.college_name)}</a>
          </h5>
          <p class="small text-muted mb-2">${escapeHtml(item.program_title)} • ${escapeHtml(item.city)}, ${escapeHtml(item.state)}</p>
          <div class="row g-2 small">
            <div class="col-sm-4"><strong>Previous-Year Cutoff:</strong> ${escapeHtml(item.previous_year_cutoff)} (${escapeHtml(item.cutoff_year)})</div>
            <div class="col-sm-4"><strong>Your Score:</strong> ${escapeHtml(item.student_score)}</div>
            <div class="col-sm-4"><strong>Score Difference:</strong> <span class="fw-bold">${escapeHtml(diffSign)}</span></div>
            <div class="col-sm-6"><strong>Historical Trend:</strong> ${trendHtml}</div>
            <div class="col-sm-6"><strong>Expected Cutoff:</strong> ${escapeHtml(expectedText)}</div>
            <div class="col-sm-6"><strong>Annual Fees:</strong> ${escapeHtml(formatFeeRange(item.annual_fee_min, item.annual_fee_max))}</div>
            <div class="col-sm-6"><strong>Verified:</strong> ${escapeHtml(item.last_verified_at)}</div>
          </div>
          ${item.category_fallback_used ? `<div class="small text-muted mt-1">Note: Category-specific cutoff unavailable; compared against ${escapeHtml(item.cutoff_category_used)} reference cutoff.</div>` : ''}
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

  resultsEl.innerHTML = '<div class="text-center py-4"><div class="spinner-border text-primary"></div><p class="small text-muted mt-2">Analyzing cutoffs and generating recommendations...</p></div>';

  const params = new URLSearchParams();
  params.set('score', scoreVal);
  if (pCourse.value) params.set('course', pCourse.value);
  if (pState.value) params.set('state', pState.value);
  if (pCategory.value) params.set('category', pCategory.value);
  if (pMaxFee.value.trim()) params.set('max_fee', pMaxFee.value.trim());

  window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);

  try {
    const data = await apiFetch(`/api/recommend?${params.toString()}`);
    const c = data.categories;

    if (data.counts.total === 0) {
      resultsEl.innerHTML = `
        <div class="card cc-card p-4 text-center">
          <h5 class="fw-bold mb-2">No Matching Programs Found</h5>
          <p class="text-muted small mb-3">Try broadening your state or fee filter to view participating institutions across India.</p>
          <div><a href="/colleges.html" class="btn btn-primary btn-sm">Explore All Colleges</a></div>
        </div>`;
      return;
    }

    const unlistedHtml =
      c.without_cutoff.length === 0
        ? ''
        : `
        <div class="mb-4">
          <h4 class="fw-bold mb-2">Matching Colleges (Official Cutoff Not Available) <span class="badge bg-secondary">${c.without_cutoff.length}</span></h4>
          <p class="small text-muted">These institutions offer your selected course/location, but centralized numeric cutoffs are Not Available. Check their official admission portals for current-year round eligibility.</p>
          <div class="row g-3">
            ${c.without_cutoff
              .map(
                (u) => `
              <div class="col-md-6">
                <div class="card cc-card p-3 h-100">
                  <div class="d-flex justify-content-between align-items-start mb-1">
                    <span class="badge bg-primary-subtle text-primary">${escapeHtml(u.institution_type)}</span>
                    <span class="badge badge-unavailable">Cutoff: Not Available</span>
                  </div>
                  <h6 class="fw-bold mb-1"><a href="/college.html?slug=${encodeURIComponent(u.slug)}" class="text-decoration-none">${escapeHtml(u.college_name)}</a></h6>
                  <div class="small text-muted mb-2">${escapeHtml(u.program_title)} • ${escapeHtml(u.city)}, ${escapeHtml(u.state)}</div>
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
        <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value text-success">${data.counts.safer}</div><div class="small text-muted">Safer Options</div></div></div>
        <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value text-primary">${data.counts.possible}</div><div class="small text-muted">Possible Options</div></div></div>
        <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value text-warning">${data.counts.higher_competition}</div><div class="small text-muted">Higher Competition</div></div></div>
        <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value text-secondary">${data.counts.without_cutoff}</div><div class="small text-muted">Cutoff Not Available</div></div></div>
      </div>

      ${renderTierSection('Safer Options', c.safer, 'tier-safer', 'bg-success', 'No colleges with verified/reference cutoffs fell 25+ marks below your score for these filters.')}
      ${renderTierSection('Possible Options', c.possible, 'tier-possible', 'bg-primary', 'No colleges fell within -20 to +24 marks of your score for these filters.')}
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
