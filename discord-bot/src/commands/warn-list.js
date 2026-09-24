const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const warnings = require('../features/warnings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('경고목록')
    .setDescription('경고 기록을 봅니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('대상').setDescription('비우면 경고 많은 사람 순위'))
    .addBooleanOption((o) =>
      o.setName('취소된것도').setDescription('취소된 경고까지 볼지 (기본: 아니오)'),
    ),

  async execute(interaction) {
    const user = interaction.options.getUser('대상');
    const includeInactive = interaction.options.getBoolean('취소된것도') ?? false;

    // 대상이 없으면 서버 전체 순위
    if (!user) {
      const rows = warnings.topOffenders(interaction.guild.id, 15);
      if (rows.length === 0) {
        return interaction.reply({
          content: '아직 경고 기록이 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      const embed = new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle('[주의] 경고 누적 현황')
        .setDescription(
          rows.map((r, i) => `**${i + 1}.** <@${r.user_id}> — ${r.n}회`).join('\n'),
        )
        .setFooter({ text: '/경고목록 대상:<사람> 으로 개인 기록을 볼 수 있습니다' });
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const rows = warnings.list(interaction.guild.id, user.id, includeInactive);
    if (rows.length === 0) {
      return interaction.reply({
        content: `${user.tag} 님은 경고 기록이 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const active = rows.filter((r) => r.active).length;

    const lines = rows.slice(0, 20).map((row) => {
      const when = `<t:${Math.floor(row.created_at / 1000)}:D>`;
      const state = row.active ? '' : ' ~~(취소됨)~~';
      return `**#${row.id}**${state} — ${row.reason || '(사유 없음)'}\n　${when} · 처리: <@${row.mod_id}>`;
    });

    const embed = new EmbedBuilder()
      .setColor(active > 0 ? 0xed4245 : 0x99aab5)
      .setAuthor({ name: `${user.tag} 의 경고 기록`, iconURL: user.displayAvatarURL({ size: 128 }) })
      .setDescription(lines.join('\n\n'))
      .setFooter({
        text:
          `유효 경고 ${active}회` +
          (rows.length > active ? ` · 취소됨 ${rows.length - active}회` : '') +
          (rows.length > 20 ? ' · 최근 20건만 표시' : ''),
      });

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
