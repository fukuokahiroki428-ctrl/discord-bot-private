// 로컬 음원 라이브러리.
// D:\새 폴더 (2)\music 안의 음원 파일을 훑어서 제목으로 찾아 재생할 수 있게 한다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MUSIC_DIR = process.env.MUSIC_DIR || path.join(__dirname, '..', '..', '..', 'music');
const AUDIO_EXT = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.opus', '.aac', '.wma']);
const RESCAN_MS = 20_000;

let cache = [];
let byId = new Map();
let scannedAt = 0;

/** 검색 비교용으로 공백·특수문자를 걷어낸다. */
function normalize(text) {
  return text.toLowerCase().replace(/[\s_\-.,'"()[\]{}!?~+&]/g, '');
}

function shortId(fullPath) {
  return crypto.createHash('sha1').update(fullPath).digest('hex').slice(0, 12);
}

function walk(dir, out, depth = 0) {
  if (depth > 5) return; // 너무 깊이 들어가지 않는다
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out, depth + 1);
    } else if (AUDIO_EXT.has(path.extname(entry.name).toLowerCase())) {
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      out.push({
        id: shortId(full),
        path: full,
        title: path.basename(entry.name, path.extname(entry.name)),
        folder: path.relative(MUSIC_DIR, path.dirname(full)) || null,
        size,
      });
    }
  }
}

/** 폴더를 다시 훑는다. 20초 안에 이미 훑었으면 캐시를 쓴다. */
function scan(force = false) {
  if (!force && Date.now() - scannedAt < RESCAN_MS) return cache;
  const found = [];
  if (fs.existsSync(MUSIC_DIR)) walk(MUSIC_DIR, found);
  found.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  cache = found;
  byId = new Map(found.map((t) => [t.id, t]));
  scannedAt = Date.now();
  return cache;
}

/** 제목으로 찾는다. 앞부분 일치를 더 위로 올린다. */
function search(query, limit = 25) {
  const tracks = scan();
  if (!query) return tracks.slice(0, limit);

  const needle = normalize(query);
  const scored = [];
  for (const track of tracks) {
    const haystack = normalize(`${track.folder ?? ''}${track.title}`);
    const index = haystack.indexOf(needle);
    if (index >= 0) scored.push({ track, score: index });
  }
  scored.sort((a, b) => a.score - b.score || a.track.title.localeCompare(b.track.title, 'ko'));
  return scored.slice(0, limit).map((s) => s.track);
}

/** 자동완성 value(=id) 또는 제목으로 한 곡을 특정한다. */
function resolve(value) {
  const tracks = scan();
  void tracks;
  if (byId.has(value)) return byId.get(value);
  const hits = search(value, 1);
  return hits[0] ?? null;
}

/**
 * 곡 수. cached 면 폴더를 다시 훑지 않고 알고 있는 수를 준다 — 제어판처럼 자주 부르는 곳에서
 * 음악 폴더 전체를 훑으면(동기식이라) 그동안 봇이 멈춰 음악이 끊긴다.
 */
function count({ cached = false } = {}) {
  return cached && scannedAt ? cache.length : scan().length;
}

module.exports = { search, resolve, scan, count, MUSIC_DIR };
