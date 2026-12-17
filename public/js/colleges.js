import { apiFetch, bindCompareButtons, escapeHtml, renderCollegeCard } from './api.js';
import { initLayout } from './layout.js';

initLayout('colleges');

const form = document.getElementById('exploreFilterForm');
const grid = document.getElementById('exploreGrid');
const countLabel = document.getElementById('exploreCountLabel');
const paginationEl = document.getElementById('explorePagination');

const fields = {
  q: document.getElementById('fQuery'),
  course: document.getElementById('fCourse'),
  state: document.getElementById('fState'),
  city: document.getElementById('fCity'),
  institution_type: document.getElementById('fType'),
  governance: document.getElementById('fGov'),
  max_fee: document.getElementById('fMaxFee'),
  score: document.getElementById('fScore'),
  score_scale: document.getElementById('fScoreScale'),
  category: document.getElementById('fCategory'),
  cutoff_available: document.getElementById('fCutoffAvail'),
  min_cutoff: document.getElementById('fMinCutoff'),
  max_cutoff: document.getElementById('fMaxCutoff'),
  admission_availability: document.getElementById('fAvail'),
  sort: document.getElementById('fSort')
};

let currentPage = 1;

async function initFiltersFromMeta() {
  const meta = await apiFetch('/api/meta');
  meta.courses.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.code;
    opt.textContent = `${c.short_name} — ${c.name}`;
    fields.course.appendChild(opt);
  });
  meta.states.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.name;
    opt.textContent = `${s.name} (${s.type === 'Union Territory' ? 'UT' : 'State'})`;
    fields.state.appendChild(opt);
  });

  // Hydrate from URL query params
  const qs = new URLSearchParams(window.location.search);
  for (const [k, el] of Object.entries(fields)) {
    if (qs.has(k)) el.value = qs.get(k);
  }
  if (qs.has('page')) currentPage = Math.max(1, Number(qs.get('page')) || 1);
}

async function fetchAndRender(page = 1) {
  currentPage = page;
  grid.innerHTML = `
    <div class="col-md-4 mb-4"><div class="cc-skeleton" style="height:340px;"></div></div>
    <div class="col-md-4 mb-4"><div class="cc-skeleton" style="height:340px;"></div></div>
    <div class="col-md-4 mb-4"><div class="cc-skeleton" style="height:340px;"></div></div>
  `;

  const params = new URLSearchParams();
  for (const [k, el] of Object.entries(fields)) {
    if (el.value.trim()) params.set(k, el.value.trim());
  }
  params.set('page', String(page));
  params.set('limit', '12');

  window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);

  try {
    const data = await apiFetch(`/api/colleges?${params.toString()}`);
    const s = data.summary || {};
    document.getElementById('sumTotal').textContent = String(s.total_matching ?? data.pagination.total);
    document.getElementById('sumVerified').textContent = String(s.with_verified_cutoff ?? 0);
    document.getElementById('sumEstimated').textContent = String(s.with_estimated_suitability ?? 0);
    document.getElementById('sumUnavailable').textContent = String(s.without_cutoff_data ?? 0);
    countLabel.textContent = `Showing ${data.items.length} of ${data.pagination.total} matching institutions`;

    if (data.items.length === 0) {
      grid.innerHTML = `
        <div class="col-12">
          <div class="card cc-card p-5 text-center">
            <h4 class="fw-bold mb-2">No Matching Colleges Found</h4>
            <p class="text-muted mb-3">
              No institutions matched your combined filter criteria. Try changing Cutoff Data Filter to "All Colleges (Include Unavailable)" or resetting filters.
            </p>
            <div>
              <button type="button" id="emptyResetBtn" class="btn btn-primary">Reset All Filters</button>
            </div>
          </div>
        </div>`;
      document.getElementById('emptyResetBtn').addEventListener('click', resetAll);
      paginationEl.innerHTML = '';
      return;
    }

    grid.innerHTML = data.items.map(renderCollegeCard).join('');
    bindCompareButtons(grid);
    renderPagination(data.pagination);
  } catch (err) {
    grid.innerHTML = `<div class="col-12"><div class="alert alert-danger">${escapeHtml(err.message)}</div></div>`;
  }
}

function renderPagination(p) {
  if (p.total_pages <= 1) {
    paginationEl.innerHTML = '';
    return;
  }
  let html = '<ul class="pagination">';
  for (let i = 1; i <= p.total_pages; i++) {
    html += `<li class="page-item ${i === p.page ? 'active' : ''}">
      <button class="page-link" type="button" data-page="${i}">${i}</button>
    </li>`;
  }
  html += '</ul>';
  paginationEl.innerHTML = html;
  paginationEl.querySelectorAll('button[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      fetchAndRender(Number(btn.dataset.page));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function resetAll() {
  Object.values(fields).forEach((el) => {
    if (el.id === 'fSort') el.value = 'name_asc';
    else if (el.id === 'fScoreScale') el.value = '800';
    else if (el.id === 'fCategory') el.value = 'UR';
    else if (el.id === 'fCutoffAvail') el.value = 'all';
    else el.value = '';
  });
  fetchAndRender(1);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  fetchAndRender(1);
});

document.getElementById('resetFiltersBtn').addEventListener('click', resetAll);

initFiltersFromMeta()
  .then(() => fetchAndRender(currentPage))
  .catch((err) => {
    grid.innerHTML = `<div class="col-12"><div class="alert alert-danger">${escapeHtml(err.message)}</div></div>`;
  });
