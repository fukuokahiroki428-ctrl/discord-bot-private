const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../db');

const PLACEHOLDER_HELP = [
  '`{유저}` — 멘션 (예: @홍길동)',
  '`{이름}` — 닉네임만',
  '`{서버}` — 서버 이름',
  '`{인원}` — 현재 서버 인원 수',
].join('\n');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('환영설정')
    .setDescription('새 멤버가 들어왔을 때 보낼 인사말을 설정합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('켜기')
        .setDescription('환영 인사를 켜고 채널과 메시지를 정합니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('인사말을 보낼 채널')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        )
        .addStringOption((o) =>
          o.setName('메시지').setDescription('인사말 ({유저}, {이름}, {서버}, {인원} 사용 가능)'),
        )
        .addRoleOption((o) =>
          o.setName('자동역할').setDescription('입장 시 자동으로 줄 역할 (선택)'),
        ),
    )
    .addSubcommand((sub) => sub.setName('끄기').setDescription('환영 인사를 끕니다.'))
    .addSubcommand((sub) => sub.setName('확인').setDescription('현재 설정을 봅니다.'))
    .addSubcommand((sub) =>
      sub.setName('미리보기').setDescription('설정된 인사말을 나에게 보내봅니다.'),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === '켜기') {
      const channel = interaction.options.getChannel('채널');
      const message =
        interaction.options.getString('메시지') ??
        '{유저} 님, **{서버}** 에 오신 것을 환영합니다! (현재 {인원}번째 멤버)';
      const role = interaction.options.getRole('자동역할');

      // 봇이 그 채널에 말할 수 있는지 확인
      const me = interaction.guild.members.me;
      if (!channel.permissionsFor(me).has(PermissionFlagsBits.SendMessages)) {
        return interaction.reply({
          content: `${channel} 에 메시지를 보낼 권한이 없습니다. 채널 권한을 확인해주세요.`,
          flags: MessageFlags.Ephemeral,
        });
      }

      if (role) {
        if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return interaction.reply({
            content: '자동 역할을 주려면 봇에게 **역할 관리** 권한이 필요합니다.',
            flags: MessageFlags.Ephemeral,
          });
        }
        if (me.roles.highest.comparePositionTo(role) <= 0) {
          return interaction.reply({
            content: `${role} 역할이 봇 역할보다 위에 있어 줄 수 없습니다. 서버 설정에서 봇 역할을 더 위로 올려주세요.`,
            flags: MessageFlags.Ephemeral,
          });
        }
      }

      setConfig(guildId, {
        welcome_channel: channel.id,
        welcome_message: message,
        welcome_role: role?.id ?? null,
      });

      return interaction.reply({
        content: [
          `환영 인사를 켰습니다.`,
          `채널: ${channel}`,
          role ? `자동 역할: ${role}` : null,
          `메시지: ${message}`,
          '',
          `사용 가능한 치환어:\n${PLACEHOLDER_HELP}`,
        ]
          .filter(Boolean)
          .join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '끄기') {
      setConfig(guildId, { welcome_channel: null, welcome_role: null });
      return interaction.reply({ content: '환영 인사를 껐습니다.', flags: MessageFlags.Ephemeral });
    }

    const config = getConfig(guildId);

    if (sub === '확인') {
      if (!config.welcome_channel) {
        return interaction.reply({
          content: '환영 인사가 꺼져 있습니다. `/환영설정 켜기`로 켜주세요.',
          flags: MessageFlags.Ephemeral,
        });
      }
      return interaction.reply({
        content: [
          `상태: **켜짐**`,
          `채널: <#${config.welcome_channel}>`,
          config.welcome_role ? `자동 역할: <@&${config.welcome_role}>` : '자동 역할: 없음',
          `메시지: ${config.welcome_message}`,
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '미리보기') {
      if (!config.welcome_channel) {
        return interaction.reply({
          content: '먼저 `/환영설정 켜기`로 설정해주세요.',
          flags: MessageFlags.Ephemeral,
        });
      }
      const preview = render(config.welcome_message, interaction.member);
      return interaction.reply({ content: preview, flags: MessageFlags.Ephemeral });
    }
  },
};

/** 치환어를 실제 값으로 바꾼다. */
function render(template, member) {
  return template
    .replaceAll('{유저}', `${member}`)
    .replaceAll('{이름}', member.displayName)
    .replaceAll('{서버}', member.guild.name)
    .replaceAll('{인원}', String(member.guild.memberCount));
}

module.exports.render = render;
