const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const lv = require('../features/leveling');


module.exports = {
  data: new SlashCommandBuilder()
    .setName('레벨랭킹')
    .setDescription('서버 경험치 순위를 봅니다.')
    .addIntegerOption((o) =>
      o.setName('인원').setDescription('몇 명까지 (기본 10명)').setMinValue(3).setMaxValue(25),
    ),

  async execute(interaction) {
    const config = lv.getConfig(interaction.guild.id);
    if (!config.enabled) {
      return interaction.reply('레벨 기능이 꺼져 있습니다. `/레벨설정 켜기`로 켜주세요.');
    }

    const limit = interaction.options.getInteger('인원') ?? 10;
    const rows = lv.topUsers(interaction.guild.id, limit);

    if (rows.length === 0) {
      return interaction.reply('아직 경험치를 쌓은 사람이 없습니다.');
    }

    await interaction.deferReply();

    const lines = rows.map((row, i) => {
      const medal = `**${i + 1}위**`;
      return `${medal} <@${row.user_id}> — 레벨 **${row.level}** (${row.xp.toLocaleString()} XP · 메시지 ${row.messages.toLocaleString()})`;
    });

    const myRank = lv.getRank(interaction.guild.id, interaction.user.id);
    const myStats = lv.getStats(interaction.guild.id, interaction.user.id);

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle(`${interaction.guild.name} 레벨 랭킹`)
      .setDescription(lines.join('\n'))
      .setFooter({
        text: myRank
          ? `내 순위: ${myRank}위 (레벨 ${myStats.level})`
          : '아직 경험치가 없습니다 — 채팅하면 쌓입니다',
      });

    return interaction.editReply({ embeds: [embed] });
  },
};
