const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const lv = require('../features/leveling');

/** 진행률 막대 */
function bar(current, needed, width = 20) {
  const ratio = needed === 0 ? 1 : Math.min(1, current / needed);
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('레벨')
    .setDescription('내 레벨과 경험치를 봅니다.')
    .addUserOption((o) => o.setName('대상').setDescription('비우면 나 자신')),

  async execute(interaction) {
    const user = interaction.options.getUser('대상') ?? interaction.user;
    const config = lv.getConfig(interaction.guild.id);

    if (!config.enabled) {
      return interaction.reply(
        '레벨 기능이 꺼져 있습니다. 관리자가 `/레벨설정 켜기`로 켤 수 있습니다.',
      );
    }

    const stats = lv.getStats(interaction.guild.id, user.id);
    if (stats.xp === 0) {
      return interaction.reply(
        `${user.id === interaction.user.id ? '아직' : `${user.tag} 님은 아직`} 경험치가 없습니다. 채팅을 하면 쌓입니다.`,
      );
    }

    const rank = lv.getRank(interaction.guild.id, user.id);
    const base = lv.xpForLevel(stats.level);
    const next = lv.xpForLevel(stats.level + 1);
    const have = stats.xp - base;
    const need = next - base;

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor(member?.displayColor || 0x5865f2)
      .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL({ size: 128 }) })
      .setDescription(
        `**레벨 ${stats.level}**  ·  서버 ${rank}위\n\n` +
          `\`${bar(have, need)}\`\n` +
          `${have.toLocaleString()} / ${need.toLocaleString()} XP  (다음 레벨까지 ${(need - have).toLocaleString()})`,
      )
      .addFields(
        { name: '누적 경험치', value: `${stats.xp.toLocaleString()} XP`, inline: true },
        { name: '보낸 메시지', value: `${stats.messages.toLocaleString()}개`, inline: true },
      );

    return interaction.reply({ embeds: [embed] });
  },
};
