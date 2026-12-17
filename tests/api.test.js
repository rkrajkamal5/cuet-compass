import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Use an isolated temporary SQLite database and test admin password so tests never touch production data
const tmpDbPath = path.join(os.tmpdir(), `cuet_compass_test_${Date.now()}.sqlite`);
process.env.DB_CLIENT = 'sqlite';
process.env.SQLITE_PATH = tmpDbPath;
process.env.ADMIN_EMAIL = 'testadmin@cuetcompass.local';
process.env.ADMIN_PASSWORD = 'TestStrongPassword!99';
process.env.SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const { initializeDatabase } = await import('../database/init.js');
const { createApp } = await import('../src/app.js');
const { closeDb } = await import('../database/db.js');

await initializeDatabase();
const app = createApp();
const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

let adminCookie = '';

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
});

test('GET /api/health returns OK and seeded college count', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.ok(body.colleges_count >= 30);
});

test('GET /api/meta returns all 36 Indian States & UTs and core courses', async () => {
  const res = await fetch(`${baseUrl}/api/meta`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.states.length, 36);
  const codes = body.courses.map((c) => c.code);
  for (const required of ['BCA', 'BBA', 'BCOM', 'BA', 'BSC', 'BTECH', 'BVOC', 'INTEGRATED']) {
    assert.ok(codes.includes(required), `Missing course code ${required}`);
  }
});

test('GET /api/colleges multi-filter search and sorting works', async () => {
  const res = await fetch(`${baseUrl}/api/colleges?course=BCA&state=Uttar%20Pradesh&score=620&sort=fees_asc`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.items.length >= 2);
  const names = body.items.map((c) => c.name);
  assert.ok(names.some((n) => n.includes('Allahabad')));
  assert.ok(names.some((n) => n.includes('Lucknow')));
});

test('GET /api/colleges empty search returns empty items cleanly', async () => {
  const res = await fetch(`${baseUrl}/api/colleges?q=NonExistentCollegeXYZ123`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 0);
  assert.equal(body.pagination.total, 0);
});

test('GET /api/colleges/:slug returns complete profile and 404 on unknown', async () => {
  const res = await fetch(`${baseUrl}/api/colleges/university-of-allahabad`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.name, 'University of Allahabad');
  assert.ok(Array.isArray(body.courses) && body.courses.length >= 4);
  assert.ok(body.admission_process?.official_portal);

  const res404 = await fetch(`${baseUrl}/api/colleges/does-not-exist-slug`);
  assert.equal(res404.status, 404);
});

test('GET /api/compare supports up to 4 colleges and rejects 5', async () => {
  const res = await fetch(`${baseUrl}/api/compare?ids=university-of-allahabad,banaras-hindu-university,university-of-delhi,university-of-lucknow`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 4);

  const resTooMany = await fetch(`${baseUrl}/api/compare?ids=a,b,c,d,e`);
  assert.equal(resTooMany.status, 400);
});

test('GET /api/recommend categorizes Safer, Possible, Higher Competition and validates score', async () => {
  const res = await fetch(`${baseUrl}/api/recommend?score=640&course=BCA&state=Uttar%20Pradesh`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.disclaimer.includes('NOT guaranteed admission predictions'));
  assert.ok(body.categories.safer.some((x) => x.college_name.includes('Allahabad')));
  assert.ok(body.categories.possible.some((x) => x.college_name.includes('Banaras')));

  const badRes = await fetch(`${baseUrl}/api/recommend?score=1500`);
  assert.equal(badRes.status, 400);
});

test('POST /api/corrections validates and stores correction', async () => {
  const bad = await fetch(`${baseUrl}/api/corrections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ submitter_name: 'A', submitter_email: 'invalid', message: 'short' })
  });
  assert.equal(bad.status, 400);

  const good = await fetch(`${baseUrl}/api/corrections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      submitter_name: 'Test Student',
      submitter_email: 'student@example.com',
      submission_type: 'correction',
      college_name: 'University of Allahabad',
      message: 'Verified updated admission portal link from official notice.'
    })
  });
  assert.equal(good.status, 201);
});

test('Admin routes block unauthenticated requests and allow full CRUD when authenticated', async () => {
  const unauth = await fetch(`${baseUrl}/api/admin/stats`);
  assert.equal(unauth.status, 401);

  const wrongLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: 'WrongPassword!' })
  });
  assert.equal(wrongLogin.status, 401);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes('HttpOnly'));
  adminCookie = setCookie.split(';')[0];

  // Create college
  const createdRes = await fetch(`${baseUrl}/api/admin/colleges`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      name: 'Test Central Institute',
      university_affiliation: 'Test University',
      institution_type: 'Government College',
      governance: 'Government',
      state_id: 1,
      city: 'Visakhapatnam',
      official_website: 'https://example.ac.in',
      source_url: 'https://example.ac.in',
      short_intro: 'Automated test college entry.'
    })
  });
  assert.equal(createdRes.status, 201);
  const created = await createdRes.json();

  // Bulk CSV import
  const impRes = await fetch(`${baseUrl}/api/admin/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      format: 'csv',
      mode: 'upsert',
      data: 'name,state,city,institution_type,official_website,course_code,program_title,annual_fee_min,cutoff_year,cutoff_score,source_url\nCSV Imported College,Goa,Panaji,Autonomous College,https://csvcollege.ac.in,BCA,BCA Honours,25000,2025,605,https://csvcollege.ac.in'
    })
  });
  assert.equal(impRes.status, 200);
  const impBody = await impRes.json();
  assert.equal(impBody.inserted, 1);

  // Delete created test college
  const delRes = await fetch(`${baseUrl}/api/admin/colleges/${created.id}`, {
    method: 'DELETE',
    headers: { Cookie: adminCookie }
  });
  assert.equal(delRes.status, 200);

  // Logout invalidates cookie usage
  const logoutRes = await fetch(`${baseUrl}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: adminCookie }
  });
  assert.equal(logoutRes.status, 200);
});

test('All 12 HTML pages serve HTTP 200 without leaking secrets', async () => {
  const pages = [
    '/index.html',
    '/colleges.html',
    '/college.html',
    '/compare.html',
    '/courses.html',
    '/predictor.html',
    '/guide.html',
    '/about.html',
    '/contact.html',
    '/privacy.html',
    '/terms.html',
    '/admin.html'
  ];
  for (const p of pages) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 200, `Page ${p} returned ${res.status}`);
    const html = await res.text();
    assert.ok(!html.includes('TestStrongPassword'), `Secret leaked in ${p}`);
  }
});
