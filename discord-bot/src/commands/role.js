const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('역할')
    .setDescription('멤버에게 역할을 주거나 뺍니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand((s) =>
      s
        .setName('주기')
        .setDescription('역할을 부여합니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addRoleOption((o) => o.setName('역할').setDescription('줄 역할').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('빼기')
        .setDescription('역할을 회수합니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addRoleOption((o) => o.setName('역할').setDescription('뺄 역할').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('목록')
        .setDescription('서버의 역할 목록과 인원 수를 봅니다.'),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === '목록') {
      const roles = [...interaction.guild.roles.cache.values()]
        .filter((r) => r.id !== interaction.guild.id)
        .sort((a, b) => b.position - a.position)
        .slice(0, 40);

      const me = interaction.guild.members.me;
      const lines = roles.map((r) => {
        const givable = me.roles.highest.comparePositionTo(r) > 0 && !r.managed;
        return `${givable ? '' : ''} ${r} — ${r.members.size}명`;
      });

      return interaction.reply({
        content:
          `**역할 ${roles.length}개** (= 봇이 지급 가능, = 불가)\n\n${lines.join('\n')}`.slice(
            0,
            1900,
          ),
        flags: MessageFlags.Ephemeral,
      });
    }

    const missing = mod.botMissing(interaction, PermissionFlagsBits.ManageRoles, '역할 관리하기');
    if (missing) return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('대상');
    const role = interaction.options.getRole('역할');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    if (!target) {
      return interaction.reply({
        content: '대상을 찾을 수 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const me = interaction.guild.members.me;
    if (role.managed) {
      return interaction.reply({
        content: `${role} 은 다른 봇/연동이 관리하는 역할이라 손댈 수 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    if (me.roles.highest.comparePositionTo(role) <= 0) {
      return interaction.reply({
        content: `${role} 이 봇 역할보다 위에 있어 조작할 수 없습니다. 봇 역할을 더 위로 올려주세요.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    if (
      interaction.member.id !== interaction.guild.ownerId &&
      interaction.member.roles.highest.comparePositionTo(role) <= 0
    ) {
      return interaction.reply({
        content: `${role} 이 내 역할보다 위에 있어 다룰 수 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    const has = target.roles.cache.has(role.id);

    try {
      if (sub === '주기') {
        if (has) return interaction.editReply(`${user.tag} 님은 이미 ${role} 역할을 가지고 있습니다.`);
        await target.roles.add(role, `${interaction.user.tag}: ${reason}`);
        await mod.log(interaction, {
          action: '역할 지급',
          target: user,
          reason,
          extra: `${role}`,
          color: 0x57f287,
        });
        return interaction.editReply(`**${user.tag}** 님에게 ${role} 역할을 줬습니다.`);
      }

      if (!has) return interaction.editReply(`${user.tag} 님은 ${role} 역할이 없습니다.`);
      await target.roles.remove(role, `${interaction.user.tag}: ${reason}`);
      await mod.log(interaction, {
        action: '역할 회수',
        target: user,
        reason,
        extra: `${role}`,
        color: 0xfee75c,
      });
      return interaction.editReply(`**${user.tag}** 님의 ${role} 역할을 뺐습니다.`);
    } catch (err) {
      return interaction.editReply(`처리에 실패했습니다: ${err.message}`);
    }
  },
};
