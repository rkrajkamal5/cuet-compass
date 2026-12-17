import { apiFetch } from './api.js';
import { initLayout } from './layout.js';

initLayout('contact');

const form = document.getElementById('contactForm');
const feedback = document.getElementById('contactFeedback');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  feedback.className = 'alert d-none mt-3 mb-0';

  try {
    const res = await apiFetch('/api/corrections', {
      method: 'POST',
      body: JSON.stringify({
        submitter_name: document.getElementById('cName').value,
        submitter_email: document.getElementById('cEmail').value,
        submission_type: document.getElementById('cType').value,
        college_name: document.getElementById('cCollege').value,
        source_url: document.getElementById('cSource').value,
        message: document.getElementById('cMessage').value
      })
    });
    feedback.className = 'alert alert-success mt-3 mb-0';
    feedback.textContent = res.message;
    form.reset();
  } catch (err) {
    feedback.className = 'alert alert-danger mt-3 mb-0';
    feedback.textContent = err.message;
  }
});
