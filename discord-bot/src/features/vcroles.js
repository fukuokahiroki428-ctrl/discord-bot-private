// 음성 역할 (VC Roles 처럼).
// 음성 채널에 들어가 있는 동안만 역할을 준다. 음성 채팅 전용 글 채널을 열어 줄 때 쓴다.
// channelId 가 null 이면 "아무 음성 채널이나".
const { PermissionFlagsBits } = require('discord.js');
const kv = require('./guild-kv');

const FEATURE = 'vcroles';
const DEFAULTS = { links: [] };

function get(guildId) {
  return kv.get(guildId, FEATURE, DEFAULTS);
}

function link(guildId, roleId, channelId) {
  const links = get(guildId).links.filter((l) => !(l.roleId === roleId && l.channelId === channelId));
  links.push({ roleId, channelId: channelId ?? null });
  kv.set(guildId, FEATURE, { links }, DEFAULTS);
}

function unlink(guildId, roleId) {
  const before = get(guildId).links;
  const links = before.filter((l) => l.roleId !== roleId);
  kv.set(guildId, FEATURE, { links }, DEFAULTS);
  return before.length - links.length;
}

function rolesFor(links, channelId) {
  if (!channelId) return new Set();
  return new Set(links.filter((l) => l.channelId === null || l.channelId === channelId).map((l) => l.roleId));
}

async function onVoice(before, after) {
  const member = after.member ?? before.member;
  const guild = member?.guild;
  if (!guild || member.user.bot || before.channelId === after.channelId) return;
  const { links } = get(guild.id);
  if (!links.length) return;
  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return;

  const had = rolesFor(links, before.channelId);
  const want = rolesFor(links, after.channelId);
  const usable = (id) => {
    const role = guild.roles.cache.get(id);
    return role && !role.managed && me.roles.highest.comparePositionTo(role) > 0 ? role : null;
  };
  const add = [...want].filter((id) => !member.roles.cache.has(id)).map(usable).filter(Boolean);
  const remove = [...had].filter((id) => !want.has(id) && member.roles.cache.has(id)).map(usable).filter(Boolean);
  if (add.length) await member.roles.add(add, '음성 역할').catch((e) => console.warn(`[음성역할] ${e.message}`));
  if (remove.length) await member.roles.remove(remove, '음성 역할').catch((e) => console.warn(`[음성역할] ${e.message}`));
}

module.exports = { get, link, unlink, onVoice };
