const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { db, newId } = require('../db');

// 진행 중인 추첨의 타이머 — 재시작 시 restoreAll() 로 다시 건다
const timers = new Map();

module.exports = {
  buttonPrefix: 'giveaway',

  data: new SlashCommandBuilder()
    .setName('추첨')
    .setDescription('참가 버튼을 눌러 응모하는 추첨을 엽니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName('상품').setDescription('추첨 상품').setRequired(true))
    .addIntegerOption((o) =>
      o
        .setName('시간')
        .setDescription('몇 분 뒤에 추첨할지 (1 ~ 10080분)')
        .setMinValue(1)
        .setMaxValue(10080)
        .setRequired(true),
    )
    .addIntegerOption((o) =>
      o
        .setName('인원')
        .setDescription('당첨자 수 (기본 1명)')
        .setMinValue(1)
        .setMaxValue(50),
    ),

  async execute(interaction) {
    const prize = interaction.options.getString('상품');
    const minutes = interaction.options.getInteger('시간');
    const winnerCount = interaction.options.getInteger('인원') ?? 1;

    const id = newId();
    const endAt = Date.now() + minutes * 60_000;

    const embed = buildEmbed({ prize, winnerCount, endAt, ended: 0 }, 0, interaction.user);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`giveaway:${id}`)
        .setLabel('참가하기')
        .setStyle(ButtonStyle.Success),
    );

    await interaction.reply({ embeds: [embed], components: [row], withResponse: true });
    const sent = await interaction.fetchReply();

    db.prepare(
      `INSERT INTO giveaways (id, guild_id, channel_id, message_id, host_id, prize, winner_count, end_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      interaction.guild.id,
      interaction.channel.id,
      sent.id,
      interaction.user.id,
      prize,
      winnerCount,
      endAt,
    );

    schedule(interaction.client, id, endAt);
  },

  /** 버튼 처리 — customId: giveaway:<id> */
  async handleButton(interaction) {
    const id = interaction.customId.split(':')[1];
    const giveaway = db.prepare('SELECT * FROM giveaways WHERE id = ?').get(id);

    if (!giveaway || giveaway.ended) {
      return interaction.reply({
        content: '이미 끝난 추첨입니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const already = db
      .prepare('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?')
      .get(id, interaction.user.id);

    let notice;
    if (already) {
      db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(
        id,
        interaction.user.id,
      );
      notice = '참가를 취소했습니다.';
    } else {
      db.prepare('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)').run(
        id,
        interaction.user.id,
      );
      notice = '참가했습니다! 결과를 기다려주세요.';
    }

    const count = countEntries(id);
    const host = await interaction.client.users.fetch(giveaway.host_id).catch(() => null);
    await interaction.update({
      embeds: [buildEmbed(giveaway, count, host)],
    });
    await interaction.followUp({ content: notice, flags: MessageFlags.Ephemeral });
  },

  /** 봇 시작 시 호출 — 아직 안 끝난 추첨의 타이머를 다시 건다. */
  restoreAll(client) {
    const rows = db.prepare('SELECT id, end_at FROM giveaways WHERE ended = 0').all();
    for (const row of rows) schedule(client, row.id, row.end_at);
    if (rows.length > 0) console.log(`추첨: 진행 중이던 ${rows.length}건 복원`);
  },
};

function countEntries(id) {
  return db.prepare('SELECT COUNT(*) AS c FROM giveaway_entries WHERE giveaway_id = ?').get(id).c;
}

function schedule(client, id, endAt) {
  clearTimeout(timers.get(id));
  const delay = Math.max(0, endAt - Date.now());

  // setTimeout 은 약 24.8일이 최대라 그보다 길면 나눠서 건다
  const MAX_DELAY = 2_000_000_000;
  if (delay > MAX_DELAY) {
    timers.set(id, setTimeout(() => schedule(client, id, endAt), MAX_DELAY));
    return;
  }
  timers.set(id, setTimeout(() => finish(client, id).catch(console.error), delay));
}

async function finish(client, id) {
  timers.delete(id);
  const giveaway = db.prepare('SELECT * FROM giveaways WHERE id = ?').get(id);
  if (!giveaway || giveaway.ended) return;

  db.prepare('UPDATE giveaways SET ended = 1 WHERE id = ?').run(id);

  const entries = db
    .prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?')
    .all(id)
    .map((r) => r.user_id);

  const channel = await client.channels.fetch(giveaway.channel_id).catch(() => null);
  if (!channel?.isTextBased()) return;

  // Fisher-Yates 로 섞고 앞에서 필요한 만큼 뽑는다
  for (let i = entries.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [entries[i], entries[j]] = [entries[j], entries[i]];
  }
  const winners = entries.slice(0, giveaway.winner_count);

  const resultEmbed = new EmbedBuilder()
    .setColor(winners.length ? 0x57f287 : 0x99aab5)
    .setTitle('추첨 결과')
    .setDescription(`**상품:** ${giveaway.prize}`)
    .addFields(
      { name: '참가자', value: `${entries.length}명`, inline: true },
      {
        name: `당첨자 (${winners.length}명)`,
        value: winners.length ? winners.map((w) => `<@${w}>`).join('\n') : '참가자가 없어 무효 처리되었습니다.',
      },
    );

  await channel.send({ embeds: [resultEmbed] }).catch(() => {});

  // 원래 메시지의 버튼을 없앤다
  const message = await channel.messages.fetch(giveaway.message_id).catch(() => null);
  if (message) {
    const host = await client.users.fetch(giveaway.host_id).catch(() => null);
    await message
      .edit({
        embeds: [buildEmbed({ ...giveaway, ended: 1 }, entries.length, host)],
        components: [],
      })
      .catch(() => {});
  }

  if (winners.length) {
    await channel.send(`${winners.map((w) => `<@${w}>`).join(' ')} 축하합니다! `).catch(() => {});
  }
}

function buildEmbed(giveaway, entryCount, host) {
  const embed = new EmbedBuilder()
    .setColor(giveaway.ended ? 0x99aab5 : 0xeb459e)
    .setTitle(giveaway.ended ? '추첨 종료' : '추첨 진행 중')
    .setDescription(`**상품:** ${giveaway.prize}`)
    .addFields(
      { name: '당첨 인원', value: `${giveaway.winnerCount ?? giveaway.winner_count}명`, inline: true },
      { name: '참가자', value: `${entryCount}명`, inline: true },
      {
        name: giveaway.ended ? '종료 시각' : '마감',
        value: `<t:${Math.floor((giveaway.endAt ?? giveaway.end_at) / 1000)}:R>`,
        inline: true,
      },
    );
  if (host) embed.setFooter({ text: `주최: ${host.displayName ?? host.username}` });
  return embed;
}
