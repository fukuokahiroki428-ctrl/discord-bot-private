// 명령어마다 누구에게 보일지 정한다. 제어판(P번) → 명령어 탭에서 바꾼다.
//
//   on    — 원래대로. 누구나 쓰는 명령어는 모두에게, 권한이 필요한 명령어는 그 권한이 있는 사람에게
//   admin — 운영자만 (서버 관리 권한이 있는 사람)
//   off   — 끄기. 디스코드 목록에서 빠지고, 남아 있던 것을 눌러도 실행되지 않는다
//
// 디스코드는 누가 볼 수 있는지를 명령어를 등록할 때 정한다 (default_member_permissions).
// 그래서 바꾸면 디스코드에 다시 등록해야 목록에 반영된다. 등록은 deploy-commands.js 와
// 제어판이 모두 여기 build() 로 만든 목록을 쓴다.
//
// 보이는 것만으로는 막을 수 없다. 서버 설정 → 연동 에서 누가 다시 열어줄 수도 있으므로
// 실행할 때 check() 로 한 번 더 막는다.
//
// 설정 파일: discord-bot\data\command-access.json — git 에 안 올라가고 백업(K번)에 들어간다.
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits, ApplicationCommandType } = require('discord.js');

const ROOT = path.join(__dirname);
const FILE = path.join(__dirname, '..', 'data', 'command-access.json');
const MODES = ['on', 'admin', 'off'];
const ADMIN_PERMISSION = String(PermissionFlagsBits.ManageGuild);

let cache = null;
let stamp = '';

function load() {
  let stat;
  try {
    stat = fs.statSync(FILE);
  } catch {
    cache = {};
    stamp = '';
    return cache;
  }
  const now = `${stat.mtimeMs}:${stat.size}`;
  if (cache && now === stamp) return cache;
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8').replace(/^﻿/, ''));
    cache = parsed && typeof parsed.commands === 'object' ? parsed.commands : {};
  } catch (err) {
    // 깨졌으면 전부 원래대로 둔다. 아무것도 못 쓰게 잠그는 것보다 낫다.
    console.error(`[명령어 공개] command-access.json 을 읽지 못했습니다 — ${err.message}`);
    cache = {};
  }
  stamp = now;
  return cache;
}

function save(map) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, `${JSON.stringify({ commands: map }, null, 2)}\n`);
  cache = null;
  stamp = '';
}

/** 슬래시 명령어와 우클릭 메뉴는 이름이 겹칠 수 있어서 종류를 붙여 구분한다. */
function keyOf(type, name) {
  if (type === ApplicationCommandType.User) return `user:${name}`;
  if (type === ApplicationCommandType.Message) return `message:${name}`;
  return name;
}

function modeOf(key) {
  const mode = load()[key];
  return MODES.includes(mode) ? mode : 'on';
}

function set(key, mode) {
  if (!MODES.includes(mode)) throw new Error('알 수 없는 설정입니다.');
  const map = { ...load() };
  if (mode === 'on') delete map[key];
  else map[key] = mode;
  save(map);
}

/** src/commands 와 src/context 의 명령어 정의를 모두 읽는다. */
function definitions() {
  const out = [];
  for (const [dir, kind] of [['commands', 'slash'], ['context', 'context']]) {
    const full = path.join(ROOT, dir);
    if (!fs.existsSync(full)) continue;
    for (const file of fs.readdirSync(full).filter((f) => f.endsWith('.js'))) {
      const command = require(path.join(full, file));
      if (!command?.data || !command?.execute) continue;
      const json = command.data.toJSON();
      out.push({ kind, json, key: keyOf(json.type ?? ApplicationCommandType.ChatInput, json.name) });
    }
  }
  return out;
}

/** 설정을 적용한 등록용 목록. 꺼진 것은 빠진다. */
function build() {
  const list = [];
  let slash = 0;
  let context = 0;
  for (const { kind, json, key } of definitions()) {
    const mode = modeOf(key);
    if (mode === 'off') continue;
    const body = { ...json };
    // 원래 권한이 필요한 명령어(밴 등)는 이미 운영자급이라 그대로 둔다
    if (mode === 'admin' && !body.default_member_permissions) {
      body.default_member_permissions = ADMIN_PERMISSION;
    }
    list.push(body);
    if (kind === 'slash') slash += 1;
    else context += 1;
  }
  return { commands: list, slash, context };
}

/** 제어판에 보여줄 목록 */
function list() {
  return definitions()
    .map(({ kind, json, key }) => ({
      key,
      name: json.name,
      kind: kind === 'slash' ? '명령어' : json.type === ApplicationCommandType.User ? '사람 우클릭' : '메시지 우클릭',
      description: json.description || '',
      // 원래부터 권한이 필요한 명령어는 "모두에게" 열 수 없다 (실행 코드가 그 권한을 믿고 있다)
      restricted: Boolean(json.default_member_permissions),
      mode: modeOf(key),
    }))
    // 슬래시 명령어 먼저, 그다음 우클릭 메뉴
    .sort((a, b) => (a.kind === '명령어' ? 0 : 1) - (b.kind === '명령어' ? 0 : 1) || a.name.localeCompare(b.name, 'ko'));
}

/**
 * 실행해도 되는지. 막아야 하면 사용자에게 보여줄 말을, 괜찮으면 null.
 * botadmin 은 순환 참조를 피하려고 여기서 불러온다.
 */
async function check(interaction) {
  const key = keyOf(interaction.commandType, interaction.commandName);
  const mode = modeOf(key);
  if (mode === 'on') return null;
  if (mode === 'off') return '지금은 꺼져 있는 명령어입니다.';

  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return null;
  const botadmin = require('./features/botadmin');
  if (await botadmin.isAllowed(interaction.client, interaction.user.id)) return null;
  return '운영자만 쓸 수 있는 명령어입니다.';
}

// ── 디스코드에 다시 등록 ─────────────────────────────────────
// 제어판에서 여러 개를 연달아 바꾸는 일이 많다. 누를 때마다 등록하면
// 디스코드 제한에 걸리므로, 마지막으로 바꾼 뒤 잠깐 기다렸다가 한 번에 등록한다.
const APPLY_DELAY_MS = 3000;
// deploy-commands.js 와 같은 기준: 서버가 이보다 많으면 전역으로 등록한다
const GUILD_LIMIT = 20;

let timer = null;
let lastApply = { at: null, ok: null, message: '' };

async function apply(client) {
  const { commands } = build();
  try {
    const guilds = [...client.guilds.cache.values()];
    if (guilds.length > GUILD_LIMIT || guilds.length === 0) {
      await client.application.commands.set(commands);
    } else {
      for (const guild of guilds) await guild.commands.set(commands);
    }
    lastApply = { at: Date.now(), ok: true, message: `${commands.length}개 등록` };
    console.log(`[명령어 공개] 디스코드에 다시 등록했습니다 (${commands.length}개)`);
  } catch (err) {
    lastApply = { at: Date.now(), ok: false, message: err.message };
    console.error(`[명령어 공개] 등록 실패 — ${err.message}`);
  }
}

function scheduleApply(client) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    apply(client);
  }, APPLY_DELAY_MS);
}

function status() {
  return { pending: Boolean(timer), last: lastApply };
}

module.exports = { FILE, MODES, keyOf, modeOf, set, build, list, check, scheduleApply, status };
