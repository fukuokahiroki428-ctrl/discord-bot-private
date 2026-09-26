const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const library = require('../features/library');
const musicPlay = require('../features/music-play');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('재생')
    .setDescription('노래를 틉니다. 제목만 쳐도 유튜브에서 찾아 틉니다. 링크·재생목록도 됩니다.')
    .addStringOption((o) =>
      o
        .setName('노래')
        .setDescription('노래 제목을 다 치고 Enter (유튜브에서 찾음). 링크·재생목록, music 폴더 곡(자동완성)도 됨')
        .setRequired(true)
        .setAutocomplete(true),
    ),

  /** music 폴더의 파일을 자동완성으로 보여준다. (유튜브는 치고 Enter — 자동완성은 3초 안에 답해야 해서) */
  async autocomplete(interaction) {
    const typed = interaction.options.getFocused();
    const hits = library.search(typed, 24);
    // "유튜브에서 찾기" 항목은 넣지 않는다. 자동완성 목록은 치는 도중의 글자로 만들어져서,
    // 그걸 고르면 덜 친 제목("아이유 좋")으로 찾아 엉뚱한 곡이 나왔다. 유튜브는 다 치고 Enter.
    const choices = hits.map((track) => ({
      name: `📁 ${track.folder ? `${track.folder}/` : ''}${track.title}`.slice(0, 100),
      value: track.id,
    }));
    await interaction.respond(choices.slice(0, 25));
  },

  async execute(interaction) {
    const query = interaction.options.getString('노래');
    try {
      musicPlay.voiceChannelFor(interaction.guild, interaction.member);
    } catch (err) {
      return interaction.reply({ content: err.message, flags: MessageFlags.Ephemeral });
    }

    // 찾기·연결에 시간이 걸리므로 먼저 응답을 미뤄둔다 (3초 제한 회피)
    await interaction.deferReply();
    try {
      const r = await musicPlay.request({
        guild: interaction.guild,
        member: interaction.member,
        textChannel: interaction.channel,
        user: interaction.user,
        query,
        onStatus: (text) => interaction.editReply(text).catch(() => {}),
      });
      return interaction.editReply(
        r.playlist
          ? `📜 재생목록 **${r.playlist.title}** 에서 ${r.added}곡을 대기열에 넣었습니다.`
          : `✅ 대기열에 넣었습니다: **${r.track.title}** \`${r.track.duration}\``,
      );
    } catch (err) {
      if (!err.user) console.error(`[음악] /재생 실패 (${query})`, err);
      return interaction.editReply(err.user ? err.message : `재생에 실패했습니다: ${String(err.message).slice(0, 300)}`);
    }
  },
};
