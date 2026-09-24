const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('밴해제')
    .setDescription('차단을 풉니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption((o) =>
      o
        .setName('대상')
        .setDescription('차단 목록에서 고르기 (또는 사용자 ID 직접 입력)')
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addStringOption((o) => o.setName('사유').setDescription('해제 사유').setMaxLength(500)),

  /** 차단 목록을 자동완성으로 보여준다. */
  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    try {
      const bans = await interaction.guild.bans.fetch();
      const hits = [...bans.values()]
        .filter(
          (ban) =>
            !typed ||
            ban.user.tag.toLowerCase().includes(typed) ||
            ban.user.id.includes(typed),
        )
        .slice(0, 25)
        .map((ban) => ({ name: `${ban.user.tag} (${ban.user.id})`.slice(0, 100), value: ban.user.id }));
      await interaction.respond(hits);
    } catch {
      await interaction.respond([]);
    }
  },

  async execute(interaction) {
    const missing = mod.botMissing(interaction, PermissionFlagsBits.BanMembers, '멤버 차단하기');
    if (missing) {
      return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });
    }

    const userId = interaction.options.getString('대상').trim();
    const reason = interaction.options.getString('사유') ?? '';

    if (!/^\d{15,25}$/.test(userId)) {
      return interaction.reply({
        content: '올바른 사용자 ID가 아닙니다. 자동완성 목록에서 골라주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const ban = await interaction.guild.bans.fetch(userId).catch(() => null);
    if (!ban) {
      return interaction.editReply('그 사용자는 차단 목록에 없습니다.');
    }

    try {
      await interaction.guild.bans.remove(userId, `${interaction.user.tag}: ${reason}`);
    } catch (err) {
      return interaction.editReply(`차단 해제에 실패했습니다: ${err.message}`);
    }

    await mod.log(interaction, {
      action: '차단 해제',
      target: ban.user,
      reason,
      color: 0x57f287,
    });

    return interaction.editReply(
      `**${ban.user.tag}** 님의 차단을 풀었습니다.${reason ? `\n사유: ${reason}` : ''}`,
    );
  },
};
