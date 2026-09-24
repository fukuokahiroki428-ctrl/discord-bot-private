const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');

module.exports = {
  buttonPrefix: 'role',

  data: (() => {
    const builder = new SlashCommandBuilder()
      .setName('역할패널')
      .setDescription('버튼을 눌러 역할을 받아가는 패널을 만듭니다.')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addStringOption((o) =>
        o.setName('제목').setDescription('패널 제목').setRequired(true),
      )
      .addRoleOption((o) => o.setName('역할1').setDescription('나눠줄 역할').setRequired(true));

    // 역할 2~5번은 선택
    for (let i = 2; i <= 5; i += 1) {
      builder.addRoleOption((o) => o.setName(`역할${i}`).setDescription(`나눠줄 역할 ${i}`));
    }
    builder.addStringOption((o) => o.setName('설명').setDescription('패널 안내문 (선택)'));
    return builder;
  })(),

  async execute(interaction) {
    const me = interaction.guild.members.me;
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({
        content: '봇에게 **역할 관리** 권한이 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const title = interaction.options.getString('제목');
    const description = interaction.options.getString('설명');

    const roles = [];
    for (let i = 1; i <= 5; i += 1) {
      const role = interaction.options.getRole(`역할${i}`);
      if (role) roles.push(role);
    }

    // 봇보다 높은 역할은 줄 수 없다 — 미리 걸러서 알려준다
    const tooHigh = roles.filter((r) => me.roles.highest.comparePositionTo(r) <= 0);
    if (tooHigh.length > 0) {
      return interaction.reply({
        content:
          `다음 역할이 봇 역할보다 위에 있어 지급할 수 없습니다: ${tooHigh.join(', ')}\n` +
          '서버 설정 → 역할 에서 봇 역할을 이 역할들보다 위로 올려주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const managed = roles.filter((r) => r.managed);
    if (managed.length > 0) {
      return interaction.reply({
        content: `다음은 다른 봇/연동이 관리하는 역할이라 지급할 수 없습니다: ${managed.join(', ')}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle(title)
      .setDescription(
        description ??
          '아래 버튼을 눌러 역할을 받으세요. 이미 가지고 있으면 한 번 더 눌러 뺄 수 있습니다.',
      )
      .addFields({ name: '역할 목록', value: roles.map((r) => `• ${r}`).join('\n') });

    const rows = [];
    for (let i = 0; i < roles.length; i += 5) {
      rows.push(
        new ActionRowBuilder().addComponents(
          roles.slice(i, i + 5).map((role) =>
            new ButtonBuilder()
              .setCustomId(`role:${role.id}`)
              .setLabel(role.name.slice(0, 80))
              .setStyle(ButtonStyle.Secondary),
          ),
        ),
      );
    }

    await interaction.channel.send({ embeds: [embed], components: rows });
    return interaction.reply({
      content: `역할 패널을 만들었습니다. (역할 ${roles.length}개)`,
      flags: MessageFlags.Ephemeral,
    });
  },

  /** 버튼 처리 — customId: role:<roleId> */
  async handleButton(interaction) {
    const roleId = interaction.customId.split(':')[1];
    const role = interaction.guild.roles.cache.get(roleId);

    if (!role) {
      return interaction.reply({
        content: '역할을 찾을 수 없습니다. 삭제된 역할일 수 있습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const me = interaction.guild.members.me;
    if (me.roles.highest.comparePositionTo(role) <= 0) {
      return interaction.reply({
        content: `${role} 역할이 봇 역할보다 위에 있어 지급할 수 없습니다. 관리자에게 문의해주세요.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const member = interaction.member;
    try {
      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(role);
        return interaction.reply({
          content: `${role} 역할을 뺐습니다.`,
          flags: MessageFlags.Ephemeral,
        });
      }
      await member.roles.add(role);
      return interaction.reply({
        content: `${role} 역할을 받았습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    } catch (err) {
      return interaction.reply({
        content: `역할 변경에 실패했습니다: ${err.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
