const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { nameOf } = require('../names');

const KEY_PERMISSIONS = [
  [PermissionFlagsBits.Administrator, '관리자'],
  [PermissionFlagsBits.ManageGuild, '서버 관리'],
  [PermissionFlagsBits.ManageRoles, '역할 관리'],
  [PermissionFlagsBits.ManageChannels, '채널 관리'],
  [PermissionFlagsBits.BanMembers, '차단'],
  [PermissionFlagsBits.KickMembers, '추방'],
  [PermissionFlagsBits.ModerateMembers, '타임아웃'],
  [PermissionFlagsBits.ManageMessages, '메시지 관리'],
];

/**
 * 우클릭 메뉴(context/user-info.js)도 같은 내용을 보여줘야 해서 따로 빼두었다.
 * 우클릭 쪽은 옵션 이름이 달라 execute 를 그대로 부를 수 없다.
 */
async function buildEmbed(guild, user) {
  const member = await guild.members.fetch(user.id).catch(() => null);
  const at = (ts) => `<t:${Math.floor(ts / 1000)}:D> (<t:${Math.floor(ts / 1000)}:R>)`;

  const embed = new EmbedBuilder()
    .setColor(member?.displayColor || 0x5865f2)
    .setTitle(nameOf(user))
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: '사용자 ID', value: `\`${user.id}\``, inline: true },
      { name: '봇 여부', value: user.bot ? '봇' : '사람', inline: true },
      { name: '계정 생성', value: at(user.createdTimestamp) },
    );

  if (!member) {
    embed.setFooter({ text: '이 서버의 멤버가 아닙니다' });
    return embed;
  }

  embed.addFields({
    name: '서버 참가',
    value: member.joinedTimestamp ? at(member.joinedTimestamp) : '알 수 없음',
  });

  if (member.nickname) {
    embed.addFields({ name: '서버 별명', value: member.nickname, inline: true });
  }

  const roles = [...member.roles.cache.values()]
    .filter((r) => r.id !== guild.id)
    .sort((a, b) => b.position - a.position);

  embed.addFields({
    name: `역할 (${roles.length}개)`,
    value: roles.length ? roles.slice(0, 20).join(' ').slice(0, 1000) : '없음',
  });

  const perms = KEY_PERMISSIONS.filter(([flag]) => member.permissions.has(flag)).map(
    ([, label]) => label,
  );
  if (perms.length) {
    embed.addFields({ name: '주요 권한', value: perms.join(', ') });
  }

  if (member.isCommunicationDisabled()) {
    embed.addFields({
      name: '뮤트 중',
      value: `<t:${Math.floor(member.communicationDisabledUntilTimestamp / 1000)}:R> 해제`,
    });
  }

  if (member.premiumSinceTimestamp) {
    embed.addFields({
      name: '서버 부스트',
      value: `<t:${Math.floor(member.premiumSinceTimestamp / 1000)}:R> 부터`,
      inline: true,
    });
  }

  if (member.voice?.channel) {
    embed.addFields({ name: '접속 중', value: `${member.voice.channel}`, inline: true });
  }

  return embed;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('유저정보')
    .setDescription('멤버 정보를 봅니다.')
    .addUserOption((o) => o.setName('대상').setDescription('비우면 나 자신')),

  async execute(interaction) {
    const user = interaction.options.getUser('대상') ?? interaction.user;
    return interaction.reply({ embeds: [await buildEmbed(interaction.guild, user)] });
  },

  buildEmbed,
};
