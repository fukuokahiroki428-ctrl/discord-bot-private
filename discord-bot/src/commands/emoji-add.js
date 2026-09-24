const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { parse } = require('./emoji');

// 원래 /이모지 가져오기 였다. /이모지 보기·목록 은 누구나 써도 되는데,
// 디스코드는 하위 명령마다 권한을 못 줘서 가져오기까지 모두에게 보였다.
module.exports = {
  data: new SlashCommandBuilder()
    .setName('이모지추가')
    .setDescription('다른 서버의 이모지를 이 서버에 가져옵니다. (표현 관리 권한)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuildExpressions)
    .addStringOption((o) =>
      o.setName('이모지').setDescription('이모지를 그대로 붙여넣으세요').setRequired(true),
    )
    .addStringOption((o) =>
      o.setName('이름').setDescription('새로 붙일 이름 (비우면 원래 이름)').setMaxLength(32),
    ),

  async execute(interaction) {
    const hidden = { flags: MessageFlags.Ephemeral };
    const parsed = parse(interaction.options.getString('이모지'));

    if (!parsed) {
      return interaction.reply({
        content: [
          '서버 이모지를 찾지 못했습니다.',
          '이모지를 **그대로 붙여넣어** 주세요. 기본 이모지(웃는 얼굴 등)는 원본 그림이 없어 가져올 수 없습니다.',
        ].join('\n'),
        ...hidden,
      });
    }

    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageGuildExpressions)) {
      return interaction.reply({
        content: '봇에게 **표현 관리** 권한이 없어 이모지를 추가할 수 없습니다.',
        ...hidden,
      });
    }
    if (interaction.guild.emojis.cache.has(parsed.id)) {
      return interaction.reply({ content: '이미 이 서버에 있는 이모지입니다.', ...hidden });
    }

    const name = (interaction.options.getString('이름') ?? parsed.name).replace(/[^A-Za-z0-9_]/g, '');
    if (name.length < 2) {
      return interaction.reply({
        content: '이름은 영문·숫자·밑줄로 두 글자 이상이어야 합니다.',
        ...hidden,
      });
    }

    await interaction.deferReply();
    try {
      const made = await interaction.guild.emojis.create({
        attachment: parsed.url,
        name,
        reason: `${interaction.user.tag} 가 가져옴`,
      });
      return interaction.editReply(`${made} 추가했습니다. \`:${made.name}:\` 로 쓸 수 있습니다.`);
    } catch (err) {
      // 자리가 꽉 찼을 때가 가장 흔하다
      const why = /Maximum number/i.test(err.message)
        ? '이 서버의 이모지 자리가 꽉 찼습니다. 부스트를 올리거나 쓰지 않는 것을 지워주세요.'
        : err.message;
      return interaction.editReply(`추가하지 못했습니다 — ${why}`);
    }
  },
};
