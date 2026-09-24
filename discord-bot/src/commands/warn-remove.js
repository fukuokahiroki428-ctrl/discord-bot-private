const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');
const warnings = require('../features/warnings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('경고취소')
    .setDescription('경고를 무효 처리합니다. (기록은 남습니다)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
    .addStringOption((o) =>
      o
        .setName('경고번호')
        .setDescription('취소할 경고 번호 (비우면 전부)')
        .setAutocomplete(true),
    )
    .addStringOption((o) => o.setName('사유').setDescription('취소 사유')),

  /** 그 사람의 유효 경고를 자동완성으로 보여준다. */
  async autocomplete(interaction) {
    const user = interaction.options.getUser('대상');
    if (!user) return interaction.respond([]);

    const rows = warnings.list(interaction.guild.id, user.id).slice(0, 25);
    await interaction.respond(
      rows.map((row) => ({
        name: `#${row.id} — ${(row.reason || '사유 없음').slice(0, 80)}`.slice(0, 100),
        value: String(row.id),
      })),
    );
  },

  async execute(interaction) {
    const user = interaction.options.getUser('대상');
    const raw = interaction.options.getString('경고번호');
    const reason = interaction.options.getString('사유') ?? '';

    await interaction.deferReply();

    // 번호를 안 주면 전부 취소
    if (!raw) {
      const removed = warnings.revokeAll(interaction.guild.id, user.id);
      if (removed === 0) {
        return interaction.editReply(`${user.tag} 님은 유효한 경고가 없습니다.`);
      }
      await mod.log(interaction, {
        action: `경고 전체 취소 (${removed}건)`,
        target: user,
        reason,
        color: 0x57f287,
      });
      return interaction.editReply(`**${user.tag}** 님의 경고 ${removed}건을 모두 취소했습니다.`);
    }

    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      return interaction.editReply('경고 번호가 올바르지 않습니다. 자동완성에서 골라주세요.');
    }

    if (!warnings.revoke(interaction.guild.id, id)) {
      return interaction.editReply(
        `경고 #${id} 을 찾을 수 없거나 이미 취소되었습니다.`,
      );
    }

    const left = warnings.count(interaction.guild.id, user.id);
    await mod.log(interaction, {
      action: `경고 취소 (#${id})`,
      target: user,
      reason,
      extra: `남은 유효 경고 ${left}회`,
      color: 0x57f287,
    });

    return interaction.editReply(
      `경고 **#${id}** 을 취소했습니다. **${user.tag}** 님의 남은 경고는 ${left}회입니다.`,
    );
  },
};
