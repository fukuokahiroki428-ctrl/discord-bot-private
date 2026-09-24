const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { db, newId } = require('../db');

const NUMBER_LABEL = ['1.', '2.', '3.', '4.', '5.', '6.', '7.', '8.', '9.', '10.'];
const MAX_OPTIONS = 10;

module.exports = {
  buttonPrefix: 'poll',

  data: (() => {
    const builder = new SlashCommandBuilder()
      .setName('투표')
      .setDescription('버튼으로 참여하는 투표를 만듭니다.')
      .addStringOption((o) =>
        o.setName('질문').setDescription('투표 주제').setRequired(true),
      )
      .addStringOption((o) => o.setName('항목1').setDescription('선택지 1').setRequired(true))
      .addStringOption((o) => o.setName('항목2').setDescription('선택지 2').setRequired(true));

    for (let i = 3; i <= MAX_OPTIONS; i += 1) {
      builder.addStringOption((o) => o.setName(`항목${i}`).setDescription(`선택지 ${i}`));
    }
    builder.addBooleanOption((o) =>
      o.setName('복수선택').setDescription('여러 개 고를 수 있게 할지 (기본: 아니오)'),
    );
    return builder;
  })(),

  async execute(interaction) {
    const question = interaction.options.getString('질문');
    const multi = interaction.options.getBoolean('복수선택') ?? false;

    const options = [];
    for (let i = 1; i <= MAX_OPTIONS; i += 1) {
      const value = interaction.options.getString(`항목${i}`);
      if (value) options.push(value);
    }

    const pollId = newId();
    db.prepare(
      `INSERT INTO polls (id, guild_id, channel_id, author_id, question, options, multi)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      pollId,
      interaction.guild.id,
      interaction.channel.id,
      interaction.user.id,
      question,
      JSON.stringify(options),
      multi ? 1 : 0,
    );

    const message = await interaction.reply({
      embeds: [buildEmbed({ id: pollId, question, options, multi, closed: 0 }, [], interaction.user)],
      components: buildButtons(pollId, options, false),
      withResponse: true,
    });

    const sent = message.resource?.message ?? (await interaction.fetchReply());
    db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(sent.id, pollId);
  },

  /** 버튼 처리 — customId: poll:<pollId>:<index> 또는 poll:<pollId>:end */
  async handleButton(interaction) {
    const [, pollId, action] = interaction.customId.split(':');

    const poll = db.prepare('SELECT * FROM polls WHERE id = ?').get(pollId);
    if (!poll) {
      return interaction.reply({
        content: '이미 끝났거나 찾을 수 없는 투표입니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const options = JSON.parse(poll.options);

    if (action === 'end') {
      if (interaction.user.id !== poll.author_id) {
        return interaction.reply({
          content: '투표를 만든 사람만 마감할 수 있습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      db.prepare('UPDATE polls SET closed = 1 WHERE id = ?').run(pollId);
      const votes = getVotes(pollId);
      await interaction.update({
        embeds: [buildEmbed({ ...poll, options, closed: 1 }, votes, null)],
        components: [],
      });
      return;
    }

    if (poll.closed) {
      return interaction.reply({
        content: '이미 마감된 투표입니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const choice = Number(action);
    const userId = interaction.user.id;

    const existing = db
      .prepare('SELECT choice FROM poll_votes WHERE poll_id = ? AND user_id = ?')
      .all(pollId, userId)
      .map((r) => r.choice);

    let notice;
    if (existing.includes(choice)) {
      db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ? AND choice = ?').run(
        pollId,
        userId,
        choice,
      );
      notice = `**${options[choice]}** 선택을 취소했습니다.`;
    } else {
      if (!poll.multi) {
        db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(pollId, userId);
      }
      db.prepare('INSERT OR IGNORE INTO poll_votes (poll_id, user_id, choice) VALUES (?, ?, ?)').run(
        pollId,
        userId,
        choice,
      );
      notice = `**${options[choice]}** 에 투표했습니다.`;
    }

    const votes = getVotes(pollId);
    await interaction.update({
      embeds: [buildEmbed({ ...poll, options }, votes, null)],
      components: buildButtons(pollId, options, false),
    });
    await interaction.followUp({ content: notice, flags: MessageFlags.Ephemeral });
  },
};

function getVotes(pollId) {
  return db.prepare('SELECT choice, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY choice').all(pollId);
}

function buildEmbed(poll, voteRows, author) {
  const counts = new Array(poll.options.length).fill(0);
  for (const row of voteRows) counts[row.choice] = row.n;
  const total = counts.reduce((a, b) => a + b, 0);

  const lines = poll.options.map((option, i) => {
    const n = counts[i];
    const pct = total === 0 ? 0 : Math.round((n / total) * 100);
    const filled = Math.round(pct / 5);
    const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
    return `${NUMBER_LABEL[i]} **${option}**\n\`${bar}\` ${n}표 (${pct}%)`;
  });

  const embed = new EmbedBuilder()
    .setColor(poll.closed ? 0xed4245 : 0xfee75c)
    .setTitle(`${poll.closed ? '[마감] ' : ''}${poll.question}`)
    .setDescription(lines.join('\n\n'))
    .setFooter({
      text: [
        `총 ${total}표`,
        poll.multi ? '복수 선택 가능' : '한 개만 선택',
        poll.closed ? '마감됨' : '버튼을 눌러 투표 / 다시 누르면 취소',
      ].join(' · '),
    });

  if (author) embed.setAuthor({ name: `${author.displayName} 님의 투표` });

  if (poll.closed && total > 0) {
    const max = Math.max(...counts);
    const winners = poll.options.filter((_, i) => counts[i] === max);
    embed.addFields({
      name: '결과',
      value: `${winners.join(', ')} (${max}표)`,
    });
  }

  return embed;
}

function buildButtons(pollId, options, closed) {
  if (closed) return [];
  const rows = [];
  for (let i = 0; i < options.length; i += 5) {
    rows.push(
      new ActionRowBuilder().addComponents(
        options.slice(i, i + 5).map((option, j) =>
          new ButtonBuilder()
            .setCustomId(`poll:${pollId}:${i + j}`)
            .setLabel(option.slice(0, 80))
            .setStyle(ButtonStyle.Primary),
        ),
      ),
    );
  }
  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`poll:${pollId}:end`)
        .setLabel('투표 마감')
        .setStyle(ButtonStyle.Danger),
    ),
  );
  return rows;
}
