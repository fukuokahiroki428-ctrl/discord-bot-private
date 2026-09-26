const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const learn = require('../features/learn');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('잊어')
    .setDescription('가르친 말을 잊게 합니다. 내가 가르친 것만 (메시지 관리 권한이 있으면 전부).')
    .addStringOption((o) => o.setName('말').setDescription('잊게 할 말').setRequired(true).setMaxLength(100).setAutocomplete(true)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused();
    const rows = learn.list(interaction.guild.id, typed).slice(0, 25);
    await interaction.respond(rows.map((r) => ({ name: `${r.keyword} (${r.n})`.slice(0, 100), value: r.keyword.slice(0, 100) })));
  },

  async execute(interaction) {
    const word = interaction.options.getString('말');
    const canAll = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);
    const n = learn.forget(interaction.guild.id, word, interaction.user.id, canAll);
    return interaction.reply({
      content: n ? `🧹 **${learn.norm(word)}** 대답 ${n}개를 잊었어요.` : canAll ? '그런 말은 배운 적이 없어요.' : '내가 가르친 대답이 없어요. (남이 가르친 것은 메시지 관리 권한이 있어야 지울 수 있습니다)',
      flags: MessageFlags.Ephemeral,
    });
  },
};
