import { apiFetch, bindCompareButtons, escapeHtml, renderCollegeCard } from './api.js';
import { initLayout } from './layout.js';

initLayout('home');

const courseSelect = document.getElementById('homeCourse');
const stateSelect = document.getElementById('homeState');
const scoreInput = document.getElementById('homeScore');
const categorySelect = document.getElementById('homeCategory');
const form = document.getElementById('homeSearchForm');
const errBox = document.getElementById('homeValidationError');
const resultsSection = document.getElementById('homeResultsSection');
const resultsGrid = document.getElementById('homeResultsGrid');
const resultsTitle = document.getElementById('homeResultsTitle');
const resultsSubtitle = document.getElementById('homeResultsSubtitle');
const predictorBtn = document.getElementById('openFullPredictorBtn');

async function loadInitialData() {
  try {
    const [meta, featured] = await Promise.all([
      apiFetch('/api/meta'),
      apiFetch('/api/colleges?limit=6&sort=name_asc')
    ]);

    meta.courses.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.code;
      opt.textContent = `${c.short_name} — ${c.name}`;
      courseSelect.appendChild(opt);
    });

    meta.states.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.name;
      opt.textContent = `${s.name} (${s.type === 'Union Territory' ? 'UT' : 'State'})`;
      stateSelect.appendChild(opt);
    });

    document.getElementById('statColleges').textContent = String(meta.stats.total_colleges);
    document.getElementById('statStates').textContent = `${meta.stats.covered_states}/${meta.stats.total_states_uts}`;
    document.getElementById('statCourses').textContent = String(meta.stats.total_courses);
    document.getElementById('statSources').textContent = String(meta.stats.total_sources);

    const popularGrid = document.getElementById('popularCoursesGrid');
    popularGrid.innerHTML = meta.courses
      .slice(0, 6)
      .map(
        (c) => `
        <div class="col-md-4">
          <a href="/colleges.html?course=${encodeURIComponent(c.code)}" class="text-decoration-none text-dark">
            <div class="card cc-card cc-card-hover p-3 h-100">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <h5 class="fw-bold mb-0 text-primary">${escapeHtml(c.short_name)}</h5>
                <span class="badge bg-light text-dark border">${escapeHtml(c.duration_years)} Yrs</span>
              </div>
              <p class="small text-muted mb-0">${escapeHtml(c.stream)}</p>
            </div>
          </a>
        </div>`
      )
      .join('');

    const featuredGrid = document.getElementById('featuredCollegesGrid');
    featuredGrid.innerHTML = featured.items.map(renderCollegeCard).join('');
    bindCompareButtons(featuredGrid);
  } catch (err) {
    document.getElementById('featuredCollegesGrid').innerHTML = `
      <div class="col-12">
        <div class="alert alert-danger">Unable to load colleges right now: ${escapeHtml(err.message)}</div>
      </div>`;
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errBox.classList.add('d-none');

  const course = courseSelect.value;
  const state = stateSelect.value;
  const scoreRaw = scoreInput.value.trim();
  const category = categorySelect.value;

  if (scoreRaw !== '' && (!Number.isFinite(Number(scoreRaw)) || Number(scoreRaw) < 0 || Number(scoreRaw) > 1200)) {
    errBox.textContent = 'Please enter a valid CUET score between 0 and 1200.';
    errBox.classList.remove('d-none');
    return;
  }

  resultsSection.style.display = 'block';
  resultsGrid.innerHTML = '<div class="col-12 text-center py-4"><div class="spinner-border text-primary" role="status"></div><p class="text-muted small mt-2">Searching verified colleges...</p></div>';

  const params = new URLSearchParams();
  if (course) params.set('course', course);
  if (state) params.set('state', state);
  if (scoreRaw !== '') params.set('score', scoreRaw);
  if (category) params.set('category', category);
  params.set('limit', '12');

  const predictorParams = new URLSearchParams();
  if (course) predictorParams.set('course', course);
  if (state) predictorParams.set('state', state);
  if (scoreRaw !== '') predictorParams.set('score', scoreRaw);
  predictorParams.set('category', category);
  predictorBtn.href = `/predictor.html?${predictorParams.toString()}`;

  try {
    const res = await apiFetch(`/api/colleges?${params.toString()}`);
    const s = res.summary || {};
    resultsTitle.textContent = `Matching Colleges (${res.pagination.total})`;
    resultsSubtitle.textContent = [
      course ? `Course: ${course}` : 'All Courses',
      state ? `Location: ${state}` : 'All India',
      scoreRaw ? `Score Calibrated: ${scoreRaw} (${category})` : `Category: ${category}`,
      `Verified Cutoff: ${s.with_verified_cutoff ?? 0} | Estimated: ${s.with_estimated_suitability ?? 0} | Unavailable: ${s.without_cutoff_data ?? 0}`
    ].join(' • ');

    if (res.items.length === 0) {
      resultsGrid.innerHTML = `
        <div class="col-12">
          <div class="card cc-card p-4 text-center">
            <h5 class="fw-bold mb-2">No Matching Institutions Found</h5>
            <p class="text-muted small mb-3">
              No listed institutions offer that exact combination of course and state yet. Try broadening your location or viewing all courses.
            </p>
            <div class="d-flex justify-content-center gap-2">
              <a href="/predictor.html?${predictorParams.toString()}" class="btn btn-primary btn-sm">Open Score Predictor</a>
              <a href="/colleges.html?${params.toString()}" class="btn btn-outline-primary btn-sm">Explore All Filters</a>
            </div>
          </div>
        </div>`;
      return;
    }

    resultsGrid.innerHTML = res.items.map(renderCollegeCard).join('');
    bindCompareButtons(resultsGrid);
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    resultsGrid.innerHTML = `<div class="col-12"><div class="alert alert-danger">${escapeHtml(err.message)}</div></div>`;
  }
});

document.getElementById('clearHomeResultsBtn').addEventListener('click', () => {
  resultsSection.style.display = 'none';
  resultsGrid.innerHTML = '';
});

loadInitialData();
