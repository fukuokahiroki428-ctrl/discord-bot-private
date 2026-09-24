const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('닉네임')
    .setDescription('멤버의 서버 별명을 바꿉니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
    .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
    .addStringOption((o) =>
      o.setName('별명').setDescription('비우면 원래 이름으로 되돌립니다').setMaxLength(32),
    )
    .addStringOption((o) => o.setName('사유').setDescription('변경 사유')),

  async execute(interaction) {
    const missing = mod.botMissing(
      interaction,
      PermissionFlagsBits.ManageNicknames,
      '별명 관리하기',
    );
    if (missing) return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('대상');
    const nickname = interaction.options.getString('별명');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    if (!target) {
      return interaction.reply({
        content: '대상을 찾을 수 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    // 서버 소유자의 별명은 봇이 바꿀 수 없다 (디스코드 제한)
    if (target.id === interaction.guild.ownerId) {
      return interaction.reply({
        content: '서버 소유자의 별명은 봇이 바꿀 수 없습니다. (디스코드 제한)',
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!target.manageable) {
      return interaction.reply({
        content: '봇이 이 멤버를 조작할 수 없습니다. 역할 순서를 확인해주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const before = target.nickname ?? target.user.username;

    await interaction.deferReply();

    try {
      await target.setNickname(nickname ?? null, `${interaction.user.tag}: ${reason}`);
    } catch (err) {
      return interaction.editReply(`별명 변경에 실패했습니다: ${err.message}`);
    }

    await mod.log(interaction, {
      action: '별명 변경',
      target: user,
      reason,
      extra: `${before} → ${nickname ?? target.user.username}`,
      color: 0x5865f2,
    });

    return interaction.editReply(
      nickname
        ? `**${user.tag}** 님의 별명을 \`${before}\` → \`${nickname}\`으로 바꿨습니다.`
        : `**${user.tag}** 님의 별명을 지웠습니다. (원래 이름: ${target.user.username})`,
    );
  },
};
