const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const at = require('../features/autothread');

const hidden = { flags: MessageFlags.Ephemeral };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('스레드')
    .setDescription('글마다 스레드를 자동으로 열고, 스레드를 닫거나 이름을 바꿉니다.')
    .addSubcommand((s) =>
      s
        .setName('자동켜기')
        .setDescription('이 채널에 글이 올라오면 스레드를 자동으로 엽니다. (채널 관리)')
        .addChannelOption((o) =>
          o.setName('채널').setDescription('비우면 지금 채널').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        )
        .addStringOption((o) =>
          o.setName('이름형식').setDescription('{작성자} {내용} {날짜} 를 쓸 수 있습니다 (기본: {작성자}님의 글)').setMaxLength(90),
        )
        .addStringOption((o) =>
          o
            .setName('보관')
            .setDescription('대화가 없으면 이만큼 뒤 스레드를 접습니다 (기본 1일)')
            .addChoices(...Object.keys(at.ARCHIVE).map((k) => ({ name: k, value: k }))),
        )
        .addBooleanOption((o) => o.setName('봇글포함').setDescription('봇이 쓴 글에도 스레드를 열지 (기본: 아니오)')),
    )
    .addSubcommand((s) =>
      s
        .setName('자동끄기')
        .setDescription('자동 스레드를 끕니다. (채널 관리)')
        .addChannelOption((o) => o.setName('채널').setDescription('비우면 지금 채널')),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('자동 스레드가 켜진 채널을 봅니다.'))
    .addSubcommand((s) => s.setName('닫기').setDescription('지금 스레드를 닫고 잠급니다. (스레드를 연 사람 또는 스레드 관리)'))
    .addSubcommand((s) =>
      s
        .setName('이름')
        .setDescription('지금 스레드 이름을 바꿉니다. (스레드를 연 사람 또는 스레드 관리)')
        .addStringOption((o) => o.setName('이름').setDescription('새 이름').setRequired(true).setMaxLength(100)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const canManage = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels);

    if (sub === '자동켜기' || sub === '자동끄기') {
      if (!canManage) return interaction.reply({ content: '채널 관리 권한이 있어야 합니다.', ...hidden });
      const channel = interaction.options.getChannel('채널') ?? interaction.channel;
      if (sub === '자동끄기') {
        at.setChannel(interaction.guild.id, channel.id, null);
        return interaction.reply({ content: `${channel} 의 자동 스레드를 껐습니다.`, ...hidden });
      }
      const perms = channel.permissionsFor(interaction.guild.members.me);
      if (!perms?.has(PermissionFlagsBits.CreatePublicThreads)) {
        return interaction.reply({ content: `봇에게 ${channel} 에서 **공개 스레드 만들기** 권한이 없습니다.`, ...hidden });
      }
      const opts = {
        name: interaction.options.getString('이름형식') ?? '{작성자}님의 글',
        archive: at.ARCHIVE[interaction.options.getString('보관') ?? '1일'],
        bots: interaction.options.getBoolean('봇글포함') ?? false,
      };
      at.setChannel(interaction.guild.id, channel.id, opts);
      return interaction.reply(`${channel} 에 올라오는 글마다 스레드를 엽니다. (이름: \`${opts.name}\`)`);
    }

    if (sub === '목록') {
      const list = Object.entries(at.get(interaction.guild.id).channels);
      return interaction.reply({
        content: list.length
          ? list.map(([id, o]) => `- <#${id}> — \`${o.name}\`${o.bots ? ' · 봇 글 포함' : ''}`).join('\n')
          : '자동 스레드가 켜진 채널이 없습니다.',
        ...hidden,
      });
    }

    const thread = interaction.channel;
    if (!thread?.isThread()) return interaction.reply({ content: '스레드 안에서 써 주세요.', ...hidden });
    const owner = thread.ownerId === interaction.user.id ||
      (await thread.fetchStarterMessage().catch(() => null))?.author?.id === interaction.user.id;
    if (!owner && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageThreads)) {
      return interaction.reply({ content: '스레드를 연 사람이나 스레드 관리 권한이 있는 사람만 할 수 있습니다.', ...hidden });
    }

    if (sub === '이름') {
      const name = interaction.options.getString('이름');
      await thread.setName(name);
      return interaction.reply(`스레드 이름을 **${name}** 로 바꿨습니다.`);
    }
    await interaction.reply('🔒 이 스레드를 닫았습니다.');
    await thread.setLocked(true).catch(() => {});
    await thread.setArchived(true).catch(() => {});
  },
};
