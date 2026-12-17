import { apiFetch, escapeHtml } from './api.js';
import { initLayout } from './layout.js';

initLayout('courses');

const grid = document.getElementById('coursesGrid');

apiFetch('/api/courses')
  .then((res) => {
    grid.innerHTML = res.items
      .map(
        (c) => `
      <div class="col-md-6">
        <div class="card cc-card cc-card-hover p-4 h-100">
          <div class="d-flex justify-content-between align-items-start mb-2">
            <div>
              <span class="badge bg-primary-subtle text-primary mb-1">${escapeHtml(c.stream)}</span>
              <h4 class="fw-bold mb-0">${escapeHtml(c.short_name)} — ${escapeHtml(c.name)}</h4>
            </div>
            <span class="badge bg-light text-dark border">${escapeHtml(c.duration_years)} Yrs (${escapeHtml(c.typical_semesters)} Sems)</span>
          </div>
          <p class="small text-muted mb-3">${escapeHtml(c.description || 'Undergraduate program.')}</p>
          <div class="small mb-2"><strong>Typical CUET Subjects:</strong> ${escapeHtml(c.typical_cuet_subjects || 'Check university brochure')}</div>
          <div class="small mb-3"><strong>Career Pathways:</strong> ${escapeHtml(c.career_scope || 'Various sectors')}</div>
          <div class="mt-auto d-flex justify-content-between align-items-center pt-2 border-top">
            <span class="small fw-semibold text-primary">${escapeHtml(c.college_count)} institutions listed</span>
            <div class="d-flex gap-2">
              <a href="/colleges.html?course=${encodeURIComponent(c.code)}" class="btn btn-sm btn-primary">Find Colleges</a>
              <a href="/predictor.html?course=${encodeURIComponent(c.code)}" class="btn btn-sm btn-outline-primary">Predict Score</a>
            </div>
          </div>
        </div>
      </div>`
      )
      .join('');
  })
  .catch((err) => {
    grid.innerHTML = `<div class="col-12"><div class="alert alert-danger">${escapeHtml(err.message)}</div></div>`;
  });
