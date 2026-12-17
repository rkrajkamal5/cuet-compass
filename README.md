# CUET Compass — All-India College Discovery & Recommendation Platform

**CUET Compass** is a full-stack web platform helping students across India discover participating CUET-UG universities and colleges, compare semester-wise and annual fees, inspect historical cutoffs, review official admission procedures, and receive transparent score-based recommendations.

---

## 1. Architecture & Technology Stack

- **Frontend:** HTML5, CSS3, Bootstrap 5.3, Modular Vanilla ES6+ JavaScript (`public/`)
  - Preserves the clean blue gradient hero, blue navigation bar, white background, rounded `15px` cards, soft shadows, and campus imagery from the original design.
- **Backend:** Node.js (`>=22`) + Express.js REST API (`src/`)
- **Database Layer:** Unified SQL abstraction (`database/db.js`) supporting:
  - **SQLite (`node:sqlite`)** for zero-setup local development & automated testing (`DB_CLIENT=sqlite`)
  - **PostgreSQL (`pg`)** for cloud production hosting (`DB_CLIENT=postgres`)
  - **MySQL 8 (`mysql2`)** (`DB_CLIENT=mysql`)
- **Security:** `helmet` HTTP headers, `express-rate-limit`, `scrypt` salted password hashing, HMAC-SHA256 signed `HttpOnly` session cookies, strict input validation, parameterized SQL queries, and `multer` v2 validated image uploads.

---

## 2. Project Folder Structure

```text
D:\College\
├── _backup_original_cuet_compass/   # Complete untouched backup of original mini-project
├── PERSONAL/
│   └── README.md                    # Credential, hosting & rotation guide (no secrets)
├── docs/
│   ├── API.md                       # REST API endpoint specification
│   └── DATA_SOURCES.md              # Verified sources & data integrity rules
├── database/
│   ├── schemas/                     # SQLite, PostgreSQL, and MySQL DDL schemas
│   ├── seed/                        # 36 States/UTs, Official Sources, Verified Colleges
│   ├── db.js                        # Unified DB query/execute adapter
│   ├── init.js                      # Schema initialization & idempotent seeding
│   └── importer.js                  # Bulk CSV & JSON college/cutoff importer
├── src/
│   ├── config/env.js                # Environment variable configuration
│   ├── middleware/                  # Auth cookie verification & Multer image upload
│   ├── services/                    # Search, compare, and recommendation engine
│   ├── routes/                      # Public & protected Admin REST routes
│   └── app.js                       # Express application factory
├── public/                          # All 11 public pages + Admin Console + assets
├── tests/
│   └── api.test.js                  # End-to-end automated test suite
├── .env.example                     # Safe environment template
├── .gitignore
├── render.yaml                      # Render production deployment blueprint
└── server.js                        # Application entry point
```

---

## 3. Local Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and set your own `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`:
   ```bash
   copy .env.example .env
   ```
3. **Initialize database & seed verified records:**
   ```bash
   npm run db:init
   ```
4. **Run the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000`.
5. **Run automated tests:**
   ```bash
   npm test
   ```

---

## 4. Implemented Features

- **All 11 Public Pages + Protected Admin Panel:** Home, Explore Colleges, College Details, Compare Colleges (up to 4), Courses, CUET Score Predictor, Admission Guide, About Us, Contact Us, Privacy Policy, Terms & Conditions, and Admin Console.
- **Pan-India Database:** All 28 States + 8 Union Territories, all 7 institution types (Central, State, Deemed, Private, Government, Autonomous, Affiliated), and expandable UG course catalog.
- **Advanced Multi-Filter Search & Sorting:** Filter simultaneously by keyword, course, state/UT, city, institution type, funding, max annual fee, CUET score, and admission availability; sort by fees, cutoff, name, or type.
- **CUET Score Recommendation Engine:** Categorizes options into **Safer Options**, **Possible Options**, and **Higher Competition**, shows score differences, historical trends, expected cutoff (only when `>= 2` historical years exist), and lists matching colleges whose official cutoff is `Not Available`.
- **Complete College Profile & Semester Fees:** Basic info, about & facilities, courses & eligibility, year/category cutoffs, semester-wise & category-wise fee tables, admission roadmap, and a live "Report Correction" modal.
- **Admin Console & Bulk Import:** Protected login, CRUD for colleges/courses/fees/cutoffs/sources, image upload, CSV/JSON bulk importer, verification audit, and user corrections queue.

---

## 5. Known Limitations (Transparent Reporting)

- **Official Round-Wise Cutoff Scores:** NTA and most Central/State universities (e.g., DU CSAS, BHU CAP-UG) publish round-by-round normalized allocation cutoffs dynamically per session rather than as a public open JSON API. Unverified cutoff entries are explicitly marked **`Not Available`** rather than fabricated, and can be imported via the Admin Console CSV/JSON importer as official lists are published.
- **Open Government Data (`data.gov.in`) Live Sync:** Accessing live OGD AISHE APIs requires registering a personal `DATA_GOV_API_KEY`. Offline verified seeding and CSV/JSON bulk imports work immediately without an API key.
- **Public Cloud Deployment:** Production hosting on Render/Neon requires user account authorization and confirmation before publishing publicly (see `PERSONAL/README.md`).
