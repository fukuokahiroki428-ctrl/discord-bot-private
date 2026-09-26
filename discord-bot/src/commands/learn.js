const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const learn = require('../features/learn');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('배워')
    .setDescription('봇에게 말을 가르칩니다. 채팅에서 "봇이름아 (말)" 하고 부르면 대답합니다.')
    .addStringOption((o) => o.setName('말').setDescription('부를 때 쓸 말 (예: 안녕)').setRequired(true).setMaxLength(100))
    .addStringOption((o) =>
      o.setName('대답').setDescription('봇의 대답. {유저} {서버} 를 쓸 수 있습니다').setRequired(true).setMaxLength(1000),
    ),

  async execute(interaction) {
    const word = interaction.options.getString('말');
    const answer = interaction.options.getString('대답');
    if (/@(everyone|here)|<@&?\d+>/.test(answer)) {
      return interaction.reply({ content: '대답에는 멘션을 넣을 수 없습니다.', flags: MessageFlags.Ephemeral });
    }
    let n;
    try {
      n = learn.teach(interaction.guild.id, word, answer, interaction.user.id);
    } catch (err) {
      return interaction.reply({ content: err.message, flags: MessageFlags.Ephemeral });
    }
    const name = interaction.guild.members.me.displayName;
    return interaction.reply({
      content: `📝 **${learn.norm(word)}** → "${answer.slice(0, 200)}" 배웠어요! (이 말의 대답 ${n}개)\n-# 채팅에 \`${name}아 ${learn.norm(word)}\` 라고 불러 보세요.`,
      allowedMentions: { parse: [] },
    });
  },
};
