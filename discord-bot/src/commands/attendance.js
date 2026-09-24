const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { db, todayKST } = require('../db');

/** KST 기준 하루 전 날짜 문자열 */
function yesterdayKST() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 3600_000);
  kst.setUTCDate(kst.getUTCDate() - 1);
  return kst.toISOString().slice(0, 10);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('출석')
    .setDescription('오늘의 출석을 체크합니다. (한국 시간 기준 하루 한 번)'),

  async execute(interaction) {
    const guildId = interaction.guild.id;
    const userId = interaction.user.id;
    const today = todayKST();

    let row = db
      .prepare('SELECT * FROM attendance WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);

    if (!row) {
      db.prepare('INSERT INTO attendance (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
      row = { last_date: null, streak: 0, best_streak: 0, total: 0 };
    }

    if (row.last_date === today) {
      return interaction.reply({
        content: `오늘은 이미 출석했습니다. (연속 ${row.streak}일 · 누적 ${row.total}일)\n한국 시간 자정에 초기화됩니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const continued = row.last_date === yesterdayKST();
    const streak = continued ? row.streak + 1 : 1;
    const total = row.total + 1;
    const best = Math.max(row.best_streak, streak);

    db.prepare(
      `UPDATE attendance SET last_date = ?, streak = ?, best_streak = ?, total = ?
       WHERE guild_id = ? AND user_id = ?`,
    ).run(today, streak, best, total, guildId, userId);

    // 오늘 몇 번째 출석인지
    const rankToday = db
      .prepare('SELECT COUNT(*) AS c FROM attendance WHERE guild_id = ? AND last_date = ?')
      .get(guildId, today).c;

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('출석 완료')
      .setDescription(
        `${interaction.user} 님, ${today} 출석했습니다!` +
          (continued ? '' : row.last_date ? '\n(연속 기록이 끊겨 1일부터 다시 시작합니다)' : ''),
      )
      .addFields(
        { name: '연속 출석', value: `${streak}일`, inline: true },
        { name: '누적 출석', value: `${total}일`, inline: true },
        { name: '최고 기록', value: `${best}일`, inline: true },
      )
      .setFooter({ text: `오늘 ${rankToday}번째 출석자입니다` });

    return interaction.reply({ embeds: [embed] });
  },
};
