const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const tts = require('../features/tts');
const keeper = require('../features/voice-keeper');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('읽기')
    .setDescription('음성 채널에서 글을 읽어줍니다.')
    .addSubcommand((s) =>
      s
        .setName('시작')
        .setDescription('내가 있는 음성 채널에 들어와 읽기 시작합니다.')
        .addChannelOption((o) =>
          o
            .setName('읽을채널')
            .setDescription('이 글 채널의 말을 읽습니다 (비우면 지금 채널)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) => s.setName('중지').setDescription('읽기를 멈추고 나갑니다.'))
    .addSubcommand((s) =>
      s
        .setName('말하기')
        .setDescription('이 말을 지금 읽어줍니다.')
        .addStringOption((o) =>
          o.setName('내용').setDescription('읽을 말').setRequired(true).setMaxLength(200),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('목소리')
        .setDescription('목소리와 속도를 고릅니다.')
        .addStringOption((o) =>
          o
            .setName('목소리')
            .setDescription('누구 목소리로')
            .addChoices(
              ...Object.entries(tts.VOICES).map(([value, name]) => ({ name, value })),
            ),
        )
        .addIntegerOption((o) =>
          o
            .setName('속도')
            .setDescription('-50 ~ +100 (0이 보통)')
            .setMinValue(-50)
            .setMaxValue(100),
        )
        .addBooleanOption((o) =>
          o.setName('이름읽기').setDescription('누가 말했는지도 읽을지'),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('지금 설정을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '시작') {
      // 내가 음성 채널에 없어도, 봇이 대기 상주 중이면 그 채널에서 읽는다
      const voiceChannel = interaction.member.voice?.channel ?? keeper.stayChannel(interaction.guild);
      if (!voiceChannel) {
        return interaction.reply({ content: '먼저 음성 채널에 들어가주세요.', ...hidden });
      }

      const readChannel = interaction.options.getChannel('읽을채널') ?? interaction.channel;

      await interaction.deferReply();
      try {
        await tts.join(voiceChannel);
        tts.setConfig(guildId, { channel_id: readChannel.id });

        const cfg = tts.getConfig(guildId);
        await tts.speak(guildId, '읽기를 시작합니다.', {
          voice: cfg.voice,
          speed: cfg.speed,
        });

        return interaction.editReply(
          [
            `${voiceChannel} 에 들어왔습니다.`,
            `${readChannel} 에 올라오는 말을 읽어드립니다.`,
            '',
            `목소리: ${tts.VOICES[cfg.voice] ?? cfg.voice}`,
            '멈추려면 `/읽기 중지` 를 쓰세요.',
          ].join('\n'),
        );
      } catch (err) {
        console.error(`[TTS] 시작 실패 — ${err.message}`);
        return interaction.editReply(`시작하지 못했습니다: ${err.message}`);
      }
    }

    if (sub === '중지') {
      const was = tts.leave(guildId);
      tts.setConfig(guildId, { channel_id: null });
      return interaction.reply(was ? '읽기를 멈추고 나갔습니다.' : '읽고 있지 않았습니다.');
    }

    if (sub === '말하기') {
      if (!tts.session(guildId)) {
        return interaction.reply({
          content: '먼저 `/읽기 시작` 으로 음성 채널에 들여보내주세요.',
          ...hidden,
        });
      }
      const text = tts.clean(interaction.options.getString('내용'), interaction.guild);
      if (!text) {
        return interaction.reply({ content: '읽을 만한 글자가 없습니다.', ...hidden });
      }

      await interaction.deferReply(hidden);
      try {
        const cfg = tts.getConfig(guildId);
        await tts.speak(guildId, text, { voice: cfg.voice, speed: cfg.speed });
        return interaction.editReply(`읽습니다: ${text}`);
      } catch (err) {
        return interaction.editReply(`읽지 못했습니다: ${err.message}`);
      }
    }

    if (sub === '목소리') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '목소리 설정은 **서버 관리** 권한이 있어야 바꿀 수 있습니다.',
          ...hidden,
        });
      }

      const voice = interaction.options.getString('목소리');
      const speed = interaction.options.getInteger('속도');
      const names = interaction.options.getBoolean('이름읽기');

      const patch = {};
      if (voice) patch.voice = voice;
      if (speed !== null) patch.speed = speed;
      if (names !== null) patch.read_names = names ? 1 : 0;

      if (!Object.keys(patch).length) {
        return interaction.reply({ content: '바꿀 것을 하나는 골라주세요.', ...hidden });
      }

      tts.setConfig(guildId, patch);
      const cfg = tts.getConfig(guildId);

      // 바꾼 목소리를 바로 들려준다
      if (tts.session(guildId)) {
        await tts
          .speak(guildId, '목소리를 바꿨습니다.', { voice: cfg.voice, speed: cfg.speed })
          .catch(() => {});
      }

      return interaction.reply({
        content: [
          `목소리: ${tts.VOICES[cfg.voice] ?? cfg.voice}`,
          `속도: ${cfg.speed > 0 ? '+' : ''}${cfg.speed}%`,
          `이름 읽기: ${cfg.read_names ? '켜짐' : '꺼짐'}`,
        ].join('\n'),
        ...hidden,
      });
    }

    // 확인
    const cfg = tts.getConfig(guildId);
    const live = tts.session(guildId);

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(live ? 0x57f287 : 0x99aab5)
          .setTitle('읽기 설정')
          .addFields(
            {
              name: '지금',
              value: live ? `<#${live.channelId}> 에서 읽는 중` : '읽고 있지 않음',
            },
            {
              name: '읽을 글 채널',
              value: cfg.channel_id ? `<#${cfg.channel_id}>` : '정해지지 않음',
            },
            { name: '목소리', value: tts.VOICES[cfg.voice] ?? cfg.voice, inline: true },
            { name: '속도', value: `${cfg.speed > 0 ? '+' : ''}${cfg.speed}%`, inline: true },
            { name: '이름 읽기', value: cfg.read_names ? '켜짐' : '꺼짐', inline: true },
          )
          .setFooter({ text: `한 번에 ${tts.MAX_CHARS}자까지 읽습니다` }),
      ],
      ...hidden,
    });
  },
};
