import {
  apiFetch,
  dataStatusBadge,
  escapeHtml,
  formatFeeRange,
  formatINR,
  getCompareList,
  saveCompareList
} from './api.js';
import { initLayout } from './layout.js';

initLayout('compare');

const selectEl = document.getElementById('addCompareSelect');
const scoreInput = document.getElementById('compareUserScore');
const chipsEl = document.getElementById('compareChips');
const tableContainer = document.getElementById('compareTableContainer');

let allCollegesDirectory = [];

function getCollegeFeeSummary(c) {
  const mins = c.courses.map((cc) => cc.annual_fee_min).filter((v) => v !== null && v !== undefined);
  const maxs = c.courses.map((cc) => cc.annual_fee_max).filter((v) => v !== null && v !== undefined);
  if (mins.length === 0 && maxs.length === 0) return { label: 'Not Available', minVal: null };
  const minVal = mins.length ? Math.min(...mins) : Math.min(...maxs);
  const maxVal = maxs.length ? Math.max(...maxs) : minVal;
  return { label: formatFeeRange(minVal, maxVal), minVal };
}

function getSemesterBreakdownSummary(c) {
  const lines = [];
  for (const cc of c.courses) {
    if (cc.fees && cc.fees.length > 0) {
      const f = cc.fees[0];
      if (f.sem_1 !== null && f.sem_1 !== undefined) {
        lines.push(`${cc.course_short_name}: Sem 1 ${formatINR(f.sem_1)}${f.sem_2 ? `, Sem 2 ${formatINR(f.sem_2)}` : ''}`);
      } else if (f.fee_summary_label) {
        lines.push(`${cc.course_short_name}: ${f.fee_summary_label}`);
      }
    }
  }
  return lines.length > 0 ? lines.join('<br>') : 'Semester-wise breakdown Not Available (see annual range)';
}

function getCutoffSummary(c) {
  const all = [];
  for (const cc of c.courses) {
    for (const ct of cc.cutoffs || []) {
      if (ct.cutoff_score !== null && ct.cutoff_score !== undefined) {
        all.push({ program: cc.course_short_name, ...ct });
      }
    }
  }
  if (all.length === 0) return { html: 'Not Available', bestVal: null };
  const scores = all.map((a) => Number(a.cutoff_score));
  return {
    html: all.map((a) => `${escapeHtml(a.program)} (${escapeHtml(a.year)} ${escapeHtml(a.category)}): <strong>${escapeHtml(a.cutoff_score)}</strong>`).join('<br>'),
    bestVal: Math.min(...scores)
  };
}

function getSuitability(cutoffSummary, userScore) {
  if (userScore === null || cutoffSummary.bestVal === null) {
    return userScore === null ? 'Enter CUET score above' : 'Cutoff Not Available';
  }
  const diff = userScore - cutoffSummary.bestVal;
  if (diff >= 25) return `<span class="badge bg-success">Safer (+${diff})</span>`;
  if (diff >= -20) return `<span class="badge bg-primary">Possible (${diff >= 0 ? '+' : ''}${diff})</span>`;
  return `<span class="badge bg-warning text-dark">Higher Competition (${diff})</span>`;
}

async function loadCompareView() {
  const list = getCompareList();
  chipsEl.innerHTML = list
    .map(
      (c) => `
      <span class="badge bg-primary-subtle text-primary border border-primary-subtle d-inline-flex align-items-center gap-2 px-3 py-2">
        <span>${escapeHtml(c.name)}</span>
        <button type="button" class="btn-close btn-close-sm" style="font-size:0.65rem;" data-remove-slug="${escapeHtml(c.slug || c.id)}" aria-label="Remove"></button>
      </span>`
    )
    .join('');

  chipsEl.querySelectorAll('button[data-remove-slug]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.removeSlug;
      saveCompareList(getCompareList().filter((item) => (item.slug || String(item.id)) !== target));
      loadCompareView();
    });
  });

  if (list.length === 0) {
    tableContainer.innerHTML = `
      <div class="card cc-card p-5 text-center">
        <h4 class="fw-bold mb-2">No Colleges Selected for Comparison</h4>
        <p class="text-muted mb-3">Select up to 4 colleges from the dropdown above or click "Compare" on any college card.</p>
        <div><a href="/colleges.html" class="btn btn-primary">Explore Colleges</a></div>
      </div>`;
    return;
  }

  tableContainer.innerHTML = '<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>';

  try {
    const ids = list.map((c) => c.slug || c.id).join(',');
    const res = await apiFetch(`/api/compare?ids=${encodeURIComponent(ids)}`);
    const colleges = res.items || [];

    if (colleges.length === 0) {
      tableContainer.innerHTML = '<div class="alert alert-warning">Unable to load selected colleges.</div>';
      return;
    }

    const userScoreRaw = scoreInput.value.trim();
    const userScore = userScoreRaw !== '' && Number.isFinite(Number(userScoreRaw)) ? Number(userScoreRaw) : null;

    const feeSummaries = colleges.map(getCollegeFeeSummary);
    const validFeeMins = feeSummaries.map((f) => f.minVal).filter((v) => v !== null);
    const lowestFee = validFeeMins.length > 1 ? Math.min(...validFeeMins) : null;

    const cutoffSummaries = colleges.map(getCutoffSummary);

    tableContainer.innerHTML = `
      <div class="card cc-card p-3">
        <div class="table-responsive">
          <table class="table table-bordered cc-compare-table mb-0 small">
            <thead>
              <tr>
                <th>Attribute</th>
                ${colleges
                  .map(
                    (c) => `
                  <th class="bg-white">
                    <div class="d-flex justify-content-between align-items-start gap-2">
                      <a href="/college.html?slug=${encodeURIComponent(c.slug)}" class="fw-bold text-decoration-none">${escapeHtml(c.name)}</a>
                    </div>
                  </th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>University Affiliation</th>
                ${colleges.map((c) => `<td>${escapeHtml(c.university_affiliation)}</td>`).join('')}
              </tr>
              <tr>
                <th>Location</th>
                ${colleges.map((c) => `<td>${escapeHtml(c.city)}, ${escapeHtml(c.state)}</td>`).join('')}
              </tr>
              <tr>
                <th>College Type &amp; Funding</th>
                ${colleges.map((c) => `<td>${escapeHtml(c.institution_type)} <br><span class="text-muted">${escapeHtml(c.governance)}</span></td>`).join('')}
              </tr>
              <tr>
                <th>Courses Available</th>
                ${colleges
                  .map(
                    (c) => `<td>${c.courses.map((cc) => `<span class="badge bg-light text-dark border me-1 mb-1">${escapeHtml(cc.course_short_name)}</span>`).join('') || 'Not Available'}</td>`
                  )
                  .join('')}
              </tr>
              <tr>
                <th>Historical Cutoff</th>
                ${cutoffSummaries.map((cs) => `<td>${cs.html}</td>`).join('')}
              </tr>
              <tr>
                <th>Estimated Suitability</th>
                ${cutoffSummaries.map((cs) => `<td>${getSuitability(cs, userScore)}</td>`).join('')}
              </tr>
              <tr>
                <th>Annual / Total Fee Range</th>
                ${feeSummaries
                  .map((fs) => {
                    const isBest = lowestFee !== null && fs.minVal === lowestFee;
                    return `<td class="${isBest ? 'cc-highlight-best fw-semibold' : ''}">${escapeHtml(fs.label)}${isBest ? ' <span class="badge bg-success ms-1">Lowest</span>' : ''}</td>`;
                  })
                  .join('')}
              </tr>
              <tr>
                <th>Semester-Wise Fee Details</th>
                ${colleges.map((c) => `<td>${getSemesterBreakdownSummary(c)}</td>`).join('')}
              </tr>
              <tr>
                <th>Facilities</th>
                ${colleges
                  .map((c) => {
                    const f = c.facilities || {};
                    return `<td>
                      <div><strong>Library:</strong> ${escapeHtml(f.library || 'Not Available')}</div>
                      <div><strong>Hostel:</strong> ${escapeHtml(f.hostel || 'Not Available')}</div>
                    </td>`;
                  })
                  .join('')}
              </tr>
              <tr>
                <th>Admission Information</th>
                ${colleges
                  .map(
                    (c) => `<td>
                      <div><strong>Mode:</strong> ${escapeHtml(c.admission_availability)}</div>
                      <div class="mt-1">${dataStatusBadge(c.data_status)}</div>
                      <div class="text-muted mt-1">Verified: ${escapeHtml(c.last_verified_at)}</div>
                    </td>`
                  )
                  .join('')}
              </tr>
              <tr>
                <th>Official Website</th>
                ${colleges
                  .map(
                    (c) => `<td>
                      <a href="${escapeHtml(c.official_website)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary mb-1">Official Site ↗</a>
                      <a href="/college.html?slug=${encodeURIComponent(c.slug)}" class="btn btn-sm btn-view-details mb-1">Full Profile</a>
                    </td>`
                  )
                  .join('')}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    tableContainer.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
  }
}

async function initDirectory() {
  const res = await apiFetch('/api/colleges?limit=100&sort=name_asc');
  allCollegesDirectory = res.items || [];
  allCollegesDirectory.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.slug;
    opt.textContent = `${c.name} (${c.state})`;
    selectEl.appendChild(opt);
  });
}

document.getElementById('addCompareBtn').addEventListener('click', () => {
  const slug = selectEl.value;
  if (!slug) return;
  const list = getCompareList();
  if (list.length >= 4) {
    alert('Maximum 4 colleges can be compared at once.');
    return;
  }
  if (list.some((c) => c.slug === slug)) return;
  const found = allCollegesDirectory.find((c) => c.slug === slug);
  if (found) {
    saveCompareList([...list, { id: found.id, slug: found.slug, name: found.name }]);
    loadCompareView();
  }
});

document.getElementById('clearCompareBtn').addEventListener('click', () => {
  saveCompareList([]);
  loadCompareView();
});

scoreInput.addEventListener('input', loadCompareView);

initDirectory().then(loadCompareView);
