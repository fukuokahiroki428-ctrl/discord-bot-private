const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { db } = require('../db');
const lv = require('../features/leveling');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('레벨설정')
    .setDescription('레벨 기능을 설정합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('켜기')
        .setDescription('레벨 기능을 켭니다.')
        .addChannelOption((o) =>
          o
            .setName('알림채널')
            .setDescription('레벨업 알림을 보낼 채널 (비우면 레벨업한 채널에 보냄)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) => s.setName('끄기').setDescription('레벨 기능을 끕니다.'))
    .addSubcommand((s) =>
      s
        .setName('경험치')
        .setDescription('메시지당 주는 경험치와 쿨다운을 정합니다.')
        .addIntegerOption((o) =>
          o.setName('최소').setDescription('최소 XP (기본 15)').setMinValue(1).setMaxValue(200),
        )
        .addIntegerOption((o) =>
          o.setName('최대').setDescription('최대 XP (기본 25)').setMinValue(1).setMaxValue(200),
        )
        .addIntegerOption((o) =>
          o
            .setName('쿨다운')
            .setDescription('같은 사람에게 다시 줄 때까지 초 (기본 60)')
            .setMinValue(0)
            .setMaxValue(3600),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('역할추가')
        .setDescription('특정 레벨에 도달하면 줄 역할을 정합니다.')
        .addIntegerOption((o) =>
          o.setName('레벨').setDescription('도달 레벨').setMinValue(1).setMaxValue(500).setRequired(true),
        )
        .addRoleOption((o) => o.setName('역할').setDescription('줄 역할').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('역할삭제')
        .setDescription('레벨 역할 설정을 뺍니다.')
        .addIntegerOption((o) =>
          o.setName('레벨').setDescription('뺄 레벨').setMinValue(1).setMaxValue(500).setRequired(true),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('채널제외')
        .setDescription('이 채널에서는 경험치를 주지 않습니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        )
        .addBooleanOption((o) => o.setName('해제').setDescription('제외를 풀려면 True')),
    )
    .addSubcommand((s) =>
      s
        .setName('초기화')
        .setDescription('한 사람 또는 전체의 경험치를 지웁니다.')
        .addUserOption((o) => o.setName('대상').setDescription('비우면 서버 전체'))
        .addBooleanOption((o) =>
          o.setName('전체확인').setDescription('전체를 지우려면 True 를 넣어 확인'),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('현재 설정을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    switch (sub) {
      case '켜기': {
        const channel = interaction.options.getChannel('알림채널');
        lv.setConfig(guildId, { enabled: 1, announce_channel: channel?.id ?? null });
        return interaction.reply({
          content:
            '레벨 기능을 켰습니다. 이제 채팅할 때마다 경험치가 쌓입니다.\n' +
            (channel ? `레벨업 알림: ${channel}` : '레벨업 알림은 레벨업한 채널에 보냅니다.'),
          ...hidden,
        });
      }

      case '끄기':
        lv.setConfig(guildId, { enabled: 0 });
        return interaction.reply({
          content: '레벨 기능을 껐습니다. 쌓인 경험치는 그대로 남아 있습니다.',
          ...hidden,
        });

      case '경험치': {
        const min = interaction.options.getInteger('최소');
        const max = interaction.options.getInteger('최대');
        const cooldown = interaction.options.getInteger('쿨다운');

        const config = lv.getConfig(guildId);
        const newMin = min ?? config.xp_min;
        const newMax = max ?? config.xp_max;

        if (newMin > newMax) {
          return interaction.reply({
            content: `최소(${newMin})가 최대(${newMax})보다 클 수 없습니다.`,
            ...hidden,
          });
        }

        const patch = { xp_min: newMin, xp_max: newMax };
        if (cooldown !== null) patch.cooldown_sec = cooldown;
        lv.setConfig(guildId, patch);

        const after = lv.getConfig(guildId);
        return interaction.reply({
          content:
            `메시지당 **${after.xp_min}~${after.xp_max} XP**, 쿨다운 **${after.cooldown_sec}초** 로 맞췄습니다.\n` +
            '쿨다운은 도배로 레벨을 올리는 것을 막아줍니다.',
          ...hidden,
        });
      }

      case '역할추가': {
        const level = interaction.options.getInteger('레벨');
        const role = interaction.options.getRole('역할');
        const me = interaction.guild.members.me;

        if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
          return interaction.reply({
            content: '봇에게 **역할 관리** 권한이 없어 역할을 줄 수 없습니다.',
            ...hidden,
          });
        }
        if (role.managed) {
          return interaction.reply({ content: `${role} 은 봇/연동 전용 역할이라 쓸 수 없습니다.`, ...hidden });
        }
        if (me.roles.highest.comparePositionTo(role) <= 0) {
          return interaction.reply({
            content: `${role} 이 봇 역할보다 위에 있어 지급할 수 없습니다. 봇 역할을 더 위로 올려주세요.`,
            ...hidden,
          });
        }

        db.prepare(
          'INSERT INTO level_roles (guild_id, level, role_id) VALUES (?, ?, ?) ' +
            'ON CONFLICT(guild_id, level) DO UPDATE SET role_id = excluded.role_id',
        ).run(guildId, level, role.id);

        return interaction.reply({
          content: `레벨 **${level}** 달성 시 ${role} 역할을 줍니다.\n낮은 레벨 역할도 함께 유지됩니다.`,
          ...hidden,
        });
      }

      case '역할삭제': {
        const level = interaction.options.getInteger('레벨');
        const info = db
          .prepare('DELETE FROM level_roles WHERE guild_id = ? AND level = ?')
          .run(guildId, level);
        return interaction.reply({
          content: info.changes
            ? `레벨 ${level} 의 역할 설정을 뺐습니다.`
            : `레벨 ${level} 에 설정된 역할이 없습니다.`,
          ...hidden,
        });
      }

      case '채널제외': {
        const channel = interaction.options.getChannel('채널') ?? interaction.channel;
        const undo = interaction.options.getBoolean('해제') ?? false;

        if (undo) {
          db.prepare('DELETE FROM level_ignored WHERE guild_id = ? AND channel_id = ?').run(
            guildId,
            channel.id,
          );
          return interaction.reply({ content: `${channel} 에서 다시 경험치를 줍니다.`, ...hidden });
        }

        db.prepare('INSERT OR IGNORE INTO level_ignored (guild_id, channel_id) VALUES (?, ?)').run(
          guildId,
          channel.id,
        );
        return interaction.reply({ content: `${channel} 에서는 경험치를 주지 않습니다.`, ...hidden });
      }

      case '초기화': {
        const user = interaction.options.getUser('대상');
        if (user) {
          db.prepare('DELETE FROM levels WHERE guild_id = ? AND user_id = ?').run(guildId, user.id);
          return interaction.reply({ content: `${user.tag} 님의 경험치를 지웠습니다.`, ...hidden });
        }

        if (!interaction.options.getBoolean('전체확인')) {
          return interaction.reply({
            content:
              '[주의] 서버 **전체**의 경험치를 지우려는 것 같습니다. 되돌릴 수 없습니다.\n' +
              '정말이라면 `전체확인`옵션을 True 로 넣어 다시 실행해주세요.',
            ...hidden,
          });
        }

        const info = db.prepare('DELETE FROM levels WHERE guild_id = ?').run(guildId);
        return interaction.reply({
          content: `서버 전체 경험치를 지웠습니다. (${info.changes}명)`,
          ...hidden,
        });
      }

      case '확인': {
        const config = lv.getConfig(guildId);
        const roles = lv.allLevelRoles(guildId);
        const ignored = db
          .prepare('SELECT channel_id FROM level_ignored WHERE guild_id = ?')
          .all(guildId);

        return interaction.reply({
          content: [
            `**상태:** ${config.enabled ? '켜짐' : '꺼짐'}`,
            `**경험치:** 메시지당 ${config.xp_min}~${config.xp_max} XP (쿨다운 ${config.cooldown_sec}초)`,
            `**레벨업 알림:** ${config.announce_channel ? `<#${config.announce_channel}>` : '레벨업한 채널'}`,
            `**레벨 역할:** ${roles.length ? roles.map((r) => `Lv.${r.level} → <@&${r.role_id}>`).join(', ') : '없음'}`,
            `**제외 채널:** ${ignored.length ? ignored.map((r) => `<#${r.channel_id}>`).join(' ') : '없음'}`,
          ].join('\n'),
          ...hidden,
        });
      }

      default:
        return interaction.reply({ content: '알 수 없는 하위 명령입니다.', ...hidden });
    }
  },
};
