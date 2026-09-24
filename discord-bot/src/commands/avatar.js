const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { nameOf } = require('../names');

/** 우클릭 메뉴(context/avatar.js)와 함께 쓴다. */
async function buildEmbed(guild, user) {
  const member = await guild.members.fetch(user.id).catch(() => null);

  const globalAvatar = user.displayAvatarURL({ size: 1024 });
  const serverAvatar = member?.avatar ? member.displayAvatarURL({ size: 1024 }) : null;

  return new EmbedBuilder()
    .setColor(member?.displayColor || 0x5865f2)
    .setTitle(`${nameOf(user)} 의 프로필 사진`)
    .setImage(serverAvatar ?? globalAvatar)
    .setDescription(
      serverAvatar
        ? `[서버 전용 사진](${serverAvatar}) · [기본 사진](${globalAvatar})`
        : `[원본 링크](${globalAvatar})`,
    );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('아바타')
    .setDescription('프로필 사진을 크게 봅니다.')
    .addUserOption((o) => o.setName('대상').setDescription('비우면 나 자신')),

  async execute(interaction) {
    const user = interaction.options.getUser('대상') ?? interaction.user;
    return interaction.reply({ embeds: [await buildEmbed(interaction.guild, user)] });
  },

  buildEmbed,
};
