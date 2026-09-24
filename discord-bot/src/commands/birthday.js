const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const bd = require('../features/birthday');

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ name: `${i + 1}월`, value: i + 1 }));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('생일')
    .setDescription('생일을 등록해두면 그날 축하해줍니다.')
    .addSubcommand((s) =>
      s
        .setName('등록')
        .setDescription('내 생일을 등록합니다.')
        .addIntegerOption((o) =>
          o.setName('월').setDescription('태어난 달').setRequired(true).addChoices(...MONTHS),
        )
        .addIntegerOption((o) =>
          o
            .setName('일')
            .setDescription('태어난 날')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(31),
        )
        .addIntegerOption((o) =>
          o
            .setName('연도')
            .setDescription('넣으면 나이도 같이 나옵니다 (안 넣어도 됩니다)')
            .setMinValue(1900)
            .setMaxValue(new Date().getFullYear()),
        ),
    )
    .addSubcommand((s) => s.setName('삭제').setDescription('등록한 생일을 지웁니다.'))
    .addSubcommand((s) =>
      s
        .setName('확인')
        .setDescription('다가오는 생일을 봅니다.')
        .addIntegerOption((o) =>
          o.setName('달').setDescription('그 달 생일만 보기').addChoices(...MONTHS),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '등록') {
      const month = interaction.options.getInteger('월');
      const day = interaction.options.getInteger('일');
      const year = interaction.options.getInteger('연도');

      if (!bd.isRealDate(month, day)) {
        return interaction.reply({ content: `${month}월 ${day}일 은 없는 날짜입니다.`, ...hidden });
      }

      bd.set(guildId, interaction.user.id, month, day, year);
      const config = bd.getConfig(guildId);

      return interaction.reply({
        content: [
          `${month}월 ${day}일 로 등록했습니다${year ? ` (${year}년생)` : ''}.`,
          config.channel_id
            ? `그날 <#${config.channel_id}> 에서 축하해드리겠습니다.`
            : '[주의] 아직 축하 채널이 없습니다. 관리자가 `/서버설정 생일 채널` 로 정해야 알림이 갑니다.',
        ].join('\n'),
        ...hidden,
      });
    }

    if (sub === '삭제') {
      const had = bd.remove(guildId, interaction.user.id);
      return interaction.reply({
        content: had ? '생일을 지웠습니다.' : '등록된 생일이 없습니다.',
        ...hidden,
      });
    }

    // 확인
    const month = interaction.options.getInteger('달');
    const rows = month ? bd.inMonth(guildId, month) : bd.upcoming(guildId, 15);

    if (!rows.length) {
      return interaction.reply({
        content: month ? `${month}월 생일인 사람이 없습니다.` : '등록된 생일이 없습니다.',
        ...hidden,
      });
    }

    const today = bd.todayKST();
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(month ? `${month}월 생일` : '다가오는 생일')
      .setDescription(
        rows
          .map((r) => {
            const isToday = r.month === today.month && r.day === today.day;
            const age = r.year ? ` · ${new Date().getFullYear() - r.year}살` : '';
            return `${r.month}월 ${r.day}일 — <@${r.user_id}>${age}${isToday ? '  <- 오늘!' : ''}`;
          })
          .join('\n'),
      );

    return interaction.reply({ embeds: [embed] });
  },
};
