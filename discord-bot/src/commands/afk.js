const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const afk = require('../features/afk');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('잠수')
    .setDescription('자리를 비운다고 알려둡니다. 누가 나를 부르면 봇이 대신 말해줍니다.')
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('잠수 상태로 바꿉니다.')
        .addStringOption((o) =>
          o.setName('이유').setDescription('예: 밥 먹고 옴').setMaxLength(200),
        ),
    )
    .addSubcommand((s) => s.setName('해제').setDescription('잠수를 풉니다.'))
    .addSubcommand((s) => s.setName('목록').setDescription('지금 잠수 중인 사람을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === '설정') {
      const reason = interaction.options.getString('이유');
      const oldNick = await afk.markNickname(interaction.member);
      afk.set(guildId, interaction.user.id, reason, oldNick);

      return interaction.reply({
        content: [
          `잠수로 해두었습니다${reason ? ` — ${reason}` : ''}.`,
          '누가 회원님을 멘션하면 봇이 알려주고, 회원님이 다시 말하면 저절로 풀립니다.',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '해제') {
      const row = afk.clear(guildId, interaction.user.id);
      if (!row) {
        return interaction.reply({
          content: '잠수 중이 아니었습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      await afk.restoreNickname(interaction.member, row.old_nick);
      return interaction.reply({
        content: `잠수를 풀었습니다. (${afk.since(row)} 자리를 비웠습니다)`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const rows = afk.list(guildId);
    if (!rows.length) {
      return interaction.reply({
        content: '잠수 중인 사람이 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x99aab5)
      .setTitle(`잠수 중 ${rows.length}명`)
      .setDescription(
        rows
          .slice(0, 25)
          .map((r) => `<@${r.user_id}> — ${afk.since(r)}${r.reason ? ` · ${r.reason}` : ''}`)
          .join('\n'),
      );

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
