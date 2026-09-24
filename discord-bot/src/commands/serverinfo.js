const { SlashCommandBuilder, EmbedBuilder, ChannelType } = require('discord.js');

const VERIFICATION = ['없음', '낮음', '보통', '높음', '매우 높음'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('서버정보')
    .setDescription('이 서버의 정보를 봅니다.'),

  async execute(interaction) {
    const guild = interaction.guild;
    await interaction.deferReply();

    const owner = await guild.fetchOwner().catch(() => null);
    const channels = guild.channels.cache;
    const text = channels.filter((c) => c.type === ChannelType.GuildText).size;
    const voice = channels.filter(
      (c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice,
    ).size;
    const categories = channels.filter((c) => c.type === ChannelType.GuildCategory).size;

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(guild.name)
      .addFields(
        { name: '서버 ID', value: `\`${guild.id}\``, inline: true },
        { name: '소유자', value: owner ? `${owner.user.tag}` : '알 수 없음', inline: true },
        {
          name: '생성일',
          value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`,
          inline: true,
        },
        { name: '멤버', value: `${guild.memberCount}명`, inline: true },
        { name: '역할', value: `${guild.roles.cache.size - 1}개`, inline: true },
        { name: '이모지', value: `${guild.emojis.cache.size}개`, inline: true },
        {
          name: '채널',
          value: `텍스트 ${text} · 음성 ${voice} · 카테고리 ${categories}`,
          inline: true,
        },
        {
          name: '부스트',
          value: `레벨 ${guild.premiumTier} (${guild.premiumSubscriptionCount ?? 0}회)`,
          inline: true,
        },
        {
          name: '보안 수준',
          value: VERIFICATION[guild.verificationLevel] ?? '알 수 없음',
          inline: true,
        },
      );

    if (guild.iconURL()) embed.setThumbnail(guild.iconURL({ size: 256 }));
    if (guild.bannerURL()) embed.setImage(guild.bannerURL({ size: 512 }));
    if (guild.description) embed.setDescription(guild.description);

    return interaction.editReply({ embeds: [embed] });
  },
};
