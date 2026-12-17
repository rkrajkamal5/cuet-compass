import { apiFetch, escapeHtml } from './api.js';
import { initLayout } from './layout.js';

initLayout('admin');

const loginSection = document.getElementById('adminLoginSection');
const dashSection = document.getElementById('adminDashboardSection');
const loginForm = document.getElementById('adminLoginForm');
const loginErr = document.getElementById('adminLoginError');

let metaCache = null;
let collegesCache = [];

function showFeedback(elId, msg, ok = true) {
  const box = document.getElementById(elId);
  box.className = `alert ${ok ? 'alert-success' : 'alert-danger'} mt-2 mb-0 py-2 small`;
  box.textContent = msg;
}

async function checkSession() {
  try {
    const res = await apiFetch('/api/admin/session');
    if (res.authenticated) {
      loginSection.style.display = 'none';
      dashSection.style.display = 'block';
      document.getElementById('adminWelcomeLabel').textContent = `Signed in as ${res.admin.email} (${res.admin.role})`;
      await loadDashboardData();
      return;
    }
  } catch {
    // Not authenticated
  }
  loginSection.style.display = 'flex';
  dashSection.style.display = 'none';
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginErr.classList.add('d-none');
  try {
    await apiFetch('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('adminEmail').value,
        password: document.getElementById('adminPassword').value
      })
    });
    document.getElementById('adminPassword').value = '';
    await checkSession();
  } catch (err) {
    loginErr.textContent = err.message;
    loginErr.classList.remove('d-none');
  }
});

document.getElementById('adminLogoutBtn').addEventListener('click', async () => {
  await apiFetch('/api/admin/logout', { method: 'POST' });
  await checkSession();
});

async function loadDashboardData() {
  const [statsRes, meta, colRes, srcRes, corrRes] = await Promise.all([
    apiFetch('/api/admin/stats'),
    apiFetch('/api/meta'),
    apiFetch('/api/colleges?limit=100&sort=name_asc'),
    apiFetch('/api/sources'),
    apiFetch('/api/admin/corrections')
  ]);

  metaCache = meta;
  collegesCache = colRes.items || [];

  const s = statsRes.stats;
  document.getElementById('adminKpiRow').innerHTML = `
    <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value">${s.total_colleges}</div><div class="small text-muted">Colleges</div></div></div>
    <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value">${s.total_offerings}</div><div class="small text-muted">Program Offerings</div></div></div>
    <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value">${s.total_cutoffs}</div><div class="small text-muted">Cutoff Records</div></div></div>
    <div class="col-6 col-md-3"><div class="cc-stat-tile"><div class="cc-stat-value text-warning">${s.pending_corrections}</div><div class="small text-muted">Pending Corrections</div></div></div>
  `;

  populateSelects();
  renderCollegesTable();
  renderSourcesAndAudit(srcRes.items || [], statsRes.verification_audit || []);
  renderCorrections(corrRes.items || []);
}

function populateSelects() {
  const stateSelect = document.getElementById('colStateId');
  stateSelect.innerHTML = metaCache.states.map((st) => `<option value="${st.id}">${escapeHtml(st.name)}</option>`).join('');

  const offCollege = document.getElementById('offCollegeId');
  const targetCol = document.getElementById('targetCollegeSelect');
  const colOpts = collegesCache.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  offCollege.innerHTML = colOpts;
  targetCol.innerHTML = `<option value="">Select college...</option>${colOpts}`;

  const offCourse = document.getElementById('offCourseId');
  offCourse.innerHTML = metaCache.courses.map((cr) => `<option value="${cr.id}">${escapeHtml(cr.short_name)} — ${escapeHtml(cr.name)}</option>`).join('');
}

function renderCollegesTable() {
  const query = document.getElementById('adminCollegeSearch').value.trim().toLowerCase();
  const filtered = collegesCache.filter(
    (c) => !query || c.name.toLowerCase().includes(query) || c.state.toLowerCase().includes(query) || c.city.toLowerCase().includes(query)
  );
  const tbody = document.getElementById('adminCollegesTable');
  tbody.innerHTML = filtered
    .map(
      (c) => `
    <tr>
      <td><a href="/college.html?slug=${encodeURIComponent(c.slug)}" target="_blank">${escapeHtml(c.name)}</a></td>
      <td>${escapeHtml(c.city)}, ${escapeHtml(c.state)}</td>
      <td>${escapeHtml(c.institution_type)}</td>
      <td>${escapeHtml(c.last_verified_at)}</td>
      <td class="text-nowrap">
        <button type="button" class="btn btn-outline-primary btn-sm py-0 px-2 me-1" data-edit-id="${c.id}">Edit</button>
        <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" data-del-id="${c.id}">Delete</button>
      </td>
    </tr>`
    )
    .join('');

  tbody.querySelectorAll('button[data-edit-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const detail = await apiFetch(`/api/colleges/${btn.dataset.editId}`);
      document.getElementById('collegeFormTitle').textContent = `Edit: ${detail.name}`;
      document.getElementById('editCollegeId').value = detail.id;
      document.getElementById('colName').value = detail.name || '';
      document.getElementById('colAffil').value = detail.university_affiliation || '';
      document.getElementById('colType').value = detail.institution_type || 'Affiliated College';
      document.getElementById('colGov').value = detail.governance || 'Government';
      document.getElementById('colStateId').value = detail.state_id;
      document.getElementById('colCity').value = detail.city || '';
      document.getElementById('colWebsite').value = detail.official_website || '';
      document.getElementById('colPortal').value = detail.admission_portal_url || '';
      document.getElementById('colEst').value = detail.established_year || '';
      document.getElementById('colStatus').value = detail.data_status || 'official';
      document.getElementById('colVerifiedAt').value = detail.last_verified_at || '';
      document.getElementById('colSourceUrl').value = detail.source_url || '';
      document.getElementById('colImageUrl').value = detail.image_url || '';
      document.getElementById('colIntro').value = detail.short_intro || '';
    });
  });

  tbody.querySelectorAll('button[data-del-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this college and its associated program records?')) return;
      await apiFetch(`/api/admin/colleges/${btn.dataset.delId}`, { method: 'DELETE' });
      await loadDashboardData();
    });
  });
}

document.getElementById('adminCollegeSearch').addEventListener('input', renderCollegesTable);

document.getElementById('colImageFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('image', file);
  try {
    const res = await apiFetch('/api/admin/upload', { method: 'POST', body: fd });
    document.getElementById('colImageUrl').value = res.image_url;
    showFeedback('collegeFormMsg', `Image uploaded: ${res.image_url}`, true);
  } catch (err) {
    showFeedback('collegeFormMsg', err.message, false);
  }
});

document.getElementById('collegeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const editId = document.getElementById('editCollegeId').value;
  const payload = {
    name: document.getElementById('colName').value,
    university_affiliation: document.getElementById('colAffil').value,
    institution_type: document.getElementById('colType').value,
    governance: document.getElementById('colGov').value,
    state_id: Number(document.getElementById('colStateId').value),
    city: document.getElementById('colCity').value,
    official_website: document.getElementById('colWebsite').value,
    admission_portal_url: document.getElementById('colPortal').value,
    established_year: document.getElementById('colEst').value || null,
    data_status: document.getElementById('colStatus').value,
    last_verified_at: document.getElementById('colVerifiedAt').value || new Date().toISOString().slice(0, 10),
    source_url: document.getElementById('colSourceUrl').value,
    image_url: document.getElementById('colImageUrl').value || '/images/colleges/default-campus.svg',
    short_intro: document.getElementById('colIntro').value
  };
  try {
    if (editId) {
      await apiFetch(`/api/admin/colleges/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
      showFeedback('collegeFormMsg', 'College updated successfully.');
    } else {
      await apiFetch('/api/admin/colleges', { method: 'POST', body: JSON.stringify(payload) });
      showFeedback('collegeFormMsg', 'College created successfully.');
      e.target.reset();
    }
    await loadDashboardData();
  } catch (err) {
    showFeedback('collegeFormMsg', err.message, false);
  }
});

document.getElementById('resetCollegeFormBtn').addEventListener('click', () => {
  document.getElementById('collegeFormTitle').textContent = 'Add New College';
  document.getElementById('editCollegeId').value = '';
  document.getElementById('collegeForm').reset();
});

document.getElementById('addCourseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('/api/admin/courses', {
      method: 'POST',
      body: JSON.stringify({
        code: document.getElementById('ncCode').value,
        short_name: document.getElementById('ncShort').value,
        name: document.getElementById('ncName').value,
        stream: document.getElementById('ncStream').value,
        duration_years: document.getElementById('ncYears').value,
        typical_semesters: document.getElementById('ncSems').value
      })
    });
    showFeedback('ncMsg', 'Course stream added.');
    e.target.reset();
    await loadDashboardData();
  } catch (err) {
    showFeedback('ncMsg', err.message, false);
  }
});

document.getElementById('attachOfferingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('/api/admin/college-courses', {
      method: 'POST',
      body: JSON.stringify({
        college_id: document.getElementById('offCollegeId').value,
        course_id: document.getElementById('offCourseId').value,
        program_title: document.getElementById('offTitle').value,
        annual_fee_min: document.getElementById('offFeeMin').value,
        annual_fee_max: document.getElementById('offFeeMax').value,
        required_cuet_subjects: document.getElementById('offSubjects').value,
        source_url: document.getElementById('offSource').value
      })
    });
    showFeedback('offMsg', 'Program attached to college.');
    e.target.reset();
  } catch (err) {
    showFeedback('offMsg', err.message, false);
  }
});

document.getElementById('targetCollegeSelect').addEventListener('change', async (e) => {
  const id = e.target.value;
  const offSelect = document.getElementById('targetOfferingSelect');
  if (!id) {
    offSelect.innerHTML = '<option value="">Select a college first...</option>';
    return;
  }
  const detail = await apiFetch(`/api/colleges/${id}`);
  offSelect.innerHTML =
    detail.courses.map((cc) => `<option value="${cc.id}">${escapeHtml(cc.program_title)}</option>`).join('') ||
    '<option value="">No programs attached yet</option>';
});

document.getElementById('addCutoffForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ccId = document.getElementById('targetOfferingSelect').value;
  if (!ccId) return showFeedback('ctMsg', 'Select a college program first.', false);
  try {
    await apiFetch('/api/admin/cutoffs', {
      method: 'POST',
      body: JSON.stringify({
        college_course_id: ccId,
        year: document.getElementById('ctYear').value,
        category: document.getElementById('ctCategory').value,
        cutoff_score: document.getElementById('ctScore').value,
        round_name: document.getElementById('ctRound').value,
        data_status: document.getElementById('ctStatus').value,
        source_url: document.getElementById('ctSource').value
      })
    });
    showFeedback('ctMsg', 'Cutoff saved.');
    await loadDashboardData();
  } catch (err) {
    showFeedback('ctMsg', err.message, false);
  }
});

document.getElementById('addFeeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ccId = document.getElementById('targetOfferingSelect').value;
  if (!ccId) return showFeedback('feeMsg', 'Select a college program first.', false);
  try {
    await apiFetch('/api/admin/fees', {
      method: 'POST',
      body: JSON.stringify({
        college_course_id: ccId,
        category: document.getElementById('feeCat').value,
        sem_1: document.getElementById('feeS1').value,
        sem_2: document.getElementById('feeS2').value,
        sem_3: document.getElementById('feeS3').value,
        sem_4: document.getElementById('feeS4').value,
        sem_5: document.getElementById('feeS5').value,
        sem_6: document.getElementById('feeS6').value,
        admission_fee: document.getElementById('feeAdm').value,
        hostel_fee_annual: document.getElementById('feeHostel').value,
        source_url: document.getElementById('feeSource').value
      })
    });
    showFeedback('feeMsg', 'Fee structure saved.');
    await loadDashboardData();
  } catch (err) {
    showFeedback('feeMsg', err.message, false);
  }
});

document.getElementById('importForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch('/api/admin/import', {
      method: 'POST',
      body: JSON.stringify({
        format: document.getElementById('impFormat').value,
        mode: document.getElementById('impMode').value,
        data: document.getElementById('impData').value
      })
    });
    showFeedback(
      'impResult',
      `Import complete: ${res.inserted} inserted, ${res.updated} updated, ${res.skipped} skipped.${res.errors.length ? ' Errors: ' + res.errors.join('; ') : ''}`,
      res.errors.length === 0
    );
    await loadDashboardData();
  } catch (err) {
    showFeedback('impResult', err.message, false);
  }
});

document.getElementById('addSourceForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiFetch('/api/admin/sources', {
    method: 'POST',
    body: JSON.stringify({
      name: document.getElementById('srcName').value,
      category: document.getElementById('srcCat').value,
      url: document.getElementById('srcUrl').value,
      description: document.getElementById('srcDesc').value
    })
  });
  e.target.reset();
  await loadDashboardData();
});

function renderSourcesAndAudit(sources, audit) {
  document.getElementById('adminSourcesList').innerHTML = sources
    .map(
      (s) => `
    <div class="d-flex justify-content-between align-items-center border-bottom py-2">
      <div>
        <strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.category)})<br>
        <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.url)}</a>
      </div>
      <button type="button" class="btn btn-outline-danger btn-sm" data-del-src="${s.id}">Remove</button>
    </div>`
    )
    .join('');

  document.querySelectorAll('button[data-del-src]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/admin/sources/${btn.dataset.delSrc}`, { method: 'DELETE' });
      await loadDashboardData();
    });
  });

  document.getElementById('adminVerificationList').innerHTML = audit
    .map(
      (a) => `
    <div class="d-flex justify-content-between border-bottom py-1">
      <span>${escapeHtml(a.name)} (${escapeHtml(a.city)})</span>
      <span class="text-muted">${escapeHtml(a.last_verified_at)} • ${escapeHtml(a.data_status)}</span>
    </div>`
    )
    .join('');
}

function renderCorrections(items) {
  const host = document.getElementById('adminCorrectionsList');
  if (items.length === 0) {
    host.innerHTML = '<p class="small text-muted mb-0">No user-submitted corrections yet.</p>';
    return;
  }
  host.innerHTML = items
    .map(
      (c) => `
    <div class="border rounded p-3 mb-2 small">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <strong>${escapeHtml(c.submitter_name)} (${escapeHtml(c.submitter_email)}) — ${escapeHtml(c.submission_type)}</strong>
        <span class="badge bg-secondary">${escapeHtml(c.status)}</span>
      </div>
      ${c.college_name ? `<div><strong>College:</strong> ${escapeHtml(c.college_name)}</div>` : ''}
      ${c.suggested_value ? `<div><strong>Suggested:</strong> ${escapeHtml(c.suggested_value)}</div>` : ''}
      ${c.source_url ? `<div><strong>Source:</strong> <a href="${escapeHtml(c.source_url)}" target="_blank" rel="noopener">${escapeHtml(c.source_url)}</a></div>` : ''}
      <p class="mb-2 mt-1">${escapeHtml(c.message)}</p>
      <div class="d-flex gap-2">
        <button type="button" class="btn btn-success btn-sm py-0" data-corr-id="${c.id}" data-status="approved">Approve</button>
        <button type="button" class="btn btn-primary btn-sm py-0" data-corr-id="${c.id}" data-status="resolved">Mark Resolved</button>
        <button type="button" class="btn btn-outline-danger btn-sm py-0" data-corr-id="${c.id}" data-status="rejected">Reject</button>
      </div>
    </div>`
    )
    .join('');

  host.querySelectorAll('button[data-corr-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch(`/api/admin/corrections/${btn.dataset.corrId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: btn.dataset.status })
      });
      await loadDashboardData();
    });
  });
}

checkSession();
