const {
  SlashCommandBuilder, MessageFlags, PermissionFlagsBits, EmbedBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, ActionRowBuilder, ChannelType,
} = require('discord.js');

// 임베드 만들기 (Sapphire · Mimu 처럼). 입력창에 채워 넣으면 봇이 꾸민 글상자를 올린다.
const PREFIX = 'embedmk';
const LINK = /channels\/\d+\/(\d+)\/(\d+)/;

function modal(customId, title, e = {}) {
  const field = (id, label, style, max, value, required = false) => {
    const input = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(max).setRequired(required);
    if (value) input.setValue(String(value).slice(0, max));
    return new ActionRowBuilder().addComponents(input);
  };
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addComponents(
      field('title', '제목', TextInputStyle.Short, 256, e.title),
      field('desc', '내용 (굵게 **글** 등 디스코드 꾸미기 가능)', TextInputStyle.Paragraph, 4000, e.description, true),
      field('color', '색 (#5865F2 처럼, 비우면 파랑)', TextInputStyle.Short, 7, e.hexColor),
      field('image', '큰 그림 주소 (https://...)', TextInputStyle.Short, 500, e.image?.url),
      field('footer', '맨 아래 작은 글', TextInputStyle.Short, 200, e.footer?.text),
    );
}

function build(fields) {
  const get = (id) => fields.getTextInputValue(id).trim();
  const embed = new EmbedBuilder().setDescription(get('desc'));
  const color = get('color');
  embed.setColor(/^#?[0-9a-f]{6}$/i.test(color) ? parseInt(color.replace('#', ''), 16) : 0x5865f2);
  if (get('title')) embed.setTitle(get('title'));
  if (/^https?:\/\/\S+$/i.test(get('image'))) embed.setImage(get('image'));
  if (get('footer')) embed.setFooter({ text: get('footer') });
  return embed;
}

module.exports = {
  buttonPrefix: PREFIX,
  data: new SlashCommandBuilder()
    .setName('임베드')
    .setDescription('봇 이름으로 꾸민 글상자(임베드)를 올리거나 고칩니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((s) =>
      s
        .setName('만들기')
        .setDescription('새 임베드를 올립니다.')
        .addChannelOption((o) => o.setName('채널').setDescription('비우면 지금 채널').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
    )
    .addSubcommand((s) =>
      s
        .setName('수정')
        .setDescription('봇이 올린 임베드를 고칩니다.')
        .addStringOption((o) => o.setName('메시지').setDescription('메시지 링크 (우클릭 → 메시지 링크 복사)').setRequired(true)),
    ),

  async execute(interaction) {
    if (interaction.options.getSubcommand() === '만들기') {
      const channel = interaction.options.getChannel('채널') ?? interaction.channel;
      return interaction.showModal(modal(`${PREFIX}:new:${channel.id}`, '임베드 만들기'));
    }
    const m = LINK.exec(interaction.options.getString('메시지'));
    if (!m) return interaction.reply({ content: '메시지 링크가 아닙니다.', flags: MessageFlags.Ephemeral });
    const channel = await interaction.client.channels.fetch(m[1]).catch(() => null);
    const message = await channel?.messages?.fetch(m[2]).catch(() => null);
    if (!message || message.guildId !== interaction.guild.id) return interaction.reply({ content: '메시지를 찾을 수 없습니다.', flags: MessageFlags.Ephemeral });
    if (message.author.id !== interaction.client.user.id || !message.embeds[0]) {
      return interaction.reply({ content: '봇이 올린 임베드만 고칠 수 있습니다.', flags: MessageFlags.Ephemeral });
    }
    return interaction.showModal(modal(`${PREFIX}:edit:${channel.id}:${message.id}`, '임베드 수정', message.embeds[0]));
  },

  async handleModal(interaction) {
    const [, action, channelId, messageId] = interaction.customId.split(':');
    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel?.isTextBased()) return interaction.reply({ content: '채널을 찾을 수 없습니다.', flags: MessageFlags.Ephemeral });
    if (!channel.permissionsFor(interaction.member)?.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({ content: '그 채널에서 메시지 관리 권한이 있어야 합니다.', flags: MessageFlags.Ephemeral });
    }
    const embed = build(interaction.fields);
    if (action === 'edit') {
      const message = await channel.messages.fetch(messageId);
      await message.edit({ embeds: [embed] });
      return interaction.reply({ content: `고쳤습니다. ${message.url}`, flags: MessageFlags.Ephemeral });
    }
    const sent = await channel.send({ embeds: [embed] });
    return interaction.reply({ content: `올렸습니다. ${sent.url}`, flags: MessageFlags.Ephemeral });
  },
};
