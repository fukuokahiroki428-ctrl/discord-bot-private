const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../db');
const moderation = require('../features/moderation');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('자동관리')
    .setDescription('욕설 필터와 도배 차단을 설정합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('욕설필터')
        .setDescription('욕설 필터를 켜거나 끕니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켤지 끌지').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('도배차단')
        .setDescription('도배 차단을 켜거나 끕니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켤지 끌지').setRequired(true))
        .addIntegerOption((o) =>
          o.setName('메시지수').setDescription('기준 메시지 개수 (기본 5)').setMinValue(3).setMaxValue(20),
        )
        .addIntegerOption((o) =>
          o.setName('초').setDescription('몇 초 안에 (기본 5)').setMinValue(2).setMaxValue(60),
        )
        .addIntegerOption((o) =>
          o
            .setName('타임아웃분')
            .setDescription('걸렸을 때 몇 분 타임아웃 (기본 5)')
            .setMinValue(1)
            .setMaxValue(1440),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('단어추가')
        .setDescription('금지어를 추가합니다.')
        .addStringOption((o) => o.setName('단어').setDescription('금지할 단어').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('단어삭제')
        .setDescription('금지어를 뺍니다.')
        .addStringOption((o) => o.setName('단어').setDescription('뺄 단어').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('단어목록').setDescription('등록된 금지어를 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('기록채널')
        .setDescription('제재 기록을 남길 채널을 정합니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비워두면 기록을 끕니다')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('현재 설정을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const ephemeral = { flags: MessageFlags.Ephemeral };

    switch (sub) {
      case '욕설필터': {
        const on = interaction.options.getBoolean('켜기');
        setConfig(guildId, { filter_enabled: on ? 1 : 0 });
        return interaction.reply({
          content: on
            ? '욕설 필터를 켰습니다. 감지되면 메시지를 삭제합니다.\n(관리 권한이 있는 사람은 필터에서 제외됩니다)'
            : '욕설 필터를 껐습니다.',
          ...ephemeral,
        });
      }

      case '도배차단': {
        const on = interaction.options.getBoolean('켜기');
        const patch = { spam_enabled: on ? 1 : 0 };
        const count = interaction.options.getInteger('메시지수');
        const seconds = interaction.options.getInteger('초');
        const timeout = interaction.options.getInteger('타임아웃분');
        if (count) patch.spam_count = count;
        if (seconds) patch.spam_seconds = seconds;
        if (timeout) patch.spam_timeout_min = timeout;
        setConfig(guildId, patch);

        const config = getConfig(guildId);
        if (!on) return interaction.reply({ content: '도배 차단을 껐습니다.', ...ephemeral });

        const me = interaction.guild.members.me;
        const warning = me.permissions.has(PermissionFlagsBits.ModerateMembers)
          ? ''
          : '\n[주의] 봇에게 **멤버 타임아웃** 권한이 없어 경고만 보냅니다.';

        return interaction.reply({
          content:
            `도배 차단을 켰습니다.\n` +
            `기준: ${config.spam_seconds}초 안에 ${config.spam_count}개 이상, 또는 같은 내용 3회 반복\n` +
            `제재: ${config.spam_timeout_min}분 타임아웃${warning}`,
          ...ephemeral,
        });
      }

      case '단어추가': {
        const word = interaction.options.getString('단어').trim();
        const added = moderation.addWord(guildId, word);
        return interaction.reply({
          content: added ? `\`${word}\`를 금지어에 넣었습니다.` : `\`${word}\`는 이미 등록되어 있습니다.`,
          ...ephemeral,
        });
      }

      case '단어삭제': {
        const word = interaction.options.getString('단어').trim();
        const removed = moderation.removeWord(guildId, word);
        return interaction.reply({
          content: removed ? `\`${word}\`를 뺐습니다.` : `\`${word}\`는 목록에 없습니다.`,
          ...ephemeral,
        });
      }

      case '단어목록': {
        const words = moderation.getWords(guildId);
        const isDefault = words === moderation.DEFAULT_WORDS;
        const text = words.map((w) => `\`${w}\``).join(', ');
        return interaction.reply({
          content:
            `**금지어 ${words.length}개**${isDefault ? ' (기본 목록)' : ''}\n` +
            (text.length > 1800 ? `${text.slice(0, 1800)}…` : text),
          ...ephemeral,
        });
      }

      case '기록채널': {
        const channel = interaction.options.getChannel('채널');
        setConfig(guildId, { log_channel: channel?.id ?? null });
        return interaction.reply({
          content: channel ? `제재 기록을 ${channel} 에 남깁니다.` : '제재 기록을 끕니다.',
          ...ephemeral,
        });
      }

      case '확인': {
        const config = getConfig(guildId);
        const words = moderation.getWords(guildId);
        return interaction.reply({
          content: [
            `**욕설 필터:** ${config.filter_enabled ? '켜짐' : '꺼짐'} (금지어 ${words.length}개)`,
            `**도배 차단:** ${config.spam_enabled ? '켜짐' : '꺼짐'}`,
            `  └ ${config.spam_seconds}초 / ${config.spam_count}개 / ${config.spam_timeout_min}분 타임아웃`,
            `**기록 채널:** ${config.log_channel ? `<#${config.log_channel}>` : '없음'}`,
          ].join('\n'),
          ...ephemeral,
        });
      }

      default:
        return interaction.reply({ content: '알 수 없는 하위 명령입니다.', ...ephemeral });
    }
  },
};
