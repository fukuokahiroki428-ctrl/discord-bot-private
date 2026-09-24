const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('뮤트해제')
    .setDescription('타임아웃을 즉시 풉니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('대상').setDescription('뮤트를 풀 멤버').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('해제 사유').setMaxLength(500)),

  async execute(interaction) {
    const missing = mod.botMissing(
      interaction,
      PermissionFlagsBits.ModerateMembers,
      '멤버 타임아웃',
    );
    if (missing) {
      return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('대상');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    if (!target) {
      return interaction.reply({
        content: '대상을 찾을 수 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!target.isCommunicationDisabled()) {
      return interaction.reply({
        content: `${user.tag} 님은 지금 뮤트 상태가 아닙니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!target.moderatable) {
      return interaction.reply({
        content: '봇이 이 멤버를 조작할 수 없습니다. 역할 순서를 확인해주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    try {
      await target.timeout(null, `${interaction.user.tag}: ${reason}`);
    } catch (err) {
      return interaction.editReply(`뮤트 해제에 실패했습니다: ${err.message}`);
    }

    await mod.notify(target, interaction.guild.name, '뮤트 해제', reason);
    await mod.log(interaction, { action: '뮤트 해제', target: user, reason, color: 0x57f287 });

    return interaction.editReply(
      `**${user.tag}** 님의 뮤트를 풀었습니다.${reason ? `\n사유: ${reason}` : ''}`,
    );
  },
};
