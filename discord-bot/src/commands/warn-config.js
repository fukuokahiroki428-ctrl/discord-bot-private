const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const warnings = require('../features/warnings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('경고설정')
    .setDescription('경고가 몇 번 쌓이면 어떤 제재를 할지 정합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('규칙추가')
        .setDescription('경고 N회에 적용할 제재를 정합니다.')
        .addIntegerOption((o) =>
          o.setName('횟수').setDescription('경고 누적 횟수').setMinValue(1).setMaxValue(50).setRequired(true),
        )
        .addStringOption((o) =>
          o
            .setName('제재')
            .setDescription('무엇을 할지')
            .setRequired(true)
            .addChoices(
              { name: '뮤트 (타임아웃)', value: 'timeout' },
              { name: '추방', value: 'kick' },
              { name: '차단', value: 'ban' },
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName('뮤트분')
            .setDescription('뮤트일 때 몇 분 (기본 60분, 최대 28일)')
            .setMinValue(1)
            .setMaxValue(40320),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('규칙삭제')
        .setDescription('규칙을 뺍니다.')
        .addIntegerOption((o) =>
          o.setName('횟수').setDescription('뺄 규칙의 경고 횟수').setMinValue(1).setRequired(true),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('설정된 규칙을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '규칙추가') {
      const count = interaction.options.getInteger('횟수');
      const action = interaction.options.getString('제재');
      const minutes = interaction.options.getInteger('뮤트분') ?? (action === 'timeout' ? 60 : null);

      const me = interaction.guild.members.me;
      const needed = {
        timeout: [PermissionFlagsBits.ModerateMembers, '멤버 타임아웃'],
        kick: [PermissionFlagsBits.KickMembers, '멤버 추방'],
        ban: [PermissionFlagsBits.BanMembers, '멤버 차단'],
      }[action];

      const warning = me.permissions.has(needed[0])
        ? ''
        : `\n[주의] 봇에게 **${needed[1]}** 권한이 없어 지금은 자동 제재가 실패합니다.`;

      warnings.setRule(guildId, count, action, minutes);

      return interaction.reply({
        content:
          `경고 **${count}회**가 되면 **${warnings.ACTION_LABEL[action]}**` +
          (action === 'timeout' ? ` (${minutes}분)` : '') +
          `합니다.${warning}`,
        ...hidden,
      });
    }

    if (sub === '규칙삭제') {
      const count = interaction.options.getInteger('횟수');
      const removed = warnings.removeRule(guildId, count);
      return interaction.reply({
        content: removed ? `경고 ${count}회 규칙을 뺐습니다.` : `경고 ${count}회 규칙이 없습니다.`,
        ...hidden,
      });
    }

    const rules = warnings.getRules(guildId);
    return interaction.reply({
      content: rules.length
        ? `**경고 누적 규칙**\n${rules
            .map(
              (r) =>
                `• ${r.count}회 → ${warnings.ACTION_LABEL[r.action]}${r.action === 'timeout' ? ` (${r.minutes}분)` : ''}`,
            )
            .join('\n')}`
        : '설정된 규칙이 없습니다. `/경고설정 규칙추가`로 만들어보세요.\n예: 3회 → 뮤트 60분, 5회 → 추방',
      ...hidden,
    });
  },
};
