const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const bump = require('../features/bump');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('범프알림')
    .setDescription('DISBOARD /bump 를 하면 2시간 뒤 다시 하라고 알려줍니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('켜기')
        .setDescription('범프 알림을 켭니다.')
        .addChannelOption((o) =>
          o.setName('채널').setDescription('알릴 채널 (비우면 범프한 채널)').addChannelTypes(ChannelType.GuildText),
        )
        .addRoleOption((o) => o.setName('역할').setDescription('알릴 때 부를 역할')),
    )
    .addSubcommand((s) => s.setName('끄기').setDescription('범프 알림을 끕니다.'))
    .addSubcommand((s) => s.setName('확인').setDescription('다음 알림 시각과 범프 순위를 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === '켜기') {
      const channel = interaction.options.getChannel('채널');
      const role = interaction.options.getRole('역할');
      bump.save(guildId, { enabled: true, channelId: channel?.id ?? null, roleId: role?.id ?? null });
      bump.schedule(interaction.client, guildId);
      return interaction.reply(
        [
          '범프 알림을 켰습니다.',
          `- 알릴 곳: ${channel ?? '범프한 채널'}${role ? ` · ${role} 을(를) 부릅니다` : ''}`,
          '- DISBOARD 봇이 이 서버에 있어야 하고, 봇이 그 답을 볼 수 있는 채널에서 /bump 해야 합니다.',
        ].join('\n'),
      );
    }

    if (sub === '끄기') {
      bump.save(guildId, { enabled: false });
      bump.stop(guildId);
      return interaction.reply({ content: '범프 알림을 껐습니다.', flags: MessageFlags.Ephemeral });
    }

    const cfg = bump.get(guildId);
    const top = Object.entries(cfg.counts ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id, n], i) => `${i + 1}. <@${id}> — ${n}번`);
    return interaction.reply({
      content: [
        `범프 알림: **${cfg.enabled ? '켜짐' : '꺼짐'}**`,
        cfg.nextAt ? `다음 범프 가능: <t:${Math.floor(cfg.nextAt / 1000)}:R>` : '지금 범프할 수 있습니다.',
        cfg.channelId ? `알릴 채널: <#${cfg.channelId}>` : null,
        cfg.roleId ? `부를 역할: <@&${cfg.roleId}>` : null,
        '',
        top.length ? `**범프 순위**\n${top.join('\n')}` : '아직 범프 기록이 없습니다.',
      ]
        .filter((l) => l !== null)
        .join('\n'),
      allowedMentions: { parse: [] },
    });
  },
};
