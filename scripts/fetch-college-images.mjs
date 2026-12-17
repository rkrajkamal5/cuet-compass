import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLEGES_SEED } from '../database/seed/colleges_seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const IMAGES_DIR = path.join(ROOT_DIR, 'public', 'images', 'colleges');
const MAP_PATH = path.join(ROOT_DIR, 'database', 'seed', 'image_map.json');

fs.mkdirSync(IMAGES_DIR, { recursive: true });

const HEADERS = {
  'User-Agent': 'CUETCompassBot/2.0 (All-India Education Platform; https://github.com/rkrajkamal5)',
  Accept: 'application/json,text/html,image/*,*/*;q=0.8'
};

function detectImageExtension(buf) {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

async function fetchWithTimeout(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: HEADERS, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadAndValidate(url, slug) {
  if (!url || url.toLowerCase().includes('.svg') || url.toLowerCase().includes('flag_of_india')) {
    return null;
  }
  try {
    const res = await fetchWithTimeout(url, 15000);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length < 2500) return null;
    const ext = detectImageExtension(buf);
    if (!ext) return null;
    const fileName = `${slug}${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, fileName), buf);
    return `/images/colleges/${fileName}`;
  } catch {
    return null;
  }
}

async function findWikipediaImage(collegeName, city) {
  const cleanName = collegeName.replace(/\([^)]*\)/g, '').trim();
  const queries = [cleanName, `${cleanName} ${city}`];
  for (const q of queries) {
    try {
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=3`;
      const sRes = await fetchWithTimeout(searchUrl);
      if (!sRes.ok) continue;
      const sJson = await sRes.json();
      const hits = sJson?.query?.search || [];
      for (const hit of hits) {
        const title = hit.title;
        const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        const sumRes = await fetchWithTimeout(summaryUrl);
        if (!sumRes.ok) continue;
        const sumJson = await sumRes.json();
        const imgUrl = sumJson?.thumbnail?.source || sumJson?.originalimage?.source;
        if (imgUrl && !imgUrl.toLowerCase().endsWith('.svg')) {
          // Prefer higher resolution thumbnail (up to 960px) if Wikimedia thumb
          const hiRes = imgUrl.replace(/\/\d+px-/, '/800px-');
          return hiRes;
        }
      }
    } catch {
      // continue
    }
  }
  return null;
}

async function findCommonsImage(collegeName) {
  const cleanName = collegeName.replace(/\([^)]*\)/g, '').trim();
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanName)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {});
    for (const p of pages) {
      const info = p?.imageinfo?.[0];
      if (!info) continue;
      if (['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) {
        return info.thumburl || info.url;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function findOfficialWebsiteImage(siteUrl) {
  try {
    const res = await fetchWithTimeout(siteUrl, 12000);
    if (!res.ok) return null;
    const html = await res.text();
    const patterns = [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      /<img[^>]+src=["']([^"']+(?:campus|banner|slider|building|college|university|hero)[^"']*\.(?:jpg|jpeg|png|webp))["']/i
    ];
    for (const rx of patterns) {
      const m = html.match(rx);
      if (m && m[1]) {
        return new URL(m[1], siteUrl).toString();
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function main() {
  const existingMap = fs.existsSync(MAP_PATH) ? JSON.parse(fs.readFileSync(MAP_PATH, 'utf8')) : {};
  const resultMap = { ...existingMap };

  // Preserve original 4 authentic photos
  const preserveOriginal = new Set([
    'university-of-allahabad',
    'banaras-hindu-university',
    'university-of-delhi',
    'university-of-lucknow'
  ]);

  let downloaded = 0;
  let reused = 0;
  let fallback = 0;

  for (const college of COLLEGES_SEED) {
    const slug = college.slug;

    if (preserveOriginal.has(slug) && college.image_url) {
      const localCheck = path.join(ROOT_DIR, 'public', college.image_url.replace(/^\//, ''));
      if (fs.existsSync(localCheck)) {
        resultMap[slug] = college.image_url;
        reused++;
        continue;
      }
    }

    // Check if already downloaded on disk
    const existingLocal = ['.jpg', '.png', '.webp']
      .map((ext) => `/images/colleges/${slug}${ext}`)
      .find((rel) => {
        const full = path.join(ROOT_DIR, 'public', rel.replace(/^\//, ''));
        return fs.existsSync(full) && fs.statSync(full).size >= 2500;
      });

    if (existingLocal) {
      resultMap[slug] = existingLocal;
      reused++;
      continue;
    }

    let savedPath = null;
    // 1. Try Wikipedia summary image
    const wikiUrl = await findWikipediaImage(college.name, college.city);
    if (wikiUrl) {
      savedPath = await downloadAndValidate(wikiUrl, slug);
    }

    // 2. Try Wikimedia Commons
    if (!savedPath) {
      const commonsUrl = await findCommonsImage(college.name);
      if (commonsUrl) {
        savedPath = await downloadAndValidate(commonsUrl, slug);
      }
    }

    // 3. Try Official University Website og:image / banner
    if (!savedPath && college.official_website) {
      const siteImgUrl = await findOfficialWebsiteImage(college.official_website);
      if (siteImgUrl) {
        savedPath = await downloadAndValidate(siteImgUrl, slug);
      }
    }

    if (savedPath) {
      resultMap[slug] = savedPath;
      downloaded++;
      console.log(`[OK] ${slug} -> ${savedPath}`);
    } else {
      // Keep fallback only if no official/commons image could be fetched
      fallback++;
      console.log(`[MISS] ${slug} (${college.name})`);
    }
  }

  fs.writeFileSync(MAP_PATH, JSON.stringify(resultMap, null, 2));
  console.log(`\nSummary: downloaded=${downloaded}, reused=${reused}, missing=${fallback}, total=${COLLEGES_SEED.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
