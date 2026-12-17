import { getCompareList } from './api.js';

const NAV_LINKS = [
  { href: '/index.html', label: 'Home', key: 'home' },
  { href: '/colleges.html', label: 'Colleges', key: 'colleges' },
  { href: '/predictor.html', label: 'Score Predictor', key: 'predictor' },
  { href: '/courses.html', label: 'Courses', key: 'courses' },
  { href: '/compare.html', label: 'Compare', key: 'compare' },
  { href: '/guide.html', label: 'Admission Guide', key: 'guide' },
  { href: '/about.html', label: 'About', key: 'about' },
  { href: '/contact.html', label: 'Contact', key: 'contact' },
  { href: '/admin.html', label: 'Admin', key: 'admin' }
];

export function initLayout(activeKey = 'home') {
  const navHost = document.getElementById('app-navbar');
  const footerHost = document.getElementById('app-footer');

  if (navHost) {
    const compareCount = getCompareList().length;
    navHost.innerHTML = `
      <nav class="navbar navbar-expand-lg navbar-dark cc-navbar sticky-top">
        <div class="container">
          <a class="navbar-brand d-flex align-items-center gap-2" href="/index.html">
            <span>🎓</span>
            <span>CUET Compass</span>
          </a>
          <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#ccMainNav" aria-controls="ccMainNav" aria-expanded="false" aria-label="Toggle navigation">
            <span class="navbar-toggler-icon"></span>
          </button>
          <div class="collapse navbar-collapse" id="ccMainNav">
            <ul class="navbar-nav ms-auto gap-1 align-items-lg-center">
              ${NAV_LINKS.map((link) => {
                const isActive = link.key === activeKey ? 'active' : '';
                const badge =
                  link.key === 'compare'
                    ? ` <span id="navCompareBadge" class="badge bg-light text-primary ms-1">${compareCount}</span>`
                    : '';
                return `<li class="nav-item"><a class="nav-link ${isActive}" href="${link.href}">${link.label}${badge}</a></li>`;
              }).join('')}
            </ul>
          </div>
        </div>
      </nav>
    `;
  }

  if (footerHost) {
    footerHost.innerHTML = `
      <footer class="cc-footer">
        <div class="container">
          <div class="row g-4">
            <div class="col-md-4">
              <h5 class="text-white fw-bold mb-2">🎓 CUET Compass</h5>
              <p class="small mb-2">
                All-India College Discovery, Fee Transparency &amp; CUET-UG Score Recommendation Platform.
              </p>
              <p class="small text-secondary mb-0">
                Always verify final cutoffs, subject mappings, and fees on official university portals.
              </p>
            </div>
            <div class="col-6 col-md-4">
              <h6 class="text-white fw-semibold mb-2">Explore</h6>
              <ul class="list-unstyled small mb-0">
                <li class="mb-1"><a href="/colleges.html">Explore Colleges</a></li>
                <li class="mb-1"><a href="/predictor.html">CUET Score Predictor</a></li>
                <li class="mb-1"><a href="/courses.html">Undergraduate Courses</a></li>
                <li class="mb-1"><a href="/compare.html">Compare Colleges</a></li>
                <li class="mb-1"><a href="/guide.html">CUET Admission Guide</a></li>
              </ul>
            </div>
            <div class="col-6 col-md-4">
              <h6 class="text-white fw-semibold mb-2">Platform &amp; Legal</h6>
              <ul class="list-unstyled small mb-0">
                <li class="mb-1"><a href="/about.html">About Us &amp; Data Policy</a></li>
                <li class="mb-1"><a href="/contact.html">Contact &amp; Submit Correction</a></li>
                <li class="mb-1"><a href="/privacy.html">Privacy Policy</a></li>
                <li class="mb-1"><a href="/terms.html">Terms &amp; Conditions</a></li>
                <li class="mb-1"><a href="/admin.html">Admin Console</a></li>
              </ul>
            </div>
          </div>
          <hr class="border-secondary my-4">
          <div class="d-flex flex-column flex-md-row justify-content-between align-items-center small text-secondary">
            <span>© 2026 CUET Compass | All-India College Discovery &amp; Recommendation Platform</span>
            <span>Data Attribution: Official University Portals, NTA CUET, UGC &amp; AISHE</span>
          </div>
        </div>
      </footer>
      <div id="ccCompareTray" class="cc-compare-tray">
        <span class="small fw-semibold" id="ccCompareTrayText">0 colleges selected for comparison</span>
        <a href="/compare.html" class="btn btn-sm btn-primary">Compare Now</a>
      </div>
    `;
  }

  function refreshCompareUi() {
    const list = getCompareList();
    const badge = document.getElementById('navCompareBadge');
    if (badge) badge.textContent = String(list.length);

    const tray = document.getElementById('ccCompareTray');
    const trayText = document.getElementById('ccCompareTrayText');
    if (tray && trayText) {
      if (list.length > 0 && activeKey !== 'compare') {
        tray.classList.add('show');
        trayText.textContent = `${list.length}/4 college${list.length > 1 ? 's' : ''} ready to compare`;
      } else {
        tray.classList.remove('show');
      }
    }
  }

  refreshCompareUi();
  window.addEventListener('cuet-compare-updated', refreshCompareUi);
}
