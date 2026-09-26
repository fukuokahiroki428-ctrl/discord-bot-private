const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const ytdlp = require('../features/ytdlp');
const ui = require('../features/music-ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('검색')
    .setDescription('유튜브에서 노래를 찾아 5곡 중에 골라 틉니다.')
    .addStringOption((o) => o.setName('제목').setDescription('노래 제목·가수').setRequired(true).setMaxLength(200)),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let results;
    try {
      results = await ytdlp.search(interaction.options.getString('제목'), 5);
    } catch (err) {
      return interaction.editReply(`유튜브에서 찾지 못했습니다: ${err.message}`);
    }
    if (!results.length) return interaction.editReply('검색 결과가 없습니다.');
    return interaction.editReply({
      content: results.map((r, i) => `**${i + 1}.** ${r.title} — ${r.uploader} \`${r.live ? '실시간' : ui.fmtMs(r.seconds * 1000)}\``).join('\n'),
      components: [ui.searchMenu(results)],
    });
  },
};
