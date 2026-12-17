import {
  apiFetch,
  dataStatusBadge,
  escapeHtml,
  formatFeeRange,
  formatINR,
  isInCompare,
  toggleCompareCollege
} from './api.js';
import { initLayout } from './layout.js';

initLayout('colleges');

const container = document.getElementById('collegeProfileContainer');
const breadcrumbName = document.getElementById('breadcrumbName');

const qs = new URLSearchParams(window.location.search);
const slugOrId = qs.get('slug') || qs.get('id');

let activeCollege = null;

function valOrNA(v) {
  return v !== null && v !== undefined && String(v).trim() !== '' ? escapeHtml(v) : '<span class="text-muted">Not Available</span>';
}

function renderSemesterFeesTable(course) {
  if (!course.fees || course.fees.length === 0) {
    const fallbackRange = formatFeeRange(course.annual_fee_min, course.annual_fee_max);
    return `
      <div class="alert alert-light border small mb-0">
        <strong>Fee Summary (${escapeHtml(course.program_title)}):</strong>
        ${fallbackRange !== 'Not Available' ? escapeHtml(fallbackRange) : 'Not Available'}
        ${dataStatusBadge(course.fee_data_status)}
        ${course.fee_notes ? `<div class="mt-1 text-muted">${escapeHtml(course.fee_notes)}</div>` : ''}
      </div>
    `;
  }

  const maxSem = Math.min(10, Math.max(6, Number(course.total_semesters) || 6));
  const semHeaders = Array.from({ length: maxSem }, (_, idx) => `<th>Sem ${idx + 1}</th>`).join('');

  const rows = course.fees
    .map((f) => {
      const semCells = Array.from({ length: maxSem }, (_, idx) => {
        const v = f[`sem_${idx + 1}`];
        return `<td>${v !== null && v !== undefined ? formatINR(v) : '<span class="text-muted">N/A</span>'}</td>`;
      }).join('');

      return `
        <tr>
          <td class="fw-semibold">${escapeHtml(f.category)} ${dataStatusBadge(f.data_status)}</td>
          ${semCells}
          <td>${f.admission_fee !== null && f.admission_fee !== undefined ? formatINR(f.admission_fee) : 'N/A'}</td>
          <td>${f.tuition_fee_annual !== null && f.tuition_fee_annual !== undefined ? formatINR(f.tuition_fee_annual) : 'N/A'}</td>
          <td>${f.exam_fee_annual !== null && f.exam_fee_annual !== undefined ? formatINR(f.exam_fee_annual) : 'N/A'}</td>
          <td>${f.hostel_fee_annual !== null && f.hostel_fee_annual !== undefined ? formatINR(f.hostel_fee_annual) : 'N/A'}</td>
          <td class="fw-bold">${f.total_estimated_cost !== null && f.total_estimated_cost !== undefined ? formatINR(f.total_estimated_cost) : 'N/A'}</td>
        </tr>
        ${
          f.fee_summary_label
            ? `<tr class="table-light"><td colspan="${maxSem + 6}" class="small text-muted">Note: ${escapeHtml(f.fee_summary_label)}</td></tr>`
            : ''
        }
      `;
    })
    .join('');

  return `
    <div class="table-responsive">
      <table class="table table-bordered table-sm align-middle small mb-2">
        <thead class="table-light">
          <tr>
            <th>Category</th>
            ${semHeaders}
            <th>Admission Fee</th>
            <th>Annual Tuition</th>
            <th>Exam Fee / Yr</th>
            <th>Hostel / Yr</th>
            <th>Total Est. Cost</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${course.fee_notes ? `<p class="small text-muted mb-0">${escapeHtml(course.fee_notes)}</p>` : ''}
  `;
}

function renderCutoffsTable(course) {
  if (!course.cutoffs || course.cutoffs.length === 0) {
    return `<p class="small text-muted mb-0">Historical CUET cutoff data is currently unavailable for this college. Check the university admission portal for round-wise cutoff lists.</p>`;
  }

  const rows = course.cutoffs
    .map(
      (ct) => `
      <tr>
        <td>${escapeHtml(ct.academic_year || ct.year)}</td>
        <td>${escapeHtml(ct.round_name)}</td>
        <td><span class="badge bg-secondary-subtle text-dark">${escapeHtml(ct.category)}</span></td>
        <td class="fw-bold">${ct.cutoff_score !== null && ct.cutoff_score !== undefined ? escapeHtml(ct.cutoff_score) : 'Not Available'}${ct.cutoff_min && ct.cutoff_max && ct.cutoff_min !== ct.cutoff_max ? `<br><span class="text-muted fw-normal">Range: ${escapeHtml(ct.cutoff_min)}–${escapeHtml(ct.cutoff_max)}</span>` : ''}</td>
        <td>${ct.max_score ? escapeHtml(ct.max_score) : 'N/A'}<br><span class="text-muted">${escapeHtml(ct.scoring_methodology || '')}</span></td>
        <td>${escapeHtml(ct.subject_combination || course.required_cuet_subjects || 'Per University Bulletin')}</td>
        <td>${dataStatusBadge(ct.data_status)}</td>
        <td class="small">${ct.source_url ? `<a href="${escapeHtml(ct.source_url)}" target="_blank" rel="noopener">Source</a>` : 'N/A'}</td>
      </tr>
      ${ct.notes ? `<tr class="table-light"><td colspan="8" class="small text-muted">${escapeHtml(ct.notes)}</td></tr>` : ''}
    `
    )
    .join('');

  const expectedHtml = course.expected_cutoff
    ? `<div class="alert alert-warning py-2 small mt-2 mb-0">
         <strong>Estimated Expected Cutoff (${escapeHtml(course.expected_cutoff.value)}${course.expected_cutoff.max_score ? '/' + escapeHtml(course.expected_cutoff.max_score) : ''}):</strong>
         ${escapeHtml(course.expected_cutoff.methodology)}
       </div>`
    : `<div class="small text-muted mt-2">Expected Cutoff: <strong>Not Available</strong> (requires at least 2 verified compatible academic years).</div>`;

  return `
    <div class="table-responsive">
      <table class="table table-bordered table-sm align-middle small mb-0">
        <thead class="table-light">
          <tr>
            <th>Academic Year</th>
            <th>Round</th>
            <th>Category</th>
            <th>Cutoff Score</th>
            <th>Scale &amp; Method</th>
            <th>CUET Subjects</th>
            <th>Status</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${expectedHtml}
  `;
}

function renderCollege(c) {
  activeCollege = c;
  document.title = `${c.name} — CUET Compass`;
  breadcrumbName.textContent = c.name;

  const facilities = c.facilities || {};
  const adm = c.admission_process || {};
  const inCompare = isInCompare(c.slug || c.id);

  container.innerHTML = `
    <!-- Header Card -->
    <div class="card cc-card p-4 mb-4">
      <div class="row g-4 align-items-center">
        <div class="col-md-4">
          <div class="cc-college-img-wrap rounded border">
            <img src="${escapeHtml(c.image_url || '/images/colleges/default-campus.svg')}" alt="${escapeHtml(c.name)}" onerror="this.onerror=null;this.src='/images/colleges/default-campus.svg';">
          </div>
        </div>
        <div class="col-md-8">
          <div class="d-flex flex-wrap gap-2 mb-2">
            <span class="badge bg-primary">${escapeHtml(c.institution_type)}</span>
            <span class="badge bg-light text-dark border">${escapeHtml(c.governance)}</span>
            <span class="badge bg-info-subtle text-info-emphasis border">${escapeHtml(c.admission_availability)}</span>
            ${dataStatusBadge(c.data_status)}
          </div>
          <h1 class="h2 fw-bold mb-1">${escapeHtml(c.name)}</h1>
          <p class="text-muted mb-2">${escapeHtml(c.university_affiliation)} • ${escapeHtml(c.city)}, ${escapeHtml(c.state)}</p>
          <p class="mb-3">${escapeHtml(c.short_intro)}</p>

          <div class="row g-2 small mb-3">
            <div class="col-sm-4"><strong>Established:</strong> ${c.established_year ? escapeHtml(c.established_year) : 'Not Available'}</div>
            <div class="col-sm-4"><strong>Last Verified:</strong> ${escapeHtml(c.last_verified_at || 'Not Available')}</div>
            <div class="col-sm-4"><strong>Contact Email:</strong> ${valOrNA(c.contact_email)}</div>
          </div>

          <div class="d-flex flex-wrap gap-2">
            <a href="${escapeHtml(c.official_website)}" target="_blank" rel="noopener" class="btn btn-primary">Official Website ↗</a>
            ${c.admission_portal_url ? `<a href="${escapeHtml(c.admission_portal_url)}" target="_blank" rel="noopener" class="btn btn-view-details">Admission Portal ↗</a>` : ''}
            <button type="button" id="detailCompareBtn" class="btn ${inCompare ? 'btn-primary' : 'btn-outline-primary'}">${inCompare ? 'Added to Compare' : '+ Add to Compare'}</button>
            <button type="button" class="btn btn-outline-secondary" data-bs-toggle="modal" data-bs-target="#correctionModal">Report Correction</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Transparency Notice -->
    <div class="alert alert-info small mb-4">
      <strong>Source &amp; Verification Notice:</strong> Information on this page was last verified on
      <strong>${escapeHtml(c.last_verified_at)}</strong> from
      <a href="${escapeHtml(c.source_url)}" target="_blank" rel="noopener">${escapeHtml(c.source_url)}</a>.
      Fields labeled <em>Estimated / Reference</em> are indicative bands; fields without verified records are shown as <em>Not Available</em>.
    </div>

    <!-- Section Tabs -->
    <ul class="nav nav-pills mb-3 gap-2" role="tablist">
      <li class="nav-item"><button class="nav-link active" data-bs-toggle="pill" data-bs-target="#tabAbout" type="button">About &amp; Facilities</button></li>
      <li class="nav-item"><button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabCourses" type="button">Courses &amp; Eligibility (${c.courses.length})</button></li>
      <li class="nav-item"><button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabCutoffs" type="button">Cutoff History</button></li>
      <li class="nav-item"><button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabFees" type="button">Semester &amp; Course Fees</button></li>
      <li class="nav-item"><button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabAdmission" type="button">Admission Process</button></li>
    </ul>

    <div class="tab-content">
      <!-- About & Facilities -->
      <div class="tab-pane fade show active" id="tabAbout">
        <div class="card cc-card p-4">
          <h4 class="fw-bold mb-3">About the Institution</h4>
          <div class="row g-4">
            <div class="col-md-6">
              <h6 class="fw-bold">History</h6>
              <p class="small">${valOrNA(c.history)}</p>
              <h6 class="fw-bold">Major Achievements</h6>
              <p class="small">${valOrNA(c.achievements)}</p>
              <h6 class="fw-bold">Campus &amp; Address</h6>
              <p class="small mb-1">${valOrNA(c.campus_info)}</p>
              <p class="small text-muted mb-0"><strong>Address:</strong> ${valOrNA(c.address)}</p>
            </div>
            <div class="col-md-6">
              <h6 class="fw-bold mb-2">Campus Facilities</h6>
              <ul class="list-group list-group-flush small">
                <li class="list-group-item px-0"><strong>Library:</strong> ${valOrNA(facilities.library)}</li>
                <li class="list-group-item px-0"><strong>Laboratories:</strong> ${valOrNA(facilities.laboratories)}</li>
                <li class="list-group-item px-0"><strong>Hostel Facilities:</strong> ${valOrNA(facilities.hostel)}</li>
                <li class="list-group-item px-0"><strong>Sports Facilities:</strong> ${valOrNA(facilities.sports)}</li>
                <li class="list-group-item px-0"><strong>Contact Phone:</strong> ${valOrNA(c.contact_phone)}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <!-- Courses & Eligibility -->
      <div class="tab-pane fade" id="tabCourses">
        <div class="card cc-card p-4">
          <h4 class="fw-bold mb-3">Available Undergraduate Courses &amp; Eligibility</h4>
          ${
            c.courses.length === 0
              ? '<p class="text-muted">No courses recorded yet.</p>'
              : c.courses
                  .map(
                    (cc) => `
                  <div class="border rounded p-3 mb-3">
                    <div class="d-flex flex-wrap justify-content-between align-items-center mb-2">
                      <h5 class="fw-bold mb-0">${escapeHtml(cc.program_title)} <span class="badge bg-primary-subtle text-primary">${escapeHtml(cc.course_short_name)}</span></h5>
                      <span class="small text-muted">${escapeHtml(cc.duration_years)} Years (${escapeHtml(cc.total_semesters)} Semesters)</span>
                    </div>
                    <div class="row g-2 small">
                      <div class="col-md-6"><strong>Eligibility:</strong> ${valOrNA(cc.eligibility_criteria)}</div>
                      <div class="col-md-6"><strong>Required CUET Subjects:</strong> ${valOrNA(cc.required_cuet_subjects)}</div>
                      <div class="col-md-6"><strong>Admission Requirements:</strong> ${valOrNA(cc.admission_requirements)}</div>
                      <div class="col-md-6"><strong>Annual Fee Range:</strong> ${escapeHtml(formatFeeRange(cc.annual_fee_min, cc.annual_fee_max))}</div>
                    </div>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </div>

      <!-- Cutoffs -->
      <div class="tab-pane fade" id="tabCutoffs">
        <div class="card cc-card p-4">
          <h4 class="fw-bold mb-3">Previous-Year &amp; Historical Cutoff Information</h4>
          ${
            c.courses.length === 0
              ? '<p class="text-muted">Not Available</p>'
              : c.courses
                  .map(
                    (cc) => `
                  <div class="mb-4">
                    <h6 class="fw-bold mb-2">${escapeHtml(cc.program_title)}</h6>
                    ${renderCutoffsTable(cc)}
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </div>

      <!-- Fees -->
      <div class="tab-pane fade" id="tabFees">
        <div class="card cc-card p-4">
          <h4 class="fw-bold mb-1">Course-Wise &amp; Semester-Wise Fee Structure</h4>
          <p class="small text-muted mb-3">Where semester-by-semester official sheets are unavailable, annual or total fee bands are displayed and labeled transparently.</p>
          ${
            c.courses.length === 0
              ? '<p class="text-muted">Not Available</p>'
              : c.courses
                  .map(
                    (cc) => `
                  <div class="mb-4">
                    <h6 class="fw-bold mb-2">${escapeHtml(cc.program_title)}</h6>
                    ${renderSemesterFeesTable(cc)}
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </div>

      <!-- Admission Process -->
      <div class="tab-pane fade" id="tabAdmission">
        <div class="card cc-card p-4">
          <h4 class="fw-bold mb-3">Admission &amp; Counselling Procedure</h4>
          <p class="small">${valOrNA(adm.overview)}</p>
          ${
            Array.isArray(adm.registration_steps) && adm.registration_steps.length > 0
              ? `<h6 class="fw-bold mt-3">Step-by-Step Registration</h6>
                 <ol class="small">${adm.registration_steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
              : ''
          }
          <div class="row g-3 small mt-2">
            <div class="col-md-6"><strong>Counselling Procedure:</strong><br>${valOrNA(adm.counselling_procedure)}</div>
            <div class="col-md-6"><strong>Important Dates:</strong><br>${valOrNA(adm.important_dates_note)}</div>
            <div class="col-md-12"><strong>Required Documents:</strong><br>${valOrNA(adm.required_documents)}</div>
          </div>
          <div class="mt-3 d-flex gap-2">
            <a href="${escapeHtml(adm.official_portal || c.admission_portal_url || c.official_website)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Open Official Admission Portal ↗</a>
            <a href="${escapeHtml(c.official_website)}" target="_blank" rel="noopener" class="btn btn-outline-primary btn-sm">Main University Website ↗</a>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('detailCompareBtn').addEventListener('click', (e) => {
    const res = toggleCompareCollege({ id: c.id, slug: c.slug, name: c.name });
    if (res.error) {
      alert(res.error);
      return;
    }
    e.currentTarget.textContent = res.added ? 'Added to Compare' : '+ Add to Compare';
    e.currentTarget.className = res.added ? 'btn btn-primary' : 'btn btn-outline-primary';
  });
}

document.getElementById('correctionForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const statusBox = document.getElementById('corrStatusBox');
  statusBox.className = 'alert d-none mt-2 mb-0 py-2 small';

  try {
    const res = await apiFetch('/api/corrections', {
      method: 'POST',
      body: JSON.stringify({
        college_id: activeCollege?.id || null,
        college_name: activeCollege?.name || '',
        submitter_name: document.getElementById('corrName').value,
        submitter_email: document.getElementById('corrEmail').value,
        submission_type: 'correction',
        field_name: document.getElementById('corrField').value,
        suggested_value: document.getElementById('corrSuggested').value,
        source_url: document.getElementById('corrSource').value,
        message: document.getElementById('corrMessage').value
      })
    });
    statusBox.className = 'alert alert-success mt-2 mb-0 py-2 small';
    statusBox.textContent = res.message;
    e.target.reset();
  } catch (err) {
    statusBox.className = 'alert alert-danger mt-2 mb-0 py-2 small';
    statusBox.textContent = err.message;
  }
});

if (!slugOrId) {
  container.innerHTML = `<div class="alert alert-warning">No college selected. <a href="/colleges.html">Browse all colleges</a>.</div>`;
} else {
  apiFetch(`/api/colleges/${encodeURIComponent(slugOrId)}`)
    .then(renderCollege)
    .catch((err) => {
      container.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)} — <a href="/colleges.html">Back to Explore Colleges</a></div>`;
    });
}
