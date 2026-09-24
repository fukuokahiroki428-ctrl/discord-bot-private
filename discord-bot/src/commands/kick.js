const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('추방')
    .setDescription('멤버를 서버에서 내보냅니다. (다시 들어올 수 있습니다)')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName('대상').setDescription('내보낼 멤버').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('추방 사유').setMaxLength(500)),

  async execute(interaction) {
    const missing = mod.botMissing(interaction, PermissionFlagsBits.KickMembers, '멤버 추방하기');
    if (missing) {
      return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('대상');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    const problem = mod.checkTarget(interaction, target, '추방');
    if (problem) return interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });

    if (!target.kickable) {
      return interaction.reply({
        content: '봇이 이 멤버를 추방할 수 없습니다. 역할 순서를 확인해주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const notified = await mod.notify(
      target,
      interaction.guild.name,
      '추방',
      reason,
      '초대 링크가 있으면 다시 들어올 수 있습니다.',
    );

    try {
      await target.kick(`${interaction.user.tag}: ${reason}`);
    } catch (err) {
      return interaction.editReply(`추방에 실패했습니다: ${err.message}`);
    }

    await mod.log(interaction, { action: '추방', target: user, reason, color: 0xfee75c });

    return interaction.editReply(
      [
        `**${user.tag}** 님을 내보냈습니다.`,
        reason ? `사유: ${reason}` : null,
        notified ? null : '(대상이 DM을 막아둬 알림은 전달되지 않았습니다)',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  },
};
