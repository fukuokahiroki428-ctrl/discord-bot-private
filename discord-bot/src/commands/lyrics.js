const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const music = require('../features/music');

// 가사는 LRCLIB(lrclib.net) 에서 찾는다. 가입·키 없이 쓰는 공개 가사 모음이다.
async function search(query) {
  const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
    headers: { 'user-agent': 'discord-bot (lyrics lookup)' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`가사 사이트가 답하지 않습니다 (${res.status})`);
  const list = await res.json();
  return list.find((x) => x.plainLyrics) ?? null;
}

/** 곡 제목에서 (Official Video), [MV] 같은 군더더기를 뗀다 */
function tidy(title) {
  return String(title)
    .replace(/\[[^\]]*\]|\([^)]*(official|video|audio|lyric|mv|m\/v|ver\.?|live|4k|hd)[^)]*\)/gi, '')
    .replace(/official\s*(music\s*)?video|lyrics?|\bmv\b|가사|뮤비/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('가사')
    .setDescription('노래 가사를 찾습니다. 비우면 지금 나오는 곡.')
    .addStringOption((o) => o.setName('곡').setDescription('곡 이름 (가수 이름을 같이 쓰면 더 정확합니다)')),

  async execute(interaction) {
    const current = music.getQueue(interaction.guild.id)?.currentTrack;
    const query = interaction.options.getString('곡') ?? (current ? tidy(`${current.author ?? ''} ${current.title}`) : null);
    if (!query) return interaction.reply({ content: '찾을 곡 이름을 넣어 주세요. (지금 나오는 곡도 없습니다)', flags: MessageFlags.Ephemeral });

    await interaction.deferReply();
    const hit = await search(query);
    if (!hit) return interaction.editReply(`**${query}** 의 가사를 찾지 못했습니다. 곡 이름이나 가수를 바꿔 보세요.`);

    const text = hit.plainLyrics.trim();
    const title = `${hit.artistName} — ${hit.trackName}`;
    if (text.length <= 4000) {
      const embed = new EmbedBuilder().setColor(0x5865f2).setTitle(title.slice(0, 256)).setDescription(text).setFooter({ text: '가사: LRCLIB' });
      return interaction.editReply({ embeds: [embed] });
    }
    return interaction.editReply({
      content: `**${title}** 가사가 길어서 파일로 드립니다.`,
      files: [new AttachmentBuilder(Buffer.from(`${title}\n\n${text}`, 'utf8'), { name: 'lyrics.txt' })],
    });
  },
};
