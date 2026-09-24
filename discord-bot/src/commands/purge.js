const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('청소')
    .setDescription('최근 메시지를 한꺼번에 지웁니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) =>
      o
        .setName('개수')
        .setDescription('지울 메시지 수 (1 ~ 100)')
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true),
    )
    .addUserOption((o) =>
      o.setName('유저').setDescription('이 사람의 메시지만 지우기 (선택)'),
    )
    .addBooleanOption((o) =>
      o.setName('봇만').setDescription('봇이 보낸 메시지만 지우기 (선택)'),
    ),

  async execute(interaction) {
    const missing = mod.botMissing(
      interaction,
      PermissionFlagsBits.ManageMessages,
      '메시지 관리',
    );
    if (missing) return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });

    const amount = interaction.options.getInteger('개수');
    const user = interaction.options.getUser('유저');
    const botsOnly = interaction.options.getBoolean('봇만') ?? false;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // 조건이 있으면 넉넉히 가져와서 걸러낸다
    const fetchCount = user || botsOnly ? 100 : amount;
    const messages = await interaction.channel.messages
      .fetch({ limit: fetchCount })
      .catch(() => null);

    if (!messages) return interaction.editReply('메시지를 불러오지 못했습니다.');

    // 디스코드는 14일 넘은 메시지를 일괄 삭제할 수 없다
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    let targets = [...messages.values()].filter((m) => m.createdTimestamp > cutoff);

    if (user) targets = targets.filter((m) => m.author.id === user.id);
    if (botsOnly) targets = targets.filter((m) => m.author.bot);
    targets = targets.slice(0, amount);

    if (targets.length === 0) {
      return interaction.editReply(
        '지울 메시지가 없습니다. (14일이 지난 메시지는 일괄 삭제할 수 없습니다)',
      );
    }

    let deleted;
    try {
      deleted = await interaction.channel.bulkDelete(targets, true);
    } catch (err) {
      return interaction.editReply(`삭제에 실패했습니다: ${err.message}`);
    }

    const filters = [
      user ? `${user.tag} 의 메시지만` : null,
      botsOnly ? '봇 메시지만' : null,
    ].filter(Boolean);

    await mod.log(interaction, {
      action: '메시지 일괄 삭제',
      target: user ?? null,
      reason: `${deleted.size}개 삭제 (${interaction.channel})`,
      extra: filters.length ? filters.join(', ') : null,
      color: 0x5865f2,
    });

    return interaction.editReply(
      [
        `메시지 **${deleted.size}개**를 지웠습니다.`,
        filters.length ? `조건: ${filters.join(', ')}` : null,
        deleted.size < targets.length
          ? `(${targets.length - deleted.size}개는 너무 오래되어 지우지 못했습니다)`
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  },
};
