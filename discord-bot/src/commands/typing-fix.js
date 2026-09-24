const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const hangul = require('../features/hangul');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('타자변환')
    .setDescription('한/영 전환을 깜빡하고 친 글자를 되돌립니다.')
    .addStringOption((o) =>
      o
        .setName('내용')
        .setDescription('예: dkssudgktpdy -> 안녕하세요')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addBooleanOption((o) =>
      o.setName('나만보기').setDescription('나에게만 보이게 (기본: 모두에게)'),
    ),

  async execute(interaction) {
    const text = interaction.options.getString('내용');
    const onlyMe = interaction.options.getBoolean('나만보기') ?? false;
    const { direction, result } = hangul.convert(text);

    if (result === text) {
      return interaction.reply({
        content: '바꿀 것이 없습니다. 한글 자판으로 칠 수 있는 글자가 아닙니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .addFields(
        { name: '친 것', value: `\`\`\`${text}\`\`\`` },
        { name: '고친 것', value: `\`\`\`${result}\`\`\`` },
      )
      .setFooter({ text: direction });

    return interaction.reply({
      embeds: [embed],
      ...(onlyMe ? { flags: MessageFlags.Ephemeral } : {}),
    });
  },
};
