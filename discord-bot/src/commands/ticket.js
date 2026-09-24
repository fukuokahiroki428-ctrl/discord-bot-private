const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const tickets = require('../features/tickets');

module.exports = {
  buttonPrefix: 'ticket',

  data: new SlashCommandBuilder()
    .setName('티켓')
    .setDescription('문의 접수(티켓) 기능을 설정하고 관리합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('티켓이 만들어질 카테고리와 담당 역할을 정합니다.')
        .addChannelOption((o) =>
          o
            .setName('카테고리')
            .setDescription('티켓 채널이 생길 카테고리')
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(true),
        )
        .addRoleOption((o) =>
          o.setName('담당역할').setDescription('티켓을 볼 수 있는 역할').setRequired(true),
        )
        .addChannelOption((o) =>
          o
            .setName('기록채널')
            .setDescription('티켓 열림/닫힘 기록을 남길 채널')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('패널')
        .setDescription('문의하기 버튼이 달린 안내문을 올립니다.')
        .addStringOption((o) => o.setName('제목').setDescription('안내문 제목').setMaxLength(200))
        .addStringOption((o) => o.setName('내용').setDescription('안내문 내용').setMaxLength(1500)),
    )
    .addSubcommand((s) => s.setName('현황').setDescription('열린 티켓 수를 봅니다.'))
    .addSubcommand((s) =>
      s.setName('닫기').setDescription('지금 티켓 채널을 닫습니다. (티켓 채널 안에서 실행)'),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '설정') {
      const category = interaction.options.getChannel('카테고리');
      const role = interaction.options.getRole('담당역할');
      const logChannel = interaction.options.getChannel('기록채널');

      const me = interaction.guild.members.me;
      if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return interaction.reply({
          content: '봇에게 **채널 관리** 권한이 없어 티켓 채널을 만들 수 없습니다.',
          ...hidden,
        });
      }

      tickets.setConfig(guildId, {
        category_id: category.id,
        support_role: role.id,
        log_channel: logChannel?.id ?? null,
      });

      return interaction.reply({
        content: [
          '티켓 설정을 저장했습니다.',
          `카테고리: ${category}`,
          `담당 역할: ${role}`,
          logChannel ? `기록 채널: ${logChannel}` : null,
          '',
          '이제 `/티켓 패널`로 문의하기 버튼을 올려주세요.',
        ]
          .filter(Boolean)
          .join('\n'),
        ...hidden,
      });
    }

    if (sub === '패널') {
      const config = tickets.getConfig(guildId);
      if (!config.category_id || !config.support_role) {
        return interaction.reply({
          content: '먼저 `/티켓 설정`으로 카테고리와 담당 역할을 정해주세요.',
          ...hidden,
        });
      }

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(interaction.options.getString('제목') ?? '문의하기')
        .setDescription(
          interaction.options.getString('내용') ??
            '아래 버튼을 누르면 담당자와 나만 볼 수 있는 채널이 만들어집니다.\n문의 내용을 그 채널에 적어주세요.',
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('ticket:open')
          .setLabel('문의하기')
          .setStyle(ButtonStyle.Primary),
      );

      await interaction.channel.send({ embeds: [embed], components: [row] });
      return interaction.reply({ content: '문의 패널을 올렸습니다.', ...hidden });
    }

    if (sub === '현황') {
      const { total, open } = tickets.stats(guildId);
      return interaction.reply({
        content: `티켓 — 전체 ${total}건, 열려 있음 **${open}건**`,
        ...hidden,
      });
    }

    // 닫기
    const ticket = tickets.byChannel(interaction.channel.id);
    if (!ticket) {
      return interaction.reply({ content: '여기는 티켓 채널이 아닙니다.', ...hidden });
    }
    if (ticket.closed_at) {
      return interaction.reply({ content: '이미 닫힌 티켓입니다.', ...hidden });
    }
    return closeTicket(interaction, ticket);
  },

  async handleButton(interaction) {
    const action = interaction.customId.split(':')[1];
    if (action === 'open') return openTicket(interaction);
    if (action === 'close') {
      const ticket = tickets.byChannel(interaction.channel.id);
      if (!ticket || ticket.closed_at) {
        return interaction.reply({
          content: '이미 닫혔거나 티켓 채널이 아닙니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      return closeTicket(interaction, ticket);
    }
  },
};

async function openTicket(interaction) {
  const guildId = interaction.guild.id;
  const config = tickets.getConfig(guildId);

  if (!config.category_id || !config.support_role) {
    return interaction.reply({
      content: '티켓 설정이 안 되어 있습니다. 관리자에게 `/티켓 설정`을 요청해주세요.',
      flags: MessageFlags.Ephemeral,
    });
  }

  // 한 사람이 여러 티켓을 열지 못하게 막는다
  const existing = tickets.openTicketOf(guildId, interaction.user.id);
  if (existing) {
    const channel = interaction.guild.channels.cache.get(existing.channel_id);
    if (channel) {
      return interaction.reply({
        content: `이미 열려 있는 문의가 있습니다: ${channel}\n그 채널에서 이어서 말씀해주세요.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    // 채널이 지워졌으면 기록만 닫아준다
    tickets.close(existing.channel_id, interaction.client.user.id);
  }

  const me = interaction.guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.reply({
      content: '봇에게 **채널 관리** 권한이 없어 티켓을 만들 수 없습니다. 관리자에게 알려주세요.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const category = interaction.guild.channels.cache.get(config.category_id);
  if (!category) {
    return interaction.reply({
      content: '티켓 카테고리가 삭제된 것 같습니다. 관리자가 `/티켓 설정`을 다시 해야 합니다.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const number = tickets.nextNumber(guildId);

  let channel;
  try {
    channel = await interaction.guild.channels.create({
      name: `문의-${String(number).padStart(4, '0')}`,
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites: [
        { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
          ],
        },
        {
          id: config.support_role,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
          ],
        },
        {
          id: me.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels,
          ],
        },
      ],
      reason: `${interaction.user.tag} 문의 접수`,
    });
  } catch (err) {
    return interaction.editReply(`티켓 채널을 만들지 못했습니다: ${err.message}`);
  }

  tickets.create(guildId, number, channel.id, interaction.user.id, null);

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(`문의 #${number}`)
    .setDescription(
      `${interaction.user} 님, 문의 내용을 여기에 적어주세요.\n담당자(<@&${config.support_role}>)가 확인하고 답변드립니다.\n\n대화가 끝나면 아래 **문의 닫기** 를 눌러주세요.`,
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:close')
      .setLabel('문의 닫기')
      .setStyle(ButtonStyle.Danger),
  );

  await channel.send({
    content: `${interaction.user} <@&${config.support_role}>`,
    embeds: [embed],
    components: [row],
  });

  await logTicket(interaction.guild, config, `**문의 #${number}** 열림 — ${interaction.user} (${channel})`);

  return interaction.editReply(`문의 채널을 만들었습니다: ${channel}`);
}

async function closeTicket(interaction, ticket) {
  const config = tickets.getConfig(interaction.guild.id);
  const opener = await interaction.client.users.fetch(ticket.user_id).catch(() => null);

  await interaction.reply(
    `**${interaction.user}** 님이 문의를 닫았습니다. 10초 뒤 이 채널이 사라집니다.`,
  );

  tickets.close(interaction.channel.id, interaction.user.id);

  const minutes = Math.max(1, Math.round((Date.now() - ticket.opened_at) / 60000));
  await logTicket(
    interaction.guild,
    config,
    `**문의 #${ticket.number}** 닫힘 — 문의자: ${opener ?? ticket.user_id} / 처리: ${interaction.user} / 소요 ${minutes}분`,
  );

  if (opener) {
    await opener
      .send(
        `**${interaction.guild.name}** 서버의 문의 #${ticket.number} 가 닫혔습니다.\n추가로 물어볼 게 있으면 다시 문의해주세요.`,
      )
      .catch(() => {});
  }

  setTimeout(() => {
    interaction.channel.delete('문의 종료').catch(() => {});
  }, 10_000);
}

async function logTicket(guild, config, text) {
  if (!config.log_channel) return;
  const channel = guild.channels.cache.get(config.log_channel);
  if (channel?.isTextBased()) await channel.send(text).catch(() => {});
}
