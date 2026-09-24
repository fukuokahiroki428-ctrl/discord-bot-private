const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('채널')
    .setDescription('채널을 잠그거나 슬로우모드를 겁니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((s) =>
      s
        .setName('잠금')
        .setDescription('@everyone 이 이 채널에 글을 못 쓰게 합니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        )
        .addStringOption((o) => o.setName('사유').setDescription('잠금 사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('잠금해제')
        .setDescription('채널 잠금을 풉니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('슬로우모드')
        .setDescription('메시지 사이 최소 간격을 정합니다.')
        .addIntegerOption((o) =>
          o
            .setName('초')
            .setDescription('0 이면 해제 (최대 21600초 = 6시간)')
            .setMinValue(0)
            .setMaxValue(21600)
            .setRequired(true),
        )
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        ),
    ),

  async execute(interaction) {
    const missing = mod.botMissing(
      interaction,
      PermissionFlagsBits.ManageChannels,
      '채널 관리하기',
    );
    if (missing) return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });

    const sub = interaction.options.getSubcommand();
    const channel = interaction.options.getChannel('채널') ?? interaction.channel;
    const reason = interaction.options.getString('사유') ?? '';

    await interaction.deferReply();

    try {
      if (sub === '슬로우모드') {
        const seconds = interaction.options.getInteger('초');
        await channel.setRateLimitPerUser(seconds, `${interaction.user.tag}: ${reason}`);
        await mod.log(interaction, {
          action: seconds === 0 ? '슬로우모드 해제' : `슬로우모드 ${seconds}초`,
          target: null,
          reason: `${channel}`,
          color: 0x5865f2,
        });
        return interaction.editReply(
          seconds === 0
            ? `${channel} 의 슬로우모드를 껐습니다.`
            : `${channel} 에 **${seconds}초** 슬로우모드를 걸었습니다.`,
        );
      }

      const lock = sub === '잠금';
      const everyone = interaction.guild.roles.everyone;

      await channel.permissionOverwrites.edit(
        everyone,
        { SendMessages: lock ? false : null },
        { reason: `${interaction.user.tag}: ${reason}` },
      );

      await mod.log(interaction, {
        action: lock ? '채널 잠금' : '채널 잠금 해제',
        target: null,
        reason: reason || `${channel}`,
        color: lock ? 0xed4245 : 0x57f287,
      });

      if (lock) {
        await channel
          .send(`이 채널이 잠겼습니다.${reason ? `\n사유: ${reason}` : ''}`)
          .catch(() => {});
      } else {
        await channel.send('채널 잠금이 풀렸습니다.').catch(() => {});
      }

      return interaction.editReply(
        lock ? `${channel} 을 잠갔습니다.` : `${channel} 의 잠금을 풀었습니다.`,
      );
    } catch (err) {
      return interaction.editReply(`처리에 실패했습니다: ${err.message}`);
    }
  },
};
