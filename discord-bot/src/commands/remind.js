const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { db } = require('../db');

// 리마인더. 봇을 껐다 켜도 restoreAll() 로 타이머를 다시 건다.
db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    text       TEXT NOT NULL,
    remind_at  INTEGER NOT NULL,
    dm         INTEGER NOT NULL DEFAULT 0,
    done       INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_reminders ON reminders (done, remind_at);
`);

const timers = new Map();
const MAX_DELAY = 2_000_000_000; // setTimeout 한계(약 24.8일)를 넘기면 나눠서 건다

module.exports = {
  data: new SlashCommandBuilder()
    .setName('알림')
    .setDescription('나중에 알려달라고 예약합니다.')
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('알림을 예약합니다.')
        .addStringOption((o) =>
          o.setName('내용').setDescription('무엇을 알려줄지').setRequired(true).setMaxLength(500),
        )
        .addIntegerOption((o) =>
          o
            .setName('분')
            .setDescription('몇 분 뒤에 (1분 ~ 30일)')
            .setMinValue(1)
            .setMaxValue(43200)
            .setRequired(true),
        )
        .addBooleanOption((o) =>
          o.setName('개인메시지').setDescription('채널 대신 DM으로 받을지'),
        ),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('내가 예약한 알림을 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('취소')
        .setDescription('예약한 알림을 취소합니다.')
        .addStringOption((o) =>
          o.setName('번호').setDescription('취소할 알림').setRequired(true).setAutocomplete(true),
        ),
    ),

  async autocomplete(interaction) {
    const rows = db
      .prepare(
        'SELECT id, text, remind_at FROM reminders WHERE user_id = ? AND guild_id = ? AND done = 0 ORDER BY remind_at LIMIT 25',
      )
      .all(interaction.user.id, interaction.guild.id);
    await interaction.respond(
      rows.map((r) => ({ name: `#${r.id} — ${r.text}`.slice(0, 100), value: String(r.id) })),
    );
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === '설정') {
      const text = interaction.options.getString('내용');
      const minutes = interaction.options.getInteger('분');
      const dm = interaction.options.getBoolean('개인메시지') ?? false;
      const remindAt = Date.now() + minutes * 60_000;

      const info = db
        .prepare(
          'INSERT INTO reminders (guild_id, channel_id, user_id, text, remind_at, dm) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          interaction.guild.id,
          interaction.channel.id,
          interaction.user.id,
          text,
          remindAt,
          dm ? 1 : 0,
        );

      schedule(interaction.client, Number(info.lastInsertRowid), remindAt);

      return interaction.reply({
        content: `<t:${Math.floor(remindAt / 1000)}:R> 에 ${dm ? 'DM으로' : '이 채널에서'} 알려드리겠습니다.\n내용: ${text}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '목록') {
      const rows = db
        .prepare(
          'SELECT * FROM reminders WHERE user_id = ? AND guild_id = ? AND done = 0 ORDER BY remind_at',
        )
        .all(interaction.user.id, interaction.guild.id);

      if (rows.length === 0) {
        return interaction.reply({
          content: '예약된 알림이 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`예약된 알림 ${rows.length}개`)
        .setDescription(
          rows
            .map((r) => `**#${r.id}** <t:${Math.floor(r.remind_at / 1000)}:R> — ${r.text}`)
            .join('\n'),
        );
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const id = Number(interaction.options.getString('번호'));
    const info = db
      .prepare('UPDATE reminders SET done = 1 WHERE id = ? AND user_id = ? AND done = 0')
      .run(id, interaction.user.id);

    if (info.changes === 0) {
      return interaction.reply({
        content: '그런 알림이 없거나 이미 지났습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    clearTimeout(timers.get(id));
    timers.delete(id);
    return interaction.reply({ content: `알림 #${id} 을 취소했습니다.`, flags: MessageFlags.Ephemeral });
  },

  /** 봇 시작 시 호출 — 아직 안 보낸 알림의 타이머를 다시 건다. */
  restoreAll(client) {
    const rows = db.prepare('SELECT id, remind_at FROM reminders WHERE done = 0').all();
    for (const row of rows) schedule(client, row.id, row.remind_at);
    if (rows.length) console.log(`알림: 예약된 ${rows.length}건 복원`);
  },
};

function schedule(client, id, remindAt) {
  clearTimeout(timers.get(id));
  const delay = Math.max(0, remindAt - Date.now());
  if (delay > MAX_DELAY) {
    timers.set(id, setTimeout(() => schedule(client, id, remindAt), MAX_DELAY));
    return;
  }
  timers.set(id, setTimeout(() => fire(client, id).catch(console.error), delay));
}

async function fire(client, id) {
  timers.delete(id);
  const row = db.prepare('SELECT * FROM reminders WHERE id = ? AND done = 0').get(id);
  if (!row) return;

  db.prepare('UPDATE reminders SET done = 1 WHERE id = ?').run(id);

  const text = `**알림** — ${row.text}`;

  if (row.dm) {
    const user = await client.users.fetch(row.user_id).catch(() => null);
    if (user && (await user.send(text).catch(() => null))) return;
    // DM 이 막혀 있으면 채널로 대신 보낸다
  }

  const channel = await client.channels.fetch(row.channel_id).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send(`<@${row.user_id}> ${text}`).catch(() => {});
  }
}
