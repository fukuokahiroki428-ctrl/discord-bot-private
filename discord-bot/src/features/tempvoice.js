// 임시 음성채널 (Join to Create).
// 정해둔 "허브" 채널에 들어가면 본인 전용 채널이 생기고, 그 채널로 옮겨준다.
// 아무도 없어지면 채널이 사라진다.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS tempvoice_config (
    guild_id    TEXT PRIMARY KEY,
    hub_id      TEXT NOT NULL,
    category_id TEXT,
    name_format TEXT NOT NULL DEFAULT '{이름} 의 방',
    user_limit  INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS tempvoice_rooms (
    channel_id TEXT PRIMARY KEY,
    guild_id   TEXT NOT NULL,
    owner_id   TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

function getConfig(guildId) {
  return db.prepare('SELECT * FROM tempvoice_config WHERE guild_id = ?').get(guildId) ?? null;
}

function setConfig(guildId, hubId, categoryId, nameFormat, userLimit) {
  db.prepare(
    'INSERT INTO tempvoice_config (guild_id, hub_id, category_id, name_format, user_limit) ' +
      'VALUES (?, ?, ?, ?, ?) ON CONFLICT(guild_id) DO UPDATE SET ' +
      'hub_id = excluded.hub_id, category_id = excluded.category_id, ' +
      'name_format = excluded.name_format, user_limit = excluded.user_limit',
  ).run(guildId, hubId, categoryId ?? null, nameFormat ?? '{이름} 의 방', userLimit ?? 0);
}

function clearConfig(guildId) {
  return db.prepare('DELETE FROM tempvoice_config WHERE guild_id = ?').run(guildId).changes > 0;
}

function isRoom(channelId) {
  return db.prepare('SELECT * FROM tempvoice_rooms WHERE channel_id = ?').get(channelId) ?? null;
}

function rooms(guildId) {
  return db.prepare('SELECT * FROM tempvoice_rooms WHERE guild_id = ?').all(guildId);
}

function addRoom(channelId, guildId, ownerId) {
  db.prepare(
    'INSERT OR REPLACE INTO tempvoice_rooms (channel_id, guild_id, owner_id, created_at) VALUES (?, ?, ?, ?)',
  ).run(channelId, guildId, ownerId, Date.now());
}

function dropRoom(channelId) {
  db.prepare('DELETE FROM tempvoice_rooms WHERE channel_id = ?').run(channelId);
}

/** 허브에 들어온 사람에게 방을 만들어 옮긴다. */
async function createRoom(member, config) {
  const guild = member.guild;
  const me = guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) return null;

  const name = config.name_format
    .replaceAll('{이름}', member.displayName)
    .replaceAll('{유저}', member.user.username)
    .slice(0, 100);

  const channel = await guild.channels
    .create({
      name,
      type: ChannelType.GuildVoice,
      parent: config.category_id ?? guild.channels.cache.get(config.hub_id)?.parentId ?? null,
      userLimit: config.user_limit || undefined,
      permissionOverwrites: [
        {
          // 만든 사람에게 자기 방을 다룰 권한을 준다
          id: member.id,
          allow: [
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.MoveMembers,
            PermissionFlagsBits.MuteMembers,
          ],
        },
      ],
      reason: `임시 음성채널 (${member.user.tag})`,
    })
    .catch(() => null);

  if (!channel) return null;

  addRoom(channel.id, guild.id, member.id);
  await member.voice.setChannel(channel).catch(async () => {
    // 옮기지 못했으면 빈 방만 남으므로 곧바로 치운다
    await channel.delete('옮기기 실패').catch(() => {});
    dropRoom(channel.id);
  });

  return channel;
}

/** 빈 임시방을 지운다. */
async function cleanupRoom(channel) {
  if (!channel || !isRoom(channel.id)) return false;
  if (channel.members.size > 0) return false;
  await channel.delete('임시 음성채널 비어서 정리').catch(() => {});
  dropRoom(channel.id);
  return true;
}

/**
 * 봇이 꺼져 있는 동안 비워진 방을 치운다.
 * 이걸 안 하면 재시작할 때마다 빈 방이 쌓인다.
 */
async function sweep(client) {
  const all = db.prepare('SELECT * FROM tempvoice_rooms').all();
  let removed = 0;
  for (const row of all) {
    const guild = client.guilds.cache.get(row.guild_id);
    const channel = guild?.channels.cache.get(row.channel_id);
    if (!channel) {
      dropRoom(row.channel_id); // 이미 지워진 채널
      removed += 1;
      continue;
    }
    if (channel.members.size === 0) {
      await channel.delete('임시 음성채널 정리').catch(() => {});
      dropRoom(row.channel_id);
      removed += 1;
    }
  }
  if (removed > 0) console.log(`   임시음성: 빈 방 ${removed}개 정리`);
}

module.exports = {
  getConfig,
  setConfig,
  clearConfig,
  isRoom,
  rooms,
  createRoom,
  cleanupRoom,
  sweep,
};
