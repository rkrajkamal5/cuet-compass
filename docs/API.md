# CUET Compass REST API Documentation

Base URL: `/api`

## Public Endpoints

### `GET /api/health`
Returns server health status and total seeded college count.

### `GET /api/meta`
Returns all 36 Indian States/UTs, available courses, distinct institution types, cities, and platform counts.

### `GET /api/courses`
Returns all UG courses with duration, typical CUET subjects, career scope, and offering institution counts.

### `GET /api/colleges`
Search and filter colleges.
- **Query Params:** `q`, `course`, `state`, `city`, `institution_type`, `governance`, `max_fee`, `score`, `admission_availability`, `sort` (`name_asc`, `fees_asc`, `cutoff_desc`, `cutoff_asc`, `type_asc`), `page`, `limit`.

### `GET /api/colleges/:idOrSlug`
Returns complete college profile including facilities, admission process, courses, semester/category fee structures, historical cutoffs, and computed expected cutoff (when `>= 2` years exist).

### `GET /api/compare?ids=slug1,slug2,...`
Returns up to 4 full college profiles for side-by-side comparison.

### `GET /api/recommend` & `POST /api/recommend`
Rule-based CUET Score Recommendation Engine.
- **Params / Body:** `score` (required, 0–1200), `course`, `state`, `category` (`UR`, `OBC-NCL`, `EWS`, `SC`, `ST`), `max_fee`, `institution_type`.
- **Response:** `categories.safer`, `categories.possible`, `categories.higher_competition`, `categories.without_cutoff`, `rules`, and `disclaimer`.

### `GET /api/sources`
Lists registered official data sources and verification dates.

### `POST /api/corrections`
Submits a data correction, new college suggestion, or contact inquiry into the admin review queue.

---

## Protected Admin Endpoints (Require Signed `HttpOnly` Cookie)

- `POST /api/admin/login` — Authenticate with `email` and `password`.
- `POST /api/admin/logout` — Clear session cookie.
- `GET /api/admin/session` — Check active admin session.
- `GET /api/admin/stats` — KPI counts and verification-date audit list.
- `POST /api/admin/colleges`, `PUT /api/admin/colleges/:id`, `DELETE /api/admin/colleges/:id`
- `POST /api/admin/courses` — Add expandable UG course category.
- `POST /api/admin/college-courses` — Attach a course offering to a college.
- `POST /api/admin/fees` — Add semester-wise / category-wise fee structure.
- `POST /api/admin/cutoffs` — Add historical/official cutoff record.
- `POST /api/admin/sources`, `DELETE /api/admin/sources/:id`
- `GET /api/admin/corrections`, `PATCH /api/admin/corrections/:id`
- `POST /api/admin/import` — Bulk import `{ format: 'csv'|'json', mode: 'upsert'|'insert_only', data }`.
- `POST /api/admin/upload` — Upload college image (`multipart/form-data`, field `image`, max 3 MB).
