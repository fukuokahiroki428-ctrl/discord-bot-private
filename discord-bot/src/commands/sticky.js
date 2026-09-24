const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const sticky = require('../features/sticky');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('고정메시지')
    .setDescription('채널 맨 아래에 안내문이 항상 붙어 있게 합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('이 채널에 붙일 안내문을 정합니다.')
        .addStringOption((o) =>
          o
            .setName('내용')
            .setDescription('줄바꿈은 \\n 으로 넣으세요')
            .setRequired(true)
            .setMaxLength(2000),
        ),
    )
    .addSubcommand((s) => s.setName('해제').setDescription('이 채널의 고정 메시지를 뗍니다.'))
    .addSubcommand((s) => s.setName('목록').setDescription('서버의 고정 메시지를 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '설정') {
      const me = interaction.guild.members.me;
      const perms = interaction.channel.permissionsFor(me);
      const missing = [
        [PermissionFlagsBits.SendMessages, '메시지 보내기'],
        [PermissionFlagsBits.EmbedLinks, '링크 첨부'],
        [PermissionFlagsBits.ManageMessages, '메시지 관리'],
      ]
        .filter(([bit]) => !perms?.has(bit))
        .map(([, name]) => name);

      if (missing.length) {
        return interaction.reply({
          content: [
            '이 채널에서 고정 메시지를 쓸 수 없습니다.',
            `봇에게 없는 권한: **${missing.join('**, **')}**`,
            '',
            '옛 안내문을 지웠다가 다시 붙이는 방식이라 **메시지 관리** 권한이 필요합니다.',
          ].join('\n'),
          ...hidden,
        });
      }

      const content = interaction.options.getString('내용').replaceAll('\\n', '\n');
      sticky.set(interaction.channel.id, interaction.guild.id, content, interaction.user.id);

      await interaction.reply({
        content: '고정했습니다. 새 글이 올라오면 몇 초 뒤 맨 아래로 다시 내려옵니다.',
        ...hidden,
      });
      await sticky.repost(interaction.channel);
      return;
    }

    if (sub === '해제') {
      const row = sticky.clear(interaction.channel.id);
      if (!row) {
        return interaction.reply({ content: '이 채널에는 고정 메시지가 없습니다.', ...hidden });
      }
      if (row.message_id) {
        await interaction.channel.messages.delete(row.message_id).catch(() => {});
      }
      return interaction.reply({ content: '고정 메시지를 뗐습니다.', ...hidden });
    }

    const rows = sticky.list(interaction.guild.id);
    if (!rows.length) {
      return interaction.reply({ content: '이 서버에는 고정 메시지가 없습니다.', ...hidden });
    }

    return interaction.reply({
      content: [
        `고정 메시지 ${rows.length}개`,
        '',
        ...rows.map((r) => `<#${r.channel_id}> — ${r.content.replace(/\n/g, ' ').slice(0, 80)}`),
      ].join('\n'),
      ...hidden,
    });
  },
};
