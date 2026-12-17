import express from 'express';
import rateLimit from 'express-rate-limit';
import { execute, queryAll, queryOne } from '../../database/db.js';
import { importCollegeRecords, parseCsvRecords } from '../../database/importer.js';
import {
  clearSessionCookie,
  createSessionToken,
  getAdminFromRequest,
  requireAdmin,
  setSessionCookie,
  verifyPassword
} from '../middleware/auth.js';
import { uploadCollegeImage } from '../middleware/upload.js';
import { getCollegeDetails } from '../services/collegeService.js';

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes before retrying.' }
});

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150);
}

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const admin = await queryOne('SELECT * FROM admins WHERE LOWER(email) = ?', [email]);
    if (!admin || !verifyPassword(password, admin.password_hash)) {
      return res.status(401).json({ error: 'Invalid administrator credentials.' });
    }

    await execute('UPDATE admins SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [admin.id]);
    const token = createSessionToken(admin);
    setSessionCookie(res, token);

    res.json({
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ message: 'Logged out successfully.' });
});

router.get('/session', (req, res) => {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return res.status(401).json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role }
  });
});

// All routes below require authenticated admin session
router.use(requireAdmin);

router.get('/stats', async (_req, res, next) => {
  try {
    const stats = await queryOne(`
      SELECT
        (SELECT COUNT(*) FROM colleges) AS total_colleges,
        (SELECT COUNT(DISTINCT state_id) FROM colleges) AS covered_states,
        (SELECT COUNT(*) FROM courses) AS total_courses,
        (SELECT COUNT(*) FROM college_courses) AS total_offerings,
        (SELECT COUNT(*) FROM cutoffs) AS total_cutoffs,
        (SELECT COUNT(*) FROM fee_structures) AS total_fee_records,
        (SELECT COUNT(*) FROM data_sources) AS total_sources,
        (SELECT COUNT(*) FROM corrections WHERE status = 'pending') AS pending_corrections
    `);
    const verificationRows = await queryAll(
      `SELECT id, name, city, last_verified_at, data_status, source_url FROM colleges ORDER BY last_verified_at ASC, name ASC LIMIT 25`
    );
    res.json({ stats, verification_audit: verificationRows });
  } catch (err) {
    next(err);
  }
});

// Create college
router.post('/colleges', async (req, res, next) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const stateId = Number(b.state_id);
    const city = String(b.city || '').trim();
    const officialWebsite = String(b.official_website || '').trim();
    const sourceUrl = String(b.source_url || officialWebsite).trim();
    const shortIntro = String(b.short_intro || '').trim();

    if (!name || !stateId || !city || !officialWebsite || !shortIntro) {
      return res.status(400).json({ error: 'Name, state, city, official website, and short intro are required.' });
    }

    const baseSlug = slugify(b.slug || `${name}-${city}`);
    const existingSlug = await queryOne('SELECT id FROM colleges WHERE slug = ?', [baseSlug]);
    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
    const today = new Date().toISOString().slice(0, 10);

    const result = await execute(
      `INSERT INTO colleges (
        slug, name, short_name, university_affiliation, institution_type, governance,
        state_id, city, address, established_year, aishe_code, naac_grade,
        official_website, admission_portal_url, contact_email, contact_phone,
        logo_url, image_url, short_intro, history, achievements, campus_info,
        facilities_json, admission_process_json, admission_availability,
        data_status, source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalSlug,
        name,
        b.short_name || null,
        String(b.university_affiliation || name),
        String(b.institution_type || 'Affiliated College'),
        ['Government', 'Private', 'Public-Private'].includes(b.governance) ? b.governance : 'Government',
        stateId,
        city,
        b.address || null,
        b.established_year ? Number(b.established_year) : null,
        b.aishe_code || null,
        b.naac_grade || null,
        officialWebsite,
        b.admission_portal_url || officialWebsite,
        b.contact_email || null,
        b.contact_phone || null,
        b.logo_url || '/images/colleges/default-crest.svg',
        b.image_url || '/images/colleges/default-campus.svg',
        shortIntro,
        b.history || null,
        b.achievements || null,
        b.campus_info || null,
        typeof b.facilities === 'object' ? JSON.stringify(b.facilities) : (b.facilities_json || '{}'),
        typeof b.admission_process === 'object'
          ? JSON.stringify(b.admission_process)
          : (b.admission_process_json || '{}'),
        b.admission_availability || 'Check Official Portal',
        ['official', 'mixed', 'estimated'].includes(b.data_status) ? b.data_status : 'official',
        sourceUrl,
        b.last_verified_at || today
      ]
    );

    const created = await getCollegeDetails(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Update college
router.put('/colleges/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM colleges WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'College not found.' });
    }
    const b = req.body || {};
    const today = new Date().toISOString().slice(0, 10);

    await execute(
      `UPDATE colleges SET
        name = ?, short_name = ?, university_affiliation = ?, institution_type = ?, governance = ?,
        state_id = ?, city = ?, address = ?, established_year = ?, aishe_code = ?, naac_grade = ?,
        official_website = ?, admission_portal_url = ?, contact_email = ?, contact_phone = ?,
        image_url = ?, short_intro = ?, history = ?, achievements = ?, campus_info = ?,
        facilities_json = ?, admission_process_json = ?, admission_availability = ?,
        data_status = ?, source_url = ?, last_verified_at = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        b.name ?? existing.name,
        b.short_name ?? existing.short_name,
        b.university_affiliation ?? existing.university_affiliation,
        b.institution_type ?? existing.institution_type,
        b.governance ?? existing.governance,
        b.state_id ? Number(b.state_id) : existing.state_id,
        b.city ?? existing.city,
        b.address ?? existing.address,
        b.established_year !== undefined ? (b.established_year ? Number(b.established_year) : null) : existing.established_year,
        b.aishe_code ?? existing.aishe_code,
        b.naac_grade ?? existing.naac_grade,
        b.official_website ?? existing.official_website,
        b.admission_portal_url ?? existing.admission_portal_url,
        b.contact_email ?? existing.contact_email,
        b.contact_phone ?? existing.contact_phone,
        b.image_url ?? existing.image_url,
        b.short_intro ?? existing.short_intro,
        b.history ?? existing.history,
        b.achievements ?? existing.achievements,
        b.campus_info ?? existing.campus_info,
        b.facilities ? JSON.stringify(b.facilities) : (b.facilities_json ?? existing.facilities_json),
        b.admission_process
          ? JSON.stringify(b.admission_process)
          : (b.admission_process_json ?? existing.admission_process_json),
        b.admission_availability ?? existing.admission_availability,
        b.data_status ?? existing.data_status,
        b.source_url ?? existing.source_url,
        b.last_verified_at ?? today,
        id
      ]
    );

    const updated = await getCollegeDetails(id);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Delete college
router.delete('/colleges/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const resDel = await execute('DELETE FROM colleges WHERE id = ?', [id]);
    if (resDel.changes === 0) {
      return res.status(404).json({ error: 'College not found.' });
    }
    res.json({ message: 'College deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// Add course category
router.post('/courses', async (req, res, next) => {
  try {
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase();
    const name = String(b.name || '').trim();
    const shortName = String(b.short_name || code).trim();
    if (!code || !name) {
      return res.status(400).json({ error: 'Course code and name are required.' });
    }
    const existing = await queryOne('SELECT id FROM courses WHERE code = ?', [code]);
    if (existing) {
      return res.status(409).json({ error: 'A course with this code already exists.' });
    }
    const result = await execute(
      `INSERT INTO courses (code, name, short_name, stream, duration_years, typical_semesters, description, typical_cuet_subjects, career_scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        name,
        shortName,
        b.stream || 'Undergraduate',
        Number(b.duration_years) || 3,
        Number(b.typical_semesters) || 6,
        b.description || null,
        b.typical_cuet_subjects || null,
        b.career_scope || null
      ]
    );
    const created = await queryOne('SELECT * FROM courses WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Attach course offering to a college
router.post('/college-courses', async (req, res, next) => {
  try {
    const b = req.body || {};
    const collegeId = Number(b.college_id);
    const courseId = Number(b.course_id);
    const programTitle = String(b.program_title || '').trim();
    const sourceUrl = String(b.source_url || '').trim();
    if (!collegeId || !courseId || !programTitle || !sourceUrl) {
      return res.status(400).json({ error: 'college_id, course_id, program_title, and source_url are required.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const resIns = await execute(
      `INSERT INTO college_courses (
        college_id, course_id, program_title, duration_years, total_semesters,
        eligibility_criteria, required_cuet_subjects, cuet_max_score, admission_requirements,
        annual_fee_min, annual_fee_max, total_estimated_fee, fee_notes, fee_data_status, fee_source_url,
        source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        collegeId,
        courseId,
        programTitle,
        Number(b.duration_years) || 3,
        Number(b.total_semesters) || 6,
        b.eligibility_criteria || null,
        b.required_cuet_subjects || null,
        b.cuet_max_score ? Number(b.cuet_max_score) : null,
        b.admission_requirements || null,
        b.annual_fee_min !== undefined && b.annual_fee_min !== '' ? Number(b.annual_fee_min) : null,
        b.annual_fee_max !== undefined && b.annual_fee_max !== '' ? Number(b.annual_fee_max) : null,
        b.total_estimated_fee !== undefined && b.total_estimated_fee !== '' ? Number(b.total_estimated_fee) : null,
        b.fee_notes || null,
        b.fee_data_status || 'unavailable',
        b.fee_source_url || sourceUrl,
        sourceUrl,
        b.last_verified_at || today
      ]
    );
    const created = await queryOne('SELECT * FROM college_courses WHERE id = ?', [resIns.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Add/update semester-wise fee structure
router.post('/fees', async (req, res, next) => {
  try {
    const b = req.body || {};
    const ccId = Number(b.college_course_id);
    if (!ccId) {
      return res.status(400).json({ error: 'college_course_id is required.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const numOrNull = (v) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

    const resIns = await execute(
      `INSERT INTO fee_structures (
        college_course_id, category, sem_1, sem_2, sem_3, sem_4, sem_5, sem_6, sem_7, sem_8, sem_9, sem_10,
        admission_fee, tuition_fee_annual, exam_fee_annual, hostel_fee_annual, other_charges, total_estimated_cost,
        fee_summary_label, data_status, source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ccId,
        b.category || 'General / All Categories',
        numOrNull(b.sem_1),
        numOrNull(b.sem_2),
        numOrNull(b.sem_3),
        numOrNull(b.sem_4),
        numOrNull(b.sem_5),
        numOrNull(b.sem_6),
        numOrNull(b.sem_7),
        numOrNull(b.sem_8),
        numOrNull(b.sem_9),
        numOrNull(b.sem_10),
        numOrNull(b.admission_fee),
        numOrNull(b.tuition_fee_annual),
        numOrNull(b.exam_fee_annual),
        numOrNull(b.hostel_fee_annual),
        numOrNull(b.other_charges),
        numOrNull(b.total_estimated_cost),
        b.fee_summary_label || null,
        b.data_status || 'official',
        b.source_url || null,
        b.last_verified_at || today
      ]
    );
    const created = await queryOne('SELECT * FROM fee_structures WHERE id = ?', [resIns.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Add cutoff record
router.post('/cutoffs', async (req, res, next) => {
  try {
    const b = req.body || {};
    const ccId = Number(b.college_course_id);
    const year = Number(b.year);
    const sourceUrl = String(b.source_url || '').trim();
    if (!ccId || !year || !sourceUrl) {
      return res.status(400).json({ error: 'college_course_id, year, and source_url are required.' });
    }
    const ccMeta = await queryOne(
      `SELECT cc.college_id, cc.course_id, cc.required_cuet_subjects, c.university_id
       FROM college_courses cc
       JOIN colleges c ON c.id = cc.college_id
       WHERE cc.id = ?`,
      [ccId]
    );
    if (!ccMeta) {
      return res.status(404).json({ error: 'College program offering not found.' });
    }

    const today = new Date().toISOString().slice(0, 10);
    const isEst = b.data_status === 'estimated';
    const acYear = b.academic_year || `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
    const maxScoreVal = b.max_score !== undefined && b.max_score !== '' ? Number(b.max_score) : null;
    const method =
      b.scoring_methodology ||
      (maxScoreVal === 100
        ? 'Normalized Percentage (0-100)'
        : maxScoreVal
          ? `Composite CUET Score (Out of ${Math.round(maxScoreVal)})`
          : 'Reference CUET Benchmark');

    const resIns = await execute(
      `INSERT INTO cutoffs (
        college_course_id, university_id, college_id, course_id,
        year, academic_year, round_name, category, cutoff_score, cutoff_min, cutoff_max,
        max_score, percentile, subject_combination, scoring_methodology, score_type,
        data_status, verification_status, notes, source_url, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ccId,
        ccMeta.university_id || null,
        ccMeta.college_id,
        ccMeta.course_id,
        year,
        acYear,
        b.round_name || 'Round 1',
        b.category || 'UR',
        b.cutoff_score !== undefined && b.cutoff_score !== '' ? Number(b.cutoff_score) : null,
        b.cutoff_min !== undefined && b.cutoff_min !== '' ? Number(b.cutoff_min) : null,
        b.cutoff_max !== undefined && b.cutoff_max !== '' ? Number(b.cutoff_max) : null,
        maxScoreVal,
        b.percentile !== undefined && b.percentile !== '' ? Number(b.percentile) : null,
        b.subject_combination || ccMeta.required_cuet_subjects || null,
        method,
        b.score_type || 'official_merit_score',
        isEst ? 'estimated' : 'official',
        b.verification_status || (isEst ? 'reference' : 'verified'),
        b.notes || null,
        sourceUrl,
        b.last_verified_at || today
      ]
    );
    const created = await queryOne('SELECT * FROM cutoffs WHERE id = ?', [resIns.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Manage data sources
router.post('/sources', async (req, res, next) => {
  try {
    const b = req.body || {};
    if (!b.name || !b.url) {
      return res.status(400).json({ error: 'Source name and URL are required.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const resIns = await execute(
      'INSERT INTO data_sources (name, category, url, description, last_verified_at) VALUES (?, ?, ?, ?, ?)',
      [b.name, b.category || 'University Portal', b.url, b.description || null, b.last_verified_at || today]
    );
    const created = await queryOne('SELECT * FROM data_sources WHERE id = ?', [resIns.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/sources/:id', async (req, res, next) => {
  try {
    await execute('DELETE FROM data_sources WHERE id = ?', [Number(req.params.id)]);
    res.json({ message: 'Data source removed.' });
  } catch (err) {
    next(err);
  }
});

// Manage user-submitted corrections
router.get('/corrections', async (_req, res, next) => {
  try {
    const rows = await queryAll('SELECT * FROM corrections ORDER BY created_at DESC');
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/corrections/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!['pending', 'approved', 'rejected', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    await execute(
      'UPDATE corrections SET status = ?, admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, req.body?.admin_notes || null, id]
    );
    const updated = await queryOne('SELECT * FROM corrections WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Bulk import JSON or CSV
router.post('/import', async (req, res, next) => {
  try {
    const { format = 'json', data, mode = 'upsert' } = req.body || {};
    let records;
    if (format === 'csv') {
      if (typeof data !== 'string') {
        return res.status(400).json({ error: 'CSV format requires a string in `data`.' });
      }
      records = parseCsvRecords(data);
    } else {
      records = Array.isArray(data) ? data : JSON.parse(data);
    }
    const summary = await importCollegeRecords(records, mode);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

// Upload college image
router.post('/upload', uploadCollegeImage.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file provided.' });
  }
  res.status(201).json({
    image_url: `/uploads/colleges/${req.file.filename}`,
    filename: req.file.filename
  });
});

export default router;
