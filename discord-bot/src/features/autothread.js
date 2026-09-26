// 자동 스레드 (EasyThreads 처럼).
// 정해 둔 채널에 글이 올라오면 그 글마다 스레드를 열어, 대화가 채널을 덮지 않게 한다.
const { ChannelType, MessageType, PermissionFlagsBits } = require('discord.js');
const kv = require('./guild-kv');

const FEATURE = 'autothread';
const DEFAULTS = { channels: {} };
const ARCHIVE = { '1시간': 60, '1일': 1440, '3일': 4320, '1주': 10080 };

function get(guildId) {
  return kv.get(guildId, FEATURE, DEFAULTS);
}

function setChannel(guildId, channelId, opts) {
  const cfg = get(guildId);
  if (opts) cfg.channels[channelId] = opts;
  else delete cfg.channels[channelId];
  kv.set(guildId, FEATURE, { channels: cfg.channels }, DEFAULTS);
}

function render(template, message) {
  const text = message.content.replace(/<a?:(\w+):\d+>/g, ':$1:').replace(/\s+/g, ' ').trim();
  const name = String(template || '{작성자}님의 글')
    .replaceAll('{작성자}', message.member?.displayName ?? message.author.username)
    .replaceAll('{내용}', text.slice(0, 50) || '첨부 파일')
    .replaceAll('{날짜}', new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }));
  return name.slice(0, 100) || '스레드';
}

async function onMessage(message) {
  if (!message.guild) return;
  const opts = get(message.guild.id).channels[message.channel.id];
  if (!opts) return;
  if (message.author.bot && !opts.bots) return;
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(message.channel.type)) return;
  if (![MessageType.Default, MessageType.Reply].includes(message.type) || message.hasThread) return;
  const perms = message.channel.permissionsFor(message.guild.members.me);
  if (!perms?.has(PermissionFlagsBits.CreatePublicThreads)) return;
  await message
    .startThread({ name: render(opts.name, message), autoArchiveDuration: opts.archive ?? 1440 })
    .catch((err) => console.warn(`[자동스레드] ${message.channel.name}: ${err.message}`));
}

module.exports = { ARCHIVE, get, setChannel, onMessage, render };
