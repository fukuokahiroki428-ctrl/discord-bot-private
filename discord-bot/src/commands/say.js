const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('공지')
    .setDescription('봇 이름으로 메시지를 보냅니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) =>
      o.setName('내용').setDescription('보낼 내용 (\\n 을 넣으면 줄바꿈)').setRequired(true).setMaxLength(2000),
    )
    .addChannelOption((o) =>
      o
        .setName('채널')
        .setDescription('비우면 지금 채널')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    )
    .addStringOption((o) => o.setName('제목').setDescription('넣으면 상자 형태로 보냅니다').setMaxLength(256))
    .addBooleanOption((o) =>
      o.setName('전체멘션').setDescription('@everyone 을 함께 보낼지 (기본: 아니오)'),
    ),

  async execute(interaction) {
    const content = interaction.options.getString('내용').replaceAll('\\n', '\n');
    const channel = interaction.options.getChannel('채널') ?? interaction.channel;
    const title = interaction.options.getString('제목');
    const mentionAll = interaction.options.getBoolean('전체멘션') ?? false;

    const me = interaction.guild.members.me;
    if (!channel.permissionsFor(me).has(PermissionFlagsBits.SendMessages)) {
      return interaction.reply({
        content: `${channel} 에 메시지를 보낼 권한이 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    // @everyone 은 명령어 사용자에게도 권한이 있어야 허용한다
    if (mentionAll && !interaction.member.permissions.has(PermissionFlagsBits.MentionEveryone)) {
      return interaction.reply({
        content: '@everyone 을 보내려면 **모두 멘션하기** 권한이 필요합니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const payload = {};
    if (title) {
      payload.embeds = [
        new EmbedBuilder().setColor(0x5865f2).setTitle(title).setDescription(content),
      ];
      if (mentionAll) payload.content = '@everyone';
    } else {
      payload.content = mentionAll ? `@everyone\n${content}` : content;
    }

    payload.allowedMentions = mentionAll ? { parse: ['everyone', 'roles', 'users'] } : { parse: [] };

    try {
      const sent = await channel.send(payload);
      await mod.log(interaction, {
        action: '봇 공지 전송',
        target: null,
        reason: content.slice(0, 200),
        extra: `${channel}`,
        color: 0x5865f2,
      });
      return interaction.editReply(`${channel} 에 보냈습니다. [바로가기](${sent.url})`);
    } catch (err) {
      return interaction.editReply(`전송에 실패했습니다: ${err.message}`);
    }
  },
};
