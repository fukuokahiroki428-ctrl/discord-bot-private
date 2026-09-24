const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const log = require('../features/serverlog');

const KIND_NAMES = Object.keys(log.KINDS);

// 기록은 임베드로 보낸다. 봇이 임베드를 보내려면 '링크 첨부' 권한이 있어야 하는데,
// 이게 없으면 전송이 조용히 실패해서 "설정은 했는데 아무것도 안 남는" 상태가 된다.
const NEEDED = [
  [PermissionFlagsBits.ViewChannel, '채널 보기'],
  [PermissionFlagsBits.SendMessages, '메시지 보내기'],
  [PermissionFlagsBits.EmbedLinks, '링크 첨부'],
];

function missingPerms(channel, me) {
  const has = channel.permissionsFor(me);
  return NEEDED.filter(([bit]) => !has?.has(bit)).map(([, name]) => name);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('로그설정')
    .setDescription('서버에서 일어난 일을 한 채널에 기록합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('채널')
        .setDescription('기록을 남길 채널을 정합니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 기록을 끕니다')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('항목')
        .setDescription('어떤 것을 기록할지 켜고 끕니다.')
        .addStringOption((o) =>
          o
            .setName('종류')
            .setDescription('기록할 항목')
            .setRequired(true)
            .addChoices(...KIND_NAMES.map((n) => ({ name: n, value: n }))),
        )
        .addBooleanOption((o) =>
          o.setName('켜기').setDescription('켤지 끌지').setRequired(true),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('채널제외')
        .setDescription('이 채널에서 일어난 일은 기록하지 않습니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('현재 설정을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '채널') {
      const channel = interaction.options.getChannel('채널');
      if (!channel) {
        log.setChannel(guildId, null);
        return interaction.reply({ content: '서버 로그를 껐습니다.', ...hidden });
      }

      const me = interaction.guild.members.me;
      const missing = missingPerms(channel, me);
      if (missing.length) {
        return interaction.reply({
          content: [
            `${channel} 에 기록을 남길 수 없습니다.`,
            `봇에게 없는 권한: **${missing.join('**, **')}**`,
            '',
            '기록은 임베드로 보내기 때문에 **링크 첨부** 권한도 필요합니다.',
          ].join('\n'),
          ...hidden,
        });
      }

      log.setChannel(guildId, channel.id);

      const canAudit = me.permissions.has(PermissionFlagsBits.ViewAuditLog);
      return interaction.reply({
        content: [
          `서버 로그를 ${channel} 에 남깁니다.`,
          '',
          '기본으로 전부 켜져 있습니다. 필요 없는 건 `/로그설정 항목` 으로 끄세요.',
          canAudit
            ? null
            : '[주의] 봇에게 **감사 로그 보기** 권한이 없어, 누가 했는지까지는 기록하지 못합니다.',
        ]
          .filter(Boolean)
          .join('\n'),
        ...hidden,
      });
    }

    if (sub === '항목') {
      const kind = interaction.options.getString('종류');
      const on = interaction.options.getBoolean('켜기');
      log.setKind(guildId, kind, on);
      return interaction.reply({
        content: `${kind} 기록을 ${on ? '켰습니다' : '껐습니다'}.`,
        ...hidden,
      });
    }

    if (sub === '채널제외') {
      const channel = interaction.options.getChannel('채널') ?? interaction.channel;
      const nowIgnored = log.toggleIgnore(guildId, channel.id);
      return interaction.reply({
        content: nowIgnored
          ? `${channel} 에서 일어난 일은 기록하지 않습니다.`
          : `${channel} 을 다시 기록합니다.`,
        ...hidden,
      });
    }

    const cfg = log.getConfig(guildId);
    const ignored = log.ignoredChannels(cfg);

    // "켜져 있다"고만 적으면, 채널이 지워졌거나 권한이 빠진 경우를 알 수 없다.
    // 지금 실제로 기록이 되는 상태인지까지 확인해서 보여준다.
    let channelLine = '꺼짐 — `/로그설정 채널` 로 켜세요';
    let healthy = false;
    if (cfg.channel_id) {
      const target = interaction.guild.channels.cache.get(cfg.channel_id);
      if (!target) {
        channelLine = '설정된 채널이 사라졌습니다 — `/로그설정 채널` 로 다시 지정하세요';
      } else {
        const missing = missingPerms(target, interaction.guild.members.me);
        healthy = missing.length === 0;
        channelLine = healthy
          ? `<#${cfg.channel_id}> — 정상 기록 중`
          : `<#${cfg.channel_id}> — 기록 안 됨! 없는 권한: **${missing.join('**, **')}**`;
      }
    }

    const embed = new EmbedBuilder()
      .setColor(healthy ? 0x57f287 : 0x99aab5)
      .setTitle('서버 로그 설정')
      .addFields(
        { name: '기록 채널', value: channelLine },
        {
          name: '기록하는 항목',
          value: KIND_NAMES.map((n) => `${log.isOn(cfg, n) ? '켜짐' : '꺼짐'}  ${n}`).join('\n'),
        },
        {
          name: '제외한 채널',
          value: ignored.length ? ignored.map((id) => `<#${id}>`).join(' ') : '없음',
        },
      );

    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
      embed.setFooter({ text: '감사 로그 보기 권한이 없어 누가 했는지는 기록하지 못합니다' });
    }

    return interaction.reply({ embeds: [embed], ...hidden });
  },
};
