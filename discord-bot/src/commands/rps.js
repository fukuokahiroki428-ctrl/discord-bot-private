const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');

const HANDS = {
  rock: { label: '바위' },
  paper: { label: '보' },
  scissors: { label: '가위' },
};
// 이기는 관계: 키가 값을 이긴다
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

module.exports = {
  buttonPrefix: 'rps',

  data: new SlashCommandBuilder()
    .setName('가위바위보')
    .setDescription('봇과 가위바위보를 합니다.'),

  async execute(interaction) {
    const row = new ActionRowBuilder().addComponents(
      Object.entries(HANDS).map(([key, hand]) =>
        new ButtonBuilder()
          .setCustomId(`rps:${key}`)
          .setLabel(hand.label)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

    return interaction.reply({
      content: '바위보가위 무엇을 낼까요?',
      components: [row],
    });
  },

  async handleButton(interaction) {
    const mine = interaction.customId.split(':')[1];
    if (!HANDS[mine]) return;

    const keys = Object.keys(HANDS);
    const bot = keys[Math.floor(Math.random() * keys.length)];

    let result;
    if (mine === bot) result = '**비겼습니다!**';
    else if (BEATS[mine] === bot) result = '**이겼습니다!**';
    else result = '**졌습니다.**';

    return interaction.update({
      content: [
        `${interaction.user} : ${HANDS[mine].label}`,
        `봇 : ${HANDS[bot].label}`,
        '',
        result,
      ].join('\n'),
      components: [],
    });
  },
};
