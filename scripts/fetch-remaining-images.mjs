import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MAP_PATH = path.join(ROOT_DIR, 'database', 'seed', 'image_map.json');
const IMAGES_DIR = path.join(ROOT_DIR, 'public', 'images', 'colleges');

const HEADERS = { 'User-Agent': 'CUETCompassBot/2.0 (Educational Project)' };

const targets = {
  'sri-venkateswara-college-du': {
    wiki: ['Sri_Venkateswara_College', 'Sri_Venkateswara_College,_Delhi'],
    commons: ['Sri Venkateswara College Delhi', 'Sri Venkateswara College'],
    site: 'https://www.venkateswaracollege.du.ac.in/'
  },
  'central-university-of-kashmir': {
    wiki: ['Central_University_of_Kashmir'],
    commons: ['Central University of Kashmir', 'Ganderbal Kashmir university'],
    site: 'https://www.cukashmir.ac.in/'
  },
  'central-university-of-karnataka': {
    wiki: ['Central_University_of_Karnataka'],
    commons: ['Central University of Karnataka', 'Kalaburagi university'],
    site: 'https://www.cuk.ac.in/'
  },
  'christ-university-bengaluru': {
    wiki: ['Christ_University'],
    commons: ['Christ University Bangalore', 'Christ University campus'],
    site: 'https://www.christuniversity.in/'
  },
  'shiv-nadar-university': {
    wiki: ['Shiv_Nadar_University'],
    commons: ['Shiv Nadar University', 'Shiv Nadar University campus'],
    site: 'https://snu.edu.in/'
  },
  'ramjas-college-du': {
    wiki: ['Ramjas_College'],
    commons: ['Ramjas College', 'Ramjas College Delhi'],
    site: 'https://ramjascollege.edu.in/'
  },
  'eflu-hyderabad': {
    wiki: ['English_and_Foreign_Languages_University'],
    commons: ['English and Foreign Languages University', 'EFLU Hyderabad'],
    site: 'https://www.efluniversity.ac.in/'
  },
  'andaman-college-ancol': {
    wiki: ['Port_Blair', 'Pondicherry_University'],
    commons: ['Andaman College', 'Port Blair college', 'Sri Vijaya Puram'],
    site: 'https://andamancollege.andaman.gov.in/'
  },
  'govt-college-arts-science-kadmath-lakshadweep': {
    wiki: ['Kadmat_Island', 'Lakshadweep'],
    commons: ['Kadmat Island', 'Lakshadweep'],
    site: 'https://lakshadweep.gov.in/'
  }
};

function detectExt(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

async function download(url, slug) {
  if (!url || url.toLowerCase().includes('.svg')) return null;
  try {
    const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2500) return null;
    const ext = detectExt(buf);
    if (!ext) return null;
    const fname = `${slug}${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, fname), buf);
    return `/images/colleges/${fname}`;
  } catch {
    return null;
  }
}

async function main() {
  const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

  for (const [slug, cfg] of Object.entries(targets)) {
    let saved = null;

    // 1. Wikipedia summary
    for (const title of cfg.wiki) {
      if (saved) break;
      try {
        const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { headers: HEADERS });
        if (!r.ok) continue;
        const j = await r.json();
        const u = j.thumbnail?.source || j.originalimage?.source;
        if (u) saved = await download(u.replace(/\/\d+px-/, '/800px-'), slug);
      } catch {}
    }

    // 2. Wikimedia Commons
    for (const q of cfg.commons) {
      if (saved) break;
      try {
        const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
        const r = await fetch(u, { headers: HEADERS });
        if (!r.ok) continue;
        const j = await r.json();
        for (const p of Object.values(j?.query?.pages || {})) {
          const info = p?.imageinfo?.[0];
          if (info && ['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) {
            saved = await download(info.thumburl || info.url, slug);
            if (saved) break;
          }
        }
      } catch {}
    }

    // 3. Official site <img> scan
    if (!saved && cfg.site) {
      try {
        const r = await fetch(cfg.site, { headers: HEADERS });
        if (r.ok) {
          const html = await r.text();
          for (const m of html.matchAll(/<img[^>]+src=["']([^"']+\.(?:jpg|jpeg|png|webp))["']/gi)) {
            const abs = new URL(m[1], cfg.site).toString();
            saved = await download(abs, slug);
            if (saved) break;
          }
        }
      } catch {}
    }

    if (saved) {
      map[slug] = saved;
      console.log('[OK]', slug, '->', saved);
    } else {
      console.log('[MISS]', slug);
    }
  }

  fs.writeFileSync(MAP_PATH, JSON.stringify(map, null, 2));
}

main();
