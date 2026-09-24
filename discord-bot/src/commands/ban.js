const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('밴')
    .setDescription('멤버를 서버에서 영구 차단합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName('대상').setDescription('차단할 멤버').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('차단 사유').setMaxLength(500))
    .addIntegerOption((o) =>
      o
        .setName('메시지삭제')
        .setDescription('최근 며칠치 메시지를 지울지 (기본 0일)')
        .setMinValue(0)
        .setMaxValue(7),
    ),

  async execute(interaction) {
    const missing = mod.botMissing(interaction, PermissionFlagsBits.BanMembers, '멤버 차단하기');
    if (missing) {
      return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('대상');
    const reason = interaction.options.getString('사유') ?? '';
    const deleteDays = interaction.options.getInteger('메시지삭제') ?? 0;

    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    // 서버에 없는 사람도 ID 로 차단할 수 있다 (선제 차단)
    if (!target) {
      await interaction.deferReply();
      try {
        await interaction.guild.bans.create(user.id, {
          reason: `${interaction.user.tag}: ${reason}`,
          deleteMessageSeconds: deleteDays * 86400,
        });
        await mod.log(interaction, { action: '차단 (서버 미참여자)', target: user, reason });
        return interaction.editReply(`${user.tag} 님을 차단했습니다. (서버에 없는 사용자)`);
      } catch (err) {
        return interaction.editReply(`차단에 실패했습니다: ${err.message}`);
      }
    }

    const problem = mod.checkTarget(interaction, target, '차단');
    if (problem) return interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });

    if (!target.bannable) {
      return interaction.reply({
        content: '봇이 이 멤버를 차단할 수 없습니다. 역할 순서를 확인해주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    // 차단하면 DM 을 못 보내므로 먼저 알린다
    const notified = await mod.notify(target, interaction.guild.name, '영구 차단', reason);

    try {
      await target.ban({
        reason: `${interaction.user.tag}: ${reason}`,
        deleteMessageSeconds: deleteDays * 86400,
      });
    } catch (err) {
      return interaction.editReply(`차단에 실패했습니다: ${err.message}`);
    }

    await mod.log(interaction, {
      action: '차단',
      target: user,
      reason,
      extra: deleteDays ? `최근 ${deleteDays}일치 메시지 삭제` : null,
    });

    return interaction.editReply(
      [
        `**${user.tag}** 님을 차단했습니다.`,
        reason ? `사유: ${reason}` : null,
        deleteDays ? `최근 ${deleteDays}일치 메시지를 지웠습니다.` : null,
        notified ? null : '(대상이 DM을 막아둬 알림은 전달되지 않았습니다)',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  },
};
