const { SlashCommandBuilder, TextDisplayBuilder, MessageFlags } = require('discord.js');
const ytdlp = require('../features/ytdlp');
const fmt = require('../features/music-format');
const views = require('../features/music-views');
const ui = require('../features/music-ui');
const musicPlay = require('../features/music-play');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('검색')
    .setDescription('유튜브에서 노래를 찾아 5곡 중에 골라 재생해요.')
    .addStringOption((o) => o.setName('제목').setDescription('노래 제목·가수').setRequired(true).setMaxLength(200)),

  async execute(interaction) {
    const blocked = musicPlay.textChannelAllowed(interaction.guild, interaction.channelId);
    if (blocked) return interaction.reply(views.V2(views.errorView(blocked), { ephemeral: true }));

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const edit = (c) => interaction.editReply(views.V2(c));
    let results;
    try {
      results = await ytdlp.search(interaction.options.getString('제목'), 5);
    } catch (err) {
      return edit(views.errorView(`❌ 유튜브에서 찾지 못했어요: ${err.message}`));
    }
    if (!results.length) return edit(views.errorView('🔍 검색 결과가 없어요.'));

    const list = results
      .map((r, i) => `\`\`#${i + 1}\`\` ${fmt.formatTrack(fmt.asTrack(r), { withMarkdownURL: true })}\n-# ${r.uploader}`)
      .join('\n');
    const c = fmt
      .createContainer()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### 🔍 검색 결과\n${list}`))
      .addActionRowComponents(ui.searchMenu(results));
    return edit(c);
  },
};
