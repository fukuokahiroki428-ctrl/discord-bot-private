const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const tv = require('../features/tempvoice');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('임시음성')
    .setDescription('음성 채널에 들어가면 본인 전용 방이 생기게 합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('어느 채널을 입구로 쓸지 정합니다.')
        .addChannelOption((o) =>
          o
            .setName('입구채널')
            .setDescription('여기 들어오면 방이 생깁니다')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true),
        )
        .addChannelOption((o) =>
          o
            .setName('카테고리')
            .setDescription('방이 생길 위치 (비우면 입구채널과 같은 곳)')
            .addChannelTypes(ChannelType.GuildCategory),
        )
        .addStringOption((o) =>
          o.setName('이름형식').setDescription('예: {이름} 의 방  (기본값)').setMaxLength(90),
        )
        .addIntegerOption((o) =>
          o
            .setName('인원제한')
            .setDescription('방 최대 인원 (0이면 무제한)')
            .setMinValue(0)
            .setMaxValue(99),
        ),
    )
    .addSubcommand((s) => s.setName('해제').setDescription('임시 음성채널 기능을 끕니다.'))
    .addSubcommand((s) => s.setName('확인').setDescription('현재 설정과 열려 있는 방을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '설정') {
      const me = interaction.guild.members.me;
      if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return interaction.reply({
          content: '봇에게 **채널 관리** 권한이 없어 방을 만들 수 없습니다.',
          ...hidden,
        });
      }
      if (!me.permissions.has(PermissionFlagsBits.MoveMembers)) {
        return interaction.reply({
          content: '봇에게 **멤버 이동** 권한이 없어 새 방으로 옮겨줄 수 없습니다.',
          ...hidden,
        });
      }

      const hub = interaction.options.getChannel('입구채널');
      const category = interaction.options.getChannel('카테고리');
      const format = interaction.options.getString('이름형식') ?? '{이름} 의 방';
      const limit = interaction.options.getInteger('인원제한') ?? 0;

      if (!format.includes('{이름}') && !format.includes('{유저}')) {
        return interaction.reply({
          content: '이름 형식에는 `{이름}` 또는 `{유저}` 가 들어가야 합니다.',
          ...hidden,
        });
      }

      tv.setConfig(guildId, hub.id, category?.id ?? null, format, limit);

      return interaction.reply({
        content: [
          `${hub} 에 들어가면 본인 방이 생깁니다.`,
          '',
          `방 이름: ${format.replaceAll('{이름}', interaction.member.displayName).replaceAll('{유저}', interaction.user.username)}`,
          category ? `만들 위치: ${category}` : '만들 위치: 입구채널과 같은 카테고리',
          limit ? `인원 제한: ${limit}명` : '인원 제한: 없음',
          '',
          '방을 만든 사람은 자기 방의 이름·인원을 바꾸고 멤버를 옮길 수 있습니다.',
          '아무도 없어지면 방은 자동으로 사라집니다.',
        ].join('\n'),
        ...hidden,
      });
    }

    if (sub === '해제') {
      const had = tv.clearConfig(guildId);
      return interaction.reply({
        content: had
          ? '임시 음성채널 기능을 껐습니다. 이미 열려 있는 방은 비면 사라집니다.'
          : '켜져 있지 않았습니다.',
        ...hidden,
      });
    }

    const cfg = tv.getConfig(guildId);
    if (!cfg) {
      return interaction.reply({
        content: '꺼져 있습니다. `/임시음성 설정` 으로 켜주세요.',
        ...hidden,
      });
    }

    const open = tv.rooms(guildId);
    return interaction.reply({
      content: [
        `입구 채널: <#${cfg.hub_id}>`,
        `방 이름 형식: ${cfg.name_format}`,
        `인원 제한: ${cfg.user_limit || '없음'}`,
        '',
        open.length
          ? `열려 있는 방 ${open.length}개\n${open.map((r) => `　<#${r.channel_id}> — <@${r.owner_id}>`).join('\n')}`
          : '열려 있는 방 없음',
      ].join('\n'),
      ...hidden,
    });
  },
};
