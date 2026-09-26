const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const wc = require('../features/wordchain');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('끝말잇기')
    .setDescription('이 채널에서 여럿이 끝말잇기를 합니다.')
    .addSubcommand((s) =>
      s
        .setName('시작')
        .setDescription('끝말잇기를 시작합니다.')
        .addStringOption((o) => o.setName('첫단어').setDescription('비우면 처음 치는 사람이 정합니다').setMaxLength(15)),
    )
    .addSubcommand((s) => s.setName('그만').setDescription('끝말잇기를 멈춥니다. (시작한 사람 또는 메시지 관리)'))
    .addSubcommand((s) => s.setName('무르기').setDescription('마지막 단어를 무릅니다. 없는 단어가 나왔을 때 (메시지 관리)'))
    .addSubcommand((s) => s.setName('규칙').setDescription('규칙을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const channelId = interaction.channel.id;
    const manager = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);

    if (sub === '규칙') {
      return interaction.reply({
        content: [
          '**끝말잇기 규칙**',
          '- 앞 단어의 끝 글자로 시작하는 한글 단어(2~15자)를 채팅에 치면 됩니다',
          '- 두음법칙 인정: 녀→여, 리→이, 라→나 …',
          '- 나온 단어는 다시 못 쓰고, 같은 사람이 연달아 칠 수 없습니다',
          `- ${wc.TURN_MS / 1000}초 안에 아무도 못 이으면 마지막으로 이은 사람이 이기고 코인을 받습니다`,
          '- 사전이 없어서 없는 단어는 사람들이 판단합니다 → `/끝말잇기 무르기`',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '시작') {
      if (wc.games.has(channelId)) return interaction.reply({ content: '이 채널은 이미 끝말잇기 중입니다.', flags: MessageFlags.Ephemeral });
      const game = wc.start(interaction.channel, interaction.user.id);
      game.starter = interaction.user.id;
      const first = interaction.options.getString('첫단어')?.trim();
      if (first) {
        if (!/^[가-힣]{2,15}$/.test(first)) {
          wc.stop(channelId);
          return interaction.reply({ content: '첫 단어는 한글 2~15자여야 합니다.', flags: MessageFlags.Ephemeral });
        }
        game.words.push(first);
        game.used.add(first);
      }
      wc.arm(game);
      return interaction.reply(
        `🔤 **끝말잇기 시작!** ${first ? `첫 단어는 **${first}** — **${wc.allowedStarts(first).join('** / **')}** (으)로 시작하는 단어를 치세요.` : '아무 단어나 치면 시작합니다.'}\n` +
          `${wc.TURN_MS / 1000}초 안에 못 이으면 마지막 사람이 이깁니다. 규칙: \`/끝말잇기 규칙\``,
      );
    }

    const game = wc.games.get(channelId);
    if (!game) return interaction.reply({ content: '이 채널에서는 끝말잇기를 하고 있지 않습니다.', flags: MessageFlags.Ephemeral });

    if (sub === '그만') {
      if (!manager && game.starter !== interaction.user.id) {
        return interaction.reply({ content: '시작한 사람이나 메시지 관리 권한이 있는 사람만 멈출 수 있습니다.', flags: MessageFlags.Ephemeral });
      }
      wc.stop(channelId);
      return interaction.reply(`끝말잇기를 멈췄습니다. 이어진 단어 ${game.words.length}개.`);
    }

    if (!manager) return interaction.reply({ content: '메시지 관리 권한이 있어야 무를 수 있습니다.', flags: MessageFlags.Ephemeral });
    const r = wc.undo(channelId);
    if (!r) return interaction.reply({ content: '무를 단어가 없습니다.', flags: MessageFlags.Ephemeral });
    return interaction.reply(
      `↩️ **${r.word}** 를 물렀습니다. ${r.prev ? `다시 **${wc.allowedStarts(r.prev).join('** / **')}** (으)로 시작하는 단어를 치세요.` : '아무 단어나 치면 됩니다.'}`,
    );
  },
};
