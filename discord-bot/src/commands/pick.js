const { SlashCommandBuilder, MessageFlags } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('뽑기')
    .setDescription('여러 개 중에 무작위로 하나를 고릅니다.')
    .addStringOption((o) =>
      o
        .setName('후보')
        .setDescription('쉼표로 구분해서 적으세요 (예: 짜장면, 짬뽕, 볶음밥)')
        .setRequired(true)
        .setMaxLength(1000),
    )
    .addIntegerOption((o) =>
      o.setName('개수').setDescription('몇 개 뽑을지 (기본 1개)').setMinValue(1).setMaxValue(20),
    ),

  async execute(interaction) {
    const raw = interaction.options.getString('후보');
    const count = interaction.options.getInteger('개수') ?? 1;

    const items = [...new Set(raw.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];

    if (items.length < 2) {
      return interaction.reply({
        content: '후보를 2개 이상 적어주세요. 쉼표로 구분합니다.\n예: `짜장면, 짬뽕, 볶음밥`',
        flags: MessageFlags.Ephemeral,
      });
    }
    if (count > items.length) {
      return interaction.reply({
        content: `후보가 ${items.length}개뿐인데 ${count}개를 뽑을 수는 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    // Fisher-Yates 로 섞고 앞에서 뽑는다 (중복 없이)
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    const picked = items.slice(0, count);

    return interaction.reply({
      content:
        count === 1
          ? `**${picked[0]}**`
          : `${count}개 뽑았습니다\n${picked.map((p, i) => `${i + 1}. ${p}`).join('\n')}`,
      allowedMentions: { parse: [] },
    });
  },
};
