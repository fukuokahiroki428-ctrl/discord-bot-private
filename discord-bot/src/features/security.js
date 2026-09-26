// 보안 (솔이처럼).
//
//   레이드 방어   — 짧은 시간에 사람이 우르르 들어오면 "레이드 모드" 를 켜고 이후 들어오는 사람을 막는다
//   새 계정 거르기 — 만든 지 며칠 안 된 계정(부계정·테러용)은 들어오자마자 내보내거나 격리한다
//   링크 막기     — 다른 서버 초대 링크, 디스코드·스팀을 흉내 낸 피싱 주소(선택: 모든 링크)
//   테러 방지     — 한 사람이 채널·역할을 몇 초 만에 여러 개 지우거나 사람을 줄줄이 밴하면
//                   그 사람의 권한 역할을 빼앗고(봇이면 내보낸다) 관리자에게 알린다
//   인증         — 버튼을 누르고 간단한 문제를 풀어야 역할을 받는다 (봇 가입 막기)
//
// 서버 주인·신뢰 목록·봇 자신은 어떤 검사에서도 뺀다.
const { AuditLogEvent, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const kv = require('./guild-kv');

const FEATURE = 'security';
const DEFAULTS = {
  alertChannel: null,
  trusted: [],
  raid: { on: false, joins: 8, seconds: 10, action: 'kick', until: 0 },
  newAcc: { on: false, days: 3, action: 'kick' },
  links: { on: false, invites: true, phishing: true, all: false, timeoutMin: 0 },
  nuke: { on: false, limit: 3, seconds: 15 },
  verify: { roleId: null },
};

function get(guildId) {
  return kv.get(guildId, FEATURE, DEFAULTS);
}
function save(guildId, patch) {
  return kv.set(guildId, FEATURE, patch, DEFAULTS);
}

function exempt(guild, userId) {
  if (!userId || userId === guild.ownerId || userId === guild.client.user.id) return true;
  return get(guild.id).trusted.includes(userId);
}

async function alert(guild, title, lines, color = 0xf23f43) {
  const cfg = get(guild.id);
  const channel = cfg.alertChannel ? guild.channels.cache.get(cfg.alertChannel) : null;
  console.warn(`[보안] ${guild.name} — ${title}: ${lines.filter(Boolean).join(' / ')}`);
  if (!channel?.isTextBased()) return;
  await channel
    .send({ embeds: [new EmbedBuilder().setColor(color).setTitle(`🛡️ ${title}`).setDescription(lines.filter(Boolean).join('\n')).setTimestamp()] })
    .catch(() => {});
}

// ── 들어올 때: 레이드 · 새 계정 ─────────────────────────────
const joins = new Map(); // guildId -> [시각...]

async function punish(member, action, reason) {
  const me = member.guild.members.me;
  try {
    if (action === 'timeout' && me.permissions.has(PermissionFlagsBits.ModerateMembers) && member.moderatable) {
      await member.timeout(24 * 3600_000, reason);
      return '24시간 격리(타임아웃)';
    }
    if (me.permissions.has(PermissionFlagsBits.KickMembers) && member.kickable) {
      await member.send(`**${member.guild.name}** 에서 자동으로 내보내졌습니다: ${reason}`).catch(() => {});
      await member.kick(reason);
      return '내보냄';
    }
  } catch (err) {
    return `처리 실패 (${err.message})`;
  }
  return '봇 권한이 없어 처리하지 못함';
}

/** 사람이 들어왔을 때. 막았으면 true (환영 인사 등을 건너뛰게). */
async function onJoin(member) {
  if (member.user.bot) return false;
  const guild = member.guild;
  const cfg = get(guild.id);
  const now = Date.now();

  if (cfg.raid.on) {
    const list = (joins.get(guild.id) ?? []).filter((t) => now - t < cfg.raid.seconds * 1000);
    list.push(now);
    joins.set(guild.id, list);
    if (list.length >= cfg.raid.joins && cfg.raid.until < now) {
      const until = now + 10 * 60_000;
      save(guild.id, { raid: { ...cfg.raid, until } });
      await alert(guild, '레이드 감지 — 레이드 모드 켜짐', [
        `${cfg.raid.seconds}초 사이 ${list.length}명이 들어왔습니다.`,
        `<t:${Math.floor(until / 1000)}:R> 까지 새로 들어오는 사람을 자동으로 ${cfg.raid.action === 'timeout' ? '격리합니다' : '내보냅니다'}.`,
        '끝내려면 `/보안 레이드해제`',
      ]);
    }
    if (get(guild.id).raid.until > now) {
      const done = await punish(member, cfg.raid.action, '레이드 모드 중 입장');
      await alert(guild, '레이드 모드: 입장 차단', [`${member.user.tag ?? member.user.username} (${member.id}) — ${done}`], 0xf0b232);
      return true;
    }
  }

  if (cfg.newAcc.on) {
    const days = (now - member.user.createdTimestamp) / 86_400_000;
    if (days < cfg.newAcc.days) {
      const done = await punish(member, cfg.newAcc.action, `만든 지 ${cfg.newAcc.days}일이 안 된 계정`);
      await alert(guild, '새 계정 차단', [`${member.user.username} (${member.id}) — 만든 지 ${days.toFixed(1)}일 — ${done}`], 0xf0b232);
      return true;
    }
  }
  return false;
}

// ── 링크 ─────────────────────────────────────────────────
const INVITE = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg|discord\.me)\/([\w-]+)/i;
const URL_RE = /https?:\/\/([^\s/<>"']+)[^\s<>"']*/gi;
const OFFICIAL = /(^|\.)(discord\.com|discord\.gg|discordapp\.com|discordapp\.net|discord\.media|discordstatus\.com|steamcommunity\.com|steampowered\.com|steamstatic\.com|discord\.js\.org|discordjs\.guide|discord\.dev|discord\.new|discord\.co|discordmerch\.com|dis\.gd)$/i;
// 디스코드·스팀·니트로를 흉내 낸 주소
const LOOKALIKE = /(d[il1|][s5][ck][o0][rl][dcl]{1,2}|dlscord|discorcl|dicsord|disocrd|diskord|discrod|discordn|discorb|nitro-?(gift|free|drop)|free-?nitro|steamcomm?un[i1l]t[yi]|stearncommunity|steamcommunlty|steancommunity|steampowerd|csgo-?skins?|gift-?nitro)/i;

const inviteCache = new Map(); // code -> guildId | null

async function inviteGuild(client, code) {
  if (inviteCache.has(code)) return inviteCache.get(code);
  const inv = await client.fetchInvite(code).catch(() => null);
  const id = inv?.guild?.id ?? null;
  inviteCache.set(code, id);
  if (inviteCache.size > 500) inviteCache.delete(inviteCache.keys().next().value);
  return id;
}

/** 막을 링크가 있으면 이유를, 없으면 null */
async function badLink(message, cfg) {
  const text = message.content;
  const hosts = [...text.matchAll(URL_RE)].map((m) => m[1].toLowerCase().replace(/:\d+$/, ''));
  if (cfg.links.phishing) {
    if (hosts.some((h) => !OFFICIAL.test(h) && LOOKALIKE.test(h))) return '피싱 의심 주소';
    if (/nitro|니트로/i.test(text) && /(free|무료|공짜|gift|선물)/i.test(text) && hosts.some((h) => !OFFICIAL.test(h))) return '니트로 사기 의심';
  }
  if (cfg.links.invites) {
    const m = INVITE.exec(text);
    if (m && (await inviteGuild(message.client, m[1])) !== message.guild.id) return '다른 서버 초대 링크';
  }
  if (cfg.links.all && hosts.length) return '링크 금지 채널 설정';
  return null;
}

/** 채팅 한 줄. 지웠으면 true. */
async function onMessage(message) {
  if (!message.guild || message.author.bot || !message.content) return false;
  const cfg = get(message.guild.id);
  if (!cfg.links.on) return false;
  if (exempt(message.guild, message.author.id)) return false;
  if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return false;

  const why = await badLink(message, cfg);
  if (!why) return false;
  await message.delete().catch(() => {});
  const warn = await message.channel.send({ content: `🛡️ ${message.author} 님, 이 링크는 올릴 수 없습니다 (${why}).`, allowedMentions: { users: [message.author.id] } }).catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000).unref?.();
  let extra = '';
  if (cfg.links.timeoutMin > 0 && message.member?.moderatable) {
    await message.member.timeout(cfg.links.timeoutMin * 60_000, `보안: ${why}`).catch(() => {});
    extra = ` · ${cfg.links.timeoutMin}분 뮤트`;
  }
  await alert(message.guild, '링크 차단', [`${message.author} (${message.author.id}) · <#${message.channel.id}> · ${why}${extra}`, `\`\`\`${message.content.slice(0, 500).replace(/```/g, "'''")}\`\`\``], 0xf0b232);
  return true;
}

// ── 테러 방지 (감사 로그) ──────────────────────────────────
const WATCHED = {
  [AuditLogEvent.ChannelDelete]: '채널 삭제',
  [AuditLogEvent.RoleDelete]: '역할 삭제',
  [AuditLogEvent.MemberBanAdd]: '밴',
  [AuditLogEvent.MemberKick]: '추방',
  [AuditLogEvent.WebhookCreate]: '웹후크 생성',
  [AuditLogEvent.ChannelCreate]: '채널 생성',
};
const actions = new Map(); // guildId:userId -> [시각...]
const handled = new Map(); // guildId:userId -> 처리한 시각 (한 번만)

async function onAudit(entry, guild) {
  const label = WATCHED[entry.action];
  if (!label) return;
  const cfg = get(guild.id);
  if (!cfg.nuke.on || exempt(guild, entry.executorId)) return;

  const key = `${guild.id}:${entry.executorId}`;
  const now = Date.now();
  // 채널 생성은 흔하므로 두 배까지 봐준다
  const weight = entry.action === AuditLogEvent.ChannelCreate ? 0.5 : 1;
  const list = (actions.get(key) ?? []).filter((x) => now - x.t < cfg.nuke.seconds * 1000);
  list.push({ t: now, w: weight, label });
  actions.set(key, list);
  const score = list.reduce((a, x) => a + x.w, 0);
  if (score < cfg.nuke.limit || now - (handled.get(key) ?? 0) < 60_000) return;
  handled.set(key, now);

  const member = await guild.members.fetch(entry.executorId).catch(() => null);
  const me = guild.members.me;
  let done = '처리하지 못함 (봇보다 높은 사람이거나 권한 없음)';
  if (member) {
    if (member.user.bot && member.kickable) {
      await member.kick('보안: 테러 의심 행동').then(() => { done = '봇을 내보냄'; }).catch(() => {});
    } else if (me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      const dangerous = member.roles.cache.filter(
        (r) => r.id !== guild.id && !r.managed && me.roles.highest.comparePositionTo(r) > 0 &&
          r.permissions.any([PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers, PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageGuild]),
      );
      if (dangerous.size) {
        await member.roles.remove([...dangerous.values()], '보안: 테러 의심 행동').then(() => { done = `권한 역할 ${dangerous.size}개를 뺏음 (${dangerous.map((r) => r.name).join(', ')})`; }).catch(() => {});
      }
    }
  }
  const counts = {};
  for (const x of list) counts[x.label] = (counts[x.label] ?? 0) + 1;
  await alert(guild, '테러 의심 — 자동 조치', [
    `<@${entry.executorId}> (${entry.executorId}) 이(가) ${cfg.nuke.seconds}초 사이: ${Object.entries(counts).map(([k, v]) => `${k} ${v}회`).join(', ')}`,
    `조치: ${done}`,
    '실수라면 `/보안 신뢰` 로 그 사람을 신뢰 목록에 넣으세요.',
  ]);
}

// ── 인증 ─────────────────────────────────────────────────
function question() {
  const a = 2 + Math.floor(Math.random() * 8);
  const b = 2 + Math.floor(Math.random() * 8);
  return Math.random() < 0.5 ? { text: `${a} + ${b}`, answer: a + b } : { text: `${a} × ${b}`, answer: a * b };
}

module.exports = { DEFAULTS, get, save, exempt, alert, onJoin, onMessage, onAudit, badLink, question, LOOKALIKE, OFFICIAL, INVITE };
