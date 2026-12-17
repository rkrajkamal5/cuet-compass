import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const LIVE_BASE = process.env.AUDIT_BASE_URL || 'https://cuet-compass.onrender.com';

async function fetchJson(endpoint) {
  const res = await fetch(`${LIVE_BASE}${endpoint}`);
  if (!res.ok) throw new Error(`${endpoint} returned HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(ROOT_DIR, 'database', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  console.log(`Auditing live Render PostgreSQL API at ${LIVE_BASE}...`);

  const [meta, list, courses, sources] = await Promise.all([
    fetchJson('/api/meta'),
    fetchJson('/api/colleges?limit=100'),
    fetchJson('/api/courses'),
    fetchJson('/api/sources')
  ]);

  const fullColleges = [];
  // Fetch full details for every college in batches of 10
  for (let i = 0; i < list.items.length; i += 10) {
    const batch = list.items.slice(i, i + 10);
    const details = await Promise.all(batch.map((c) => fetchJson(`/api/colleges/${c.id}`)));
    fullColleges.push(...details);
  }

  const backupSnapshot = {
    backed_up_at: new Date().toISOString(),
    source: LIVE_BASE,
    meta,
    courses: courses.items,
    sources: sources.items,
    colleges: fullColleges
  };

  const backupPath = path.join(backupDir, `render_postgres_backup_${timestamp}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(backupSnapshot, null, 2));

  // Audit checks
  const collegesWithoutCourses = [];
  const collegesWithoutCutoffs = [];
  const coursesWithoutCutoffs = [];
  const nullCutoffScoreRows = [];
  const missingCategoryCutoffs = [];
  const singleYearCutoffsOnly = [];
  const stateDistribution = new Map();
  const courseDistribution = new Map();
  let totalOfferings = 0;
  let totalCutoffs = 0;
  let totalFees = 0;

  for (const col of fullColleges) {
    stateDistribution.set(col.state, (stateDistribution.get(col.state) || 0) + 1);
    if (!col.courses || col.courses.length === 0) {
      collegesWithoutCourses.push({ id: col.id, slug: col.slug, name: col.name, state: col.state });
      continue;
    }

    let collegeCutoffCount = 0;
    for (const cc of col.courses) {
      totalOfferings++;
      courseDistribution.set(cc.course_code, (courseDistribution.get(cc.course_code) || 0) + 1);
      totalFees += (cc.fees || []).length;

      const cuts = cc.cutoffs || [];
      totalCutoffs += cuts.length;
      collegeCutoffCount += cuts.length;

      if (cuts.length === 0) {
        coursesWithoutCutoffs.push({
          college_id: col.id,
          college_name: col.name,
          state: col.state,
          college_course_id: cc.id,
          course_code: cc.course_code,
          program_title: cc.program_title
        });
      } else {
        const years = new Set(cuts.map((x) => x.year));
        const cats = new Set(cuts.map((x) => x.category));
        if (years.size < 2) {
          singleYearCutoffsOnly.push({ college: col.name, program: cc.program_title, years: [...years] });
        }
        if (!cats.has('OBC-NCL') || !cats.has('SC') || !cats.has('ST') || !cats.has('EWS')) {
          missingCategoryCutoffs.push({ college: col.name, program: cc.program_title, categories_present: [...cats] });
        }
        for (const ct of cuts) {
          if (ct.cutoff_score === null || ct.cutoff_score === undefined) {
            nullCutoffScoreRows.push({ college: col.name, program: cc.program_title, cutoff_id: ct.id });
          }
        }
      }
    }

    if (collegeCutoffCount === 0) {
      collegesWithoutCutoffs.push({ id: col.id, slug: col.slug, name: col.name, state: col.state });
    }
  }

  // Test what happens currently on /api/colleges?score=... across key states
  const testStates = ['Delhi', 'Uttar Pradesh', 'Bihar', 'Rajasthan', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'West Bengal'];
  const stateScoreSearchResults = {};
  for (const st of testStates) {
    const res = await fetchJson(`/api/colleges?state=${encodeURIComponent(st)}&score=650`);
    stateScoreSearchResults[st] = res.pagination.total;
  }

  const auditReport = {
    audited_at: new Date().toISOString(),
    target: LIVE_BASE,
    backup_file: path.relative(ROOT_DIR, backupPath),
    summary: {
      total_colleges: fullColleges.length,
      covered_states_uts: stateDistribution.size,
      total_program_offerings: totalOfferings,
      total_cutoff_rows: totalCutoffs,
      total_fee_rows: totalFees,
      colleges_without_courses: collegesWithoutCourses.length,
      colleges_without_any_cutoff: collegesWithoutCutoffs.length,
      program_offerings_without_cutoff: coursesWithoutCutoffs.length,
      null_cutoff_score_rows: nullCutoffScoreRows.length,
      single_year_cutoff_programs: singleYearCutoffsOnly.length,
      missing_reserved_category_cutoffs: missingCategoryCutoffs.length
    },
    current_score_filter_bug_impact_by_state_at_score_650: stateScoreSearchResults,
    colleges_without_courses: collegesWithoutCourses,
    missing_category_cutoffs: missingCategoryCutoffs,
    single_year_cutoffs_only: singleYearCutoffsOnly,
    course_offering_counts: Object.fromEntries(courseDistribution)
  };

  const reportPath = path.join(ROOT_DIR, 'docs', 'DB_AUDIT_REPORT.json');
  fs.writeFileSync(reportPath, JSON.stringify(auditReport, null, 2));

  console.log('\n=== LIVE POSTGRESQL AUDIT SUMMARY ===');
  console.log(JSON.stringify(auditReport.summary, null, 2));
  console.log('\n=== CURRENT /api/colleges?score=650 RESULTS BY STATE (BUG IMPACT) ===');
  console.log(JSON.stringify(stateScoreSearchResults, null, 2));
  console.log(`\nBackup saved to: ${backupPath}`);
  console.log(`Audit report saved to: ${reportPath}`);
}

main().catch((err) => {
  console.error('Audit failed:', err);
  process.exit(1);
});
