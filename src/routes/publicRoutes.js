import express from 'express';
import rateLimit from 'express-rate-limit';
import { execute, queryAll, queryOne } from '../../database/db.js';
import {
  getCollegeDetails,
  getCollegesForComparison,
  getMetaData,
  searchColleges
} from '../services/collegeService.js';
import { generateRecommendations } from '../services/recommendationService.js';

const router = express.Router();

const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions. Please try again in a few minutes.' }
});

router.get('/health', async (_req, res, next) => {
  try {
    const row = await queryOne('SELECT COUNT(*) AS colleges FROM colleges');
    res.json({
      status: 'ok',
      service: 'CUET Compass API',
      colleges_count: Number(row?.colleges || 0),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
});

router.get('/meta', async (_req, res, next) => {
  try {
    const meta = await getMetaData();
    res.json(meta);
  } catch (err) {
    next(err);
  }
});

router.get('/courses', async (_req, res, next) => {
  try {
    const rows = await queryAll(`
      SELECT cr.*,
             COUNT(DISTINCT cc.college_id) AS college_count
      FROM courses cr
      LEFT JOIN college_courses cc ON cc.course_id = cr.id
      GROUP BY cr.id
      ORDER BY cr.id ASC
    `);
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/sources', async (_req, res, next) => {
  try {
    const rows = await queryAll('SELECT * FROM data_sources ORDER BY id ASC');
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/colleges', async (req, res, next) => {
  try {
    const result = await searchColleges(req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/colleges/:idOrSlug', async (req, res, next) => {
  try {
    const college = await getCollegeDetails(req.params.idOrSlug);
    if (!college) {
      return res.status(404).json({ error: 'College not found.' });
    }
    res.json(college);
  } catch (err) {
    next(err);
  }
});

router.get('/compare', async (req, res, next) => {
  try {
    const raw = String(req.query.ids || '').trim();
    const ids = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length === 0) {
      return res.json({ items: [] });
    }
    if (ids.length > 4) {
      return res.status(400).json({ error: 'You can compare up to 4 colleges at a time.' });
    }
    const items = await getCollegesForComparison(ids);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/recommend', async (req, res, next) => {
  try {
    const result = await generateRecommendations(req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/recommend', async (req, res, next) => {
  try {
    const result = await generateRecommendations(req.body || {});
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/corrections', submissionLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const submitterName = String(body.submitter_name || '').trim();
    const submitterEmail = String(body.submitter_email || '').trim();
    const message = String(body.message || '').trim();
    const submissionType = ['correction', 'new_college', 'contact'].includes(body.submission_type)
      ? body.submission_type
      : 'correction';

    if (!submitterName || submitterName.length < 2) {
      return res.status(400).json({ error: 'Please provide your name (at least 2 characters).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!message || message.length < 10) {
      return res.status(400).json({ error: 'Please provide a clear message (at least 10 characters).' });
    }

    const collegeId = body.college_id && /^\d+$/.test(String(body.college_id)) ? Number(body.college_id) : null;
    const result = await execute(
      `INSERT INTO corrections (
        college_id, college_name, submitter_name, submitter_email, submission_type,
        field_name, current_value, suggested_value, source_url, message, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        collegeId,
        body.college_name ? String(body.college_name).trim().slice(0, 250) : null,
        submitterName.slice(0, 150),
        submitterEmail.slice(0, 150),
        submissionType,
        body.field_name ? String(body.field_name).trim().slice(0, 120) : null,
        body.current_value ? String(body.current_value).trim().slice(0, 500) : null,
        body.suggested_value ? String(body.suggested_value).trim().slice(0, 500) : null,
        body.source_url ? String(body.source_url).trim().slice(0, 500) : null,
        message.slice(0, 2000)
      ]
    );

    res.status(201).json({
      id: result.lastInsertRowid,
      message: 'Thank you! Your submission has been logged for administrator review.'
    });
  } catch (err) {
    next(err);
  }
});

export default router;
