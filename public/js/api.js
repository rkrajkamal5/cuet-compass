const COMPARE_KEY = 'cuet_compass_compare_v1';

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatINR(amount) {
  if (amount === null || amount === undefined || amount === '') return 'Not Available';
  const num = Number(amount);
  if (!Number.isFinite(num)) return 'Not Available';
  return '₹' + num.toLocaleString('en-IN');
}

export function formatFeeRange(minFee, maxFee) {
  if ((minFee === null || minFee === undefined) && (maxFee === null || maxFee === undefined)) {
    return 'Not Available';
  }
  if (minFee !== null && maxFee !== null && Number(minFee) !== Number(maxFee)) {
    return `${formatINR(minFee)} – ${formatINR(maxFee)} / yr`;
  }
  return `${formatINR(minFee ?? maxFee)} / yr`;
}

export function dataStatusBadge(status) {
  const s = (status || '').toLowerCase();
  if (s === 'official') {
    return '<span class="badge badge-official rounded-pill px-2 py-1">Official Data</span>';
  }
  if (s === 'mixed') {
    return '<span class="badge badge-estimated rounded-pill px-2 py-1">Official + Reference</span>';
  }
  if (s === 'estimated') {
    return '<span class="badge badge-estimated rounded-pill px-2 py-1">Estimated / Reference</span>';
  }
  return '<span class="badge badge-unavailable rounded-pill px-2 py-1">Not Available</span>';
}

export async function apiFetch(url, options = {}) {
  const opts = {
    credentials: 'same-origin',
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    ...options
  };
  const response = await fetch(url, opts);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const msg = (data && data.error) || `Request failed with status ${response.status}`;
    const err = new Error(msg);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function getCompareList() {
  try {
    const raw = localStorage.getItem(COMPARE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function saveCompareList(list) {
  localStorage.setItem(COMPARE_KEY, JSON.stringify(list.slice(0, 4)));
  window.dispatchEvent(new CustomEvent('cuet-compare-updated', { detail: list.slice(0, 4) }));
}

export function toggleCompareCollege(college) {
  const list = getCompareList();
  const identifier = college.slug || String(college.id);
  const exists = list.some((c) => (c.slug || String(c.id)) === identifier);
  if (exists) {
    const updated = list.filter((c) => (c.slug || String(c.id)) !== identifier);
    saveCompareList(updated);
    return { added: false, list: updated };
  }
  if (list.length >= 4) {
    return { error: 'You can compare up to 4 colleges at a time. Remove one to add another.', list };
  }
  const updated = [
    ...list,
    {
      id: college.id,
      slug: college.slug,
      name: college.name
    }
  ];
  saveCompareList(updated);
  return { added: true, list: updated };
}

export function isInCompare(slugOrId) {
  const list = getCompareList();
  return list.some((c) => c.slug === slugOrId || String(c.id) === String(slugOrId));
}

export function cutoffGroupBadge(group) {
  if (group === 'historical_cutoff_available') {
    return '<span class="badge badge-official rounded-pill px-2 py-1">Historical Cutoff Available</span>';
  }
  if (group === 'estimated_suitability') {
    return '<span class="badge badge-estimated rounded-pill px-2 py-1">Estimated Suitability</span>';
  }
  return '<span class="badge badge-unavailable rounded-pill px-2 py-1">Cutoff Not Available</span>';
}

export function renderCollegeCard(college) {
  const img = college.image_url || '/images/colleges/default-campus.svg';
  const coursesText =
    college.courses && college.courses.length > 0
      ? college.courses.map((c) => c.short_name || c.course_code).filter((v, i, a) => a.indexOf(v) === i).join(', ')
      : 'Not Available';
  const cutoffText =
    college.min_cutoff !== null && college.min_cutoff !== undefined
      ? college.min_cutoff === college.max_cutoff
        ? `${college.min_cutoff}`
        : `${college.min_cutoff} – ${college.max_cutoff}`
      : 'Not Available';
  const feesText = formatFeeRange(college.min_annual_fee, college.max_annual_fee);
  const selected = isInCompare(college.slug || college.id);

  let scoreMatchBanner = '';
  if (college.score_match) {
    const m = college.score_match;
    const tierCls =
      m.tier === 'Safer Options'
        ? 'bg-success-subtle text-success-emphasis border-success-subtle'
        : m.tier === 'Possible Options'
          ? 'bg-primary-subtle text-primary-emphasis border-primary-subtle'
          : 'bg-warning-subtle text-warning-emphasis border-warning-subtle';
    scoreMatchBanner = `
      <div class="border rounded p-2 mb-2 small ${tierCls}">
        <div class="fw-bold">${escapeHtml(m.tier)} (${escapeHtml(m.category_used)}, ${escapeHtml(m.academic_year || m.year)})</div>
        <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(m.calibration_note)}</div>
      </div>`;
  } else if (college.cutoff_group === 'cutoff_unavailable') {
    scoreMatchBanner = `
      <div class="border rounded p-2 mb-2 small bg-light text-muted" style="font-size:0.78rem;">
        Historical CUET cutoff data is currently unavailable for this college.
      </div>`;
  }

  return `
    <div class="col-md-6 col-lg-4 mb-4">
      <div class="card cc-card cc-card-hover h-100">
        <div class="cc-college-img-wrap">
          <img src="${escapeHtml(img)}" alt="${escapeHtml(college.name)}" onerror="this.onerror=null;this.src='/images/colleges/default-campus.svg';">
        </div>
        <div class="card-body d-flex flex-column">
          <div class="d-flex justify-content-between align-items-start gap-2 mb-2 flex-wrap">
            <span class="badge bg-primary-subtle text-primary border border-primary-subtle">${escapeHtml(college.institution_type)}</span>
            ${college.cutoff_group ? cutoffGroupBadge(college.cutoff_group) : dataStatusBadge(college.data_status)}
          </div>
          <h5 class="card-title fw-bold mb-1">${escapeHtml(college.name)}</h5>
          <p class="text-muted small mb-2">${escapeHtml(college.city)}, ${escapeHtml(college.state)}</p>
          ${scoreMatchBanner}
          <div class="small mb-3">
            <div class="mb-1"><strong>Courses:</strong> ${escapeHtml(coursesText)}</div>
            <div class="mb-1"><strong>Cutoff:</strong> ${escapeHtml(cutoffText)}</div>
            <div class="mb-1"><strong>Fees:</strong> ${escapeHtml(feesText)}</div>
            <div class="text-muted"><strong>Verified:</strong> ${escapeHtml(college.last_verified_at || 'Not Available')}</div>
          </div>
          <div class="mt-auto d-flex gap-2">
            <a href="/college.html?slug=${encodeURIComponent(college.slug)}" class="btn btn-view-details flex-grow-1">View Details</a>
            <button type="button"
                    class="btn ${selected ? 'btn-primary' : 'btn-outline-primary'} cc-compare-btn"
                    data-id="${college.id}"
                    data-slug="${escapeHtml(college.slug)}"
                    data-name="${escapeHtml(college.name)}">
              ${selected ? 'Added' : 'Compare'}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindCompareButtons(container = document) {
  container.querySelectorAll('.cc-compare-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = toggleCompareCollege({
        id: Number(btn.dataset.id),
        slug: btn.dataset.slug,
        name: btn.dataset.name
      });
      if (res.error) {
        alert(res.error);
        return;
      }
      if (res.added) {
        btn.classList.remove('btn-outline-primary');
        btn.classList.add('btn-primary');
        btn.textContent = 'Added';
      } else {
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-outline-primary');
        btn.textContent = 'Compare';
      }
    });
  });
}
