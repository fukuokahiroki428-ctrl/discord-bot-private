const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { db } = require('../db');

// 서버 통계를 채널 이름으로 보여준다 (Statbot 방식).
// 디스코드는 채널 이름 변경에 10분당 2회 제한을 두므로 갱신 주기를 넉넉히 잡는다.
db.exec(`
  CREATE TABLE IF NOT EXISTS stat_channels (
    guild_id   TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    kind       TEXT NOT NULL,
    template   TEXT NOT NULL,
    PRIMARY KEY (guild_id, channel_id)
  );
`);

const KINDS = {
  members: { label: '전체 멤버 수', template: '멤버: {값}' },
  humans: { label: '사람만 (봇 제외)', template: '사람: {값}' },
  bots: { label: '봇 수', template: '봇: {값}' },
  online: { label: '접속 중', template: '정상 접속: {값}' },
  boosts: { label: '부스트 수', template: '부스트: {값}' },
  roles: { label: '역할 수', template: '역할: {값}' },
};

const UPDATE_MS = 10 * 60 * 1000;
// 한꺼번에 몰아 보내지 않고 이 간격으로 조금씩 나눠 보낸다
const TICK_MS = 15 * 1000;

function measure(guild, kind) {
  const members = guild.members.cache;
  switch (kind) {
    case 'members':
      return guild.memberCount;
    case 'humans':
      return members.filter((m) => !m.user.bot).size;
    case 'bots':
      return members.filter((m) => m.user.bot).size;
    case 'online':
      return members.filter((m) => m.presence && m.presence.status !== 'offline').size;
    case 'boosts':
      return guild.premiumSubscriptionCount ?? 0;
    case 'roles':
      return guild.roles.cache.size - 1;
    default:
      return 0;
  }
}

// 채널마다 마지막으로 이름을 바꾼 때. 같은 채널을 너무 자주 건드리지 않으려고 들고 있는다.
const lastRenamed = new Map();

/** 채널 하나를 갱신한다. 바꿨으면 true. */
async function refreshOne(client, row) {
  const guild = client.guilds.cache.get(row.guild_id);
  if (!guild) return false;

  const channel = guild.channels.cache.get(row.channel_id);
  if (!channel) {
    db.prepare('DELETE FROM stat_channels WHERE guild_id = ? AND channel_id = ?').run(
      row.guild_id,
      row.channel_id,
    );
    lastRenamed.delete(row.channel_id);
    return false;
  }

  const name = row.template.replaceAll('{값}', String(measure(guild, row.kind)));
  if (channel.name === name) return false;

  await channel.setName(name, '통계 채널 갱신').catch(() => {});
  lastRenamed.set(row.channel_id, Date.now());
  return true;
}

/**
 * 등록된 통계 채널 전부를 한 번에 갱신한다. (/통계채널 갱신 처럼 직접 부를 때만)
 *
 * 자동 갱신에는 쓰지 않는다. 디스코드가 채널 이름 변경을 10분에 2번으로 막는데,
 * 하나씩 기다리며 돌면 걸린 채널 하나 때문에 뒤에 있는 서버가 전부 밀린다.
 */
async function refresh(client) {
  const rows = db.prepare('SELECT * FROM stat_channels').all();
  // 서로를 막지 않도록 함께 보내고, 하나가 실패해도 나머지는 진행한다
  await Promise.allSettled(rows.map((row) => refreshOne(client, row)));
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('통계채널')
    .setDescription('멤버 수 등을 채널 이름으로 보여주는 채널을 만듭니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((s) =>
      s
        .setName('만들기')
        .setDescription('통계 채널을 새로 만듭니다.')
        .addStringOption((o) =>
          o
            .setName('종류')
            .setDescription('무엇을 보여줄지')
            .setRequired(true)
            .addChoices(
              ...Object.entries(KINDS).map(([value, k]) => ({ name: k.label, value })),
            ),
        )
        .addStringOption((o) =>
          o.setName('형식').setDescription('예: 멤버: {값}  ({값} 자리에 숫자가 들어갑니다)'),
        ),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('만들어둔 통계 채널을 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('삭제')
        .setDescription('통계 채널 등록을 뺍니다. (채널은 직접 지우세요)')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('뺄 통계 채널')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true),
        ),
    )
    .addSubcommand((s) => s.setName('갱신').setDescription('지금 바로 이름을 새로 고칩니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '만들기') {
      const me = interaction.guild.members.me;
      if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return interaction.reply({
          content: '봇에게 **채널 관리** 권한이 없습니다.',
          ...hidden,
        });
      }

      const kind = interaction.options.getString('종류');
      const template = interaction.options.getString('형식') ?? KINDS[kind].template;

      if (!template.includes('{값}')) {
        return interaction.reply({
          content: '형식에 `{값}`을 꼭 넣어주세요. 그 자리에 숫자가 들어갑니다.',
          ...hidden,
        });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      // 아무도 들어갈 수 없는 음성 채널로 만든다 — 이름만 보여주는 용도
      let channel;
      try {
        channel = await interaction.guild.channels.create({
          name: template.replaceAll('{값}', String(measure(interaction.guild, kind))),
          type: ChannelType.GuildVoice,
          position: 0,
          permissionOverwrites: [
            {
              id: interaction.guild.id,
              deny: [PermissionFlagsBits.Connect],
              allow: [PermissionFlagsBits.ViewChannel],
            },
          ],
          reason: `${interaction.user.tag} 통계 채널 생성`,
        });
      } catch (err) {
        return interaction.editReply(`채널을 만들지 못했습니다: ${err.message}`);
      }

      db.prepare(
        'INSERT INTO stat_channels (guild_id, channel_id, kind, template) VALUES (?, ?, ?, ?)',
      ).run(guildId, channel.id, kind, template);

      return interaction.editReply(
        `${channel} 통계 채널을 만들었습니다.\n` +
          '10분마다 자동으로 갱신됩니다. (디스코드가 채널 이름 변경 횟수를 제한해서 더 자주는 안 됩니다)',
      );
    }

    if (sub === '목록') {
      const rows = db.prepare('SELECT * FROM stat_channels WHERE guild_id = ?').all(guildId);
      return interaction.reply({
        content: rows.length
          ? `**통계 채널 ${rows.length}개**\n${rows
              .map((r) => `<#${r.channel_id}> — ${KINDS[r.kind]?.label ?? r.kind}`)
              .join('\n')}`
          : '만들어둔 통계 채널이 없습니다.',
        ...hidden,
      });
    }

    if (sub === '삭제') {
      const channel = interaction.options.getChannel('채널');
      const info = db
        .prepare('DELETE FROM stat_channels WHERE guild_id = ? AND channel_id = ?')
        .run(guildId, channel.id);
      return interaction.reply({
        content: info.changes
          ? `${channel} 을 통계 채널 목록에서 뺐습니다. 채널 자체는 직접 지워주세요.`
          : '그 채널은 통계 채널로 등록되어 있지 않습니다.',
        ...hidden,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await refresh(interaction.client);
    return interaction.editReply('통계 채널 이름을 새로 고쳤습니다.');
  },

  /**
   * 봇 시작 시 호출 — 주기적 갱신을 건다.
   *
   * 10분마다 전부를 한꺼번에 보내지 않고, 10분에 걸쳐 조금씩 나눠 보낸다.
   * 서버가 100곳이면 통계 채널이 수백 개가 되는데, 한 번에 몰아치면
   * 디스코드가 막아버려서 뒤쪽 서버는 영영 갱신되지 않는다.
   */
  startUpdater(client) {
    const total = db.prepare('SELECT COUNT(*) AS c FROM stat_channels').get().c;
    if (total > 0) {
      console.log(`통계채널: ${total}개 자동 갱신 시작 (${UPDATE_MS / 60000}분 주기로 나눠서)`);
    }

    const tick = async () => {
      const rows = db.prepare('SELECT * FROM stat_channels').all();
      if (!rows.length) return;

      const now = Date.now();
      // 아직 갱신할 때가 안 된 것은 건너뛴다
      const due = rows.filter((r) => now - (lastRenamed.get(r.channel_id) ?? 0) >= UPDATE_MS);
      if (!due.length) return;

      // 한 주기 안에 다 돌 수 있도록 이번 차례 몫만 처리한다
      const ticksPerCycle = Math.max(1, Math.floor(UPDATE_MS / TICK_MS));
      const batch = Math.max(2, Math.ceil(rows.length / ticksPerCycle));

      await Promise.allSettled(
        due.slice(0, batch).map((row) =>
          refreshOne(client, row).catch(() => {
            // 실패해도 다음 차례에 다시 해본다. 여기서 멈추면 안 된다.
          }),
        ),
      );
    };

    tick().catch(() => {});
    setInterval(() => tick().catch(() => {}), TICK_MS).unref();
  },

  // 점검 스크립트에서 쓴다
  refresh,
  UPDATE_MS,
  TICK_MS,
};
