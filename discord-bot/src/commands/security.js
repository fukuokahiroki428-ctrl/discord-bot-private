const {
  SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const sec = require('../features/security');

const PREFIX = 'secure';
const on = (b) => (b ? '🟢 켜짐' : '⚫ 꺼짐');
const ACTION = { kick: '내보내기', timeout: '격리(24시간 타임아웃)' };

module.exports = {
  buttonPrefix: PREFIX,
  data: new SlashCommandBuilder()
    .setName('보안')
    .setDescription('레이드·테러·피싱 링크를 막고, 인증 버튼을 답니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName('확인').setDescription('보안 설정을 한눈에 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('알림채널')
        .setDescription('보안 알림을 받을 채널')
        .addChannelOption((o) => o.setName('채널').setDescription('비우면 끔').addChannelTypes(ChannelType.GuildText)),
    )
    .addSubcommand((s) =>
      s
        .setName('레이드')
        .setDescription('짧은 시간에 여럿이 몰려 들어오면 막습니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켜기/끄기').setRequired(true))
        .addIntegerOption((o) => o.setName('인원').setDescription('몇 명이 (기본 8)').setMinValue(3).setMaxValue(50))
        .addIntegerOption((o) => o.setName('초').setDescription('몇 초 안에 들어오면 (기본 10)').setMinValue(3).setMaxValue(120))
        .addStringOption((o) => o.setName('처리').setDescription('레이드 중 들어오는 사람을').addChoices({ name: '내보내기', value: 'kick' }, { name: '격리 (24시간 타임아웃)', value: 'timeout' })),
    )
    .addSubcommand((s) => s.setName('레이드해제').setDescription('레이드 모드를 지금 끝냅니다.'))
    .addSubcommand((s) =>
      s
        .setName('새계정')
        .setDescription('만든 지 얼마 안 된 계정을 막습니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켜기/끄기').setRequired(true))
        .addIntegerOption((o) => o.setName('일').setDescription('만든 지 며칠 미만이면 (기본 3)').setMinValue(1).setMaxValue(60))
        .addStringOption((o) => o.setName('처리').setDescription('어떻게').addChoices({ name: '내보내기', value: 'kick' }, { name: '격리 (24시간 타임아웃)', value: 'timeout' })),
    )
    .addSubcommand((s) =>
      s
        .setName('링크')
        .setDescription('위험한 링크를 지웁니다. (메시지 관리 권한이 있는 사람은 빼고)')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켜기/끄기').setRequired(true))
        .addBooleanOption((o) => o.setName('초대링크').setDescription('다른 서버 초대 링크 막기 (기본 예)'))
        .addBooleanOption((o) => o.setName('피싱').setDescription('디스코드·스팀 사칭, 니트로 사기 막기 (기본 예)'))
        .addBooleanOption((o) => o.setName('모든링크').setDescription('모든 링크 막기 (기본 아니오)'))
        .addIntegerOption((o) => o.setName('뮤트분').setDescription('올린 사람을 몇 분 뮤트 (0=안 함)').setMinValue(0).setMaxValue(1440)),
    )
    .addSubcommand((s) =>
      s
        .setName('테러방지')
        .setDescription('한 사람이 채널·역할 삭제, 밴을 몰아서 하면 권한을 뺏습니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켜기/끄기').setRequired(true))
        .addIntegerOption((o) => o.setName('횟수').setDescription('몇 번 (기본 3)').setMinValue(2).setMaxValue(20))
        .addIntegerOption((o) => o.setName('초').setDescription('몇 초 안에 (기본 15)').setMinValue(5).setMaxValue(300)),
    )
    .addSubcommand((s) =>
      s
        .setName('신뢰')
        .setDescription('보안 검사에서 뺄 사람 (넣기/빼기)')
        .addUserOption((o) => o.setName('대상').setDescription('사람 또는 봇').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('인증')
        .setDescription('인증 버튼을 올립니다. 문제를 풀면 역할을 줍니다.')
        .addRoleOption((o) => o.setName('역할').setDescription('인증하면 줄 역할').setRequired(true))
        .addChannelOption((o) => o.setName('채널').setDescription('비우면 지금 채널').addChannelTypes(ChannelType.GuildText))
        .addStringOption((o) => o.setName('안내').setDescription('버튼 위에 띄울 글').setMaxLength(1000)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    const cfg = sec.get(guild.id);
    const o = interaction.options;
    const hidden = { flags: MessageFlags.Ephemeral };
    const me = guild.members.me;

    if (sub === '확인') {
      const need = [
        [PermissionFlagsBits.KickMembers, '추방'],
        [PermissionFlagsBits.ModerateMembers, '타임아웃'],
        [PermissionFlagsBits.ManageMessages, '메시지 관리'],
        [PermissionFlagsBits.ManageRoles, '역할 관리'],
        [PermissionFlagsBits.ViewAuditLog, '감사 로그 보기'],
      ].filter(([b]) => !me.permissions.has(b)).map(([, n]) => n);
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('🛡️ 보안 설정')
        .addFields(
          { name: '알림 채널', value: cfg.alertChannel ? `<#${cfg.alertChannel}>` : '없음 (봇 콘솔에만 남음)' },
          { name: `레이드 방어 ${on(cfg.raid.on)}`, value: `${cfg.raid.seconds}초에 ${cfg.raid.joins}명 → ${ACTION[cfg.raid.action]}${cfg.raid.until > Date.now() ? `\n⚠️ 레이드 모드 중 (<t:${Math.floor(cfg.raid.until / 1000)}:R> 까지)` : ''}` },
          { name: `새 계정 거르기 ${on(cfg.newAcc.on)}`, value: `만든 지 ${cfg.newAcc.days}일 미만 → ${ACTION[cfg.newAcc.action]}` },
          { name: `링크 막기 ${on(cfg.links.on)}`, value: `초대 ${cfg.links.invites ? 'O' : 'X'} · 피싱 ${cfg.links.phishing ? 'O' : 'X'} · 모든 링크 ${cfg.links.all ? 'O' : 'X'} · 뮤트 ${cfg.links.timeoutMin}분` },
          { name: `테러 방지 ${on(cfg.nuke.on)}`, value: `${cfg.nuke.seconds}초에 ${cfg.nuke.limit}번 (채널·역할 삭제, 밴, 추방, 웹후크)` },
          { name: '신뢰 목록', value: cfg.trusted.length ? cfg.trusted.map((id) => `<@${id}>`).join(' ') : '없음 (서버 주인은 늘 제외)' },
          { name: '인증 역할', value: cfg.verify.roleId ? `<@&${cfg.verify.roleId}>` : '없음' },
        );
      if (need.length) embed.setFooter({ text: `봇에게 없는 권한: ${need.join(', ')} — 이 권한이 있어야 제대로 막습니다` });
      return interaction.reply({ embeds: [embed], ...hidden });
    }

    if (sub === '알림채널') {
      const ch = o.getChannel('채널');
      sec.save(guild.id, { alertChannel: ch?.id ?? null });
      return interaction.reply({ content: ch ? `보안 알림을 ${ch} 로 보냅니다.` : '보안 알림 채널을 껐습니다.', ...hidden });
    }
    if (sub === '레이드') {
      const raid = { ...cfg.raid, on: o.getBoolean('켜기'), joins: o.getInteger('인원') ?? cfg.raid.joins, seconds: o.getInteger('초') ?? cfg.raid.seconds, action: o.getString('처리') ?? cfg.raid.action };
      sec.save(guild.id, { raid });
      return interaction.reply({ content: `레이드 방어 ${on(raid.on)} — ${raid.seconds}초에 ${raid.joins}명이 들어오면 10분 동안 새로 오는 사람을 ${ACTION[raid.action]}.`, ...hidden });
    }
    if (sub === '레이드해제') {
      sec.save(guild.id, { raid: { ...cfg.raid, until: 0 } });
      return interaction.reply({ content: '레이드 모드를 끝냈습니다.', ...hidden });
    }
    if (sub === '새계정') {
      const newAcc = { on: o.getBoolean('켜기'), days: o.getInteger('일') ?? cfg.newAcc.days, action: o.getString('처리') ?? cfg.newAcc.action };
      sec.save(guild.id, { newAcc });
      return interaction.reply({ content: `새 계정 거르기 ${on(newAcc.on)} — 만든 지 ${newAcc.days}일 미만이면 ${ACTION[newAcc.action]}.`, ...hidden });
    }
    if (sub === '링크') {
      const links = {
        on: o.getBoolean('켜기'),
        invites: o.getBoolean('초대링크') ?? cfg.links.invites,
        phishing: o.getBoolean('피싱') ?? cfg.links.phishing,
        all: o.getBoolean('모든링크') ?? cfg.links.all,
        timeoutMin: o.getInteger('뮤트분') ?? cfg.links.timeoutMin,
      };
      sec.save(guild.id, { links });
      return interaction.reply({ content: `링크 막기 ${on(links.on)} — 초대 ${links.invites ? 'O' : 'X'} · 피싱 ${links.phishing ? 'O' : 'X'} · 모든 링크 ${links.all ? 'O' : 'X'}${links.timeoutMin ? ` · ${links.timeoutMin}분 뮤트` : ''}`, ...hidden });
    }
    if (sub === '테러방지') {
      const nuke = { on: o.getBoolean('켜기'), limit: o.getInteger('횟수') ?? cfg.nuke.limit, seconds: o.getInteger('초') ?? cfg.nuke.seconds };
      sec.save(guild.id, { nuke });
      const warn = me.permissions.has(PermissionFlagsBits.ViewAuditLog) ? '' : '\n⚠️ 봇에게 **감사 로그 보기** 권한이 없으면 동작하지 않습니다.';
      return interaction.reply({ content: `테러 방지 ${on(nuke.on)} — ${nuke.seconds}초에 ${nuke.limit}번이면 그 사람의 권한 역할을 뺏습니다. 봇 역할이 관리자 역할보다 위에 있어야 합니다.${warn}`, ...hidden });
    }
    if (sub === '신뢰') {
      const user = o.getUser('대상');
      const has = cfg.trusted.includes(user.id);
      sec.save(guild.id, { trusted: has ? cfg.trusted.filter((x) => x !== user.id) : [...cfg.trusted, user.id].slice(0, 50) });
      return interaction.reply({ content: has ? `${user} 을(를) 신뢰 목록에서 뺐습니다.` : `${user} 을(를) 신뢰 목록에 넣었습니다. 보안 검사를 받지 않습니다.`, ...hidden });
    }

    // 인증
    const role = o.getRole('역할');
    if (role.managed || me.roles.highest.comparePositionTo(role) <= 0) {
      return interaction.reply({ content: `봇이 ${role} 을(를) 줄 수 없습니다. 봇 역할을 더 위로 올려 주세요.`, ...hidden });
    }
    const channel = o.getChannel('채널') ?? interaction.channel;
    sec.save(guild.id, { verify: { roleId: role.id } });
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x23a55a)
          .setTitle('✅ 인증')
          .setDescription(o.getString('안내')?.replaceAll('\\n', '\n') ?? '아래 버튼을 눌러 간단한 문제를 풀면 서버를 이용할 수 있습니다.'),
      ],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}:verify`).setLabel('인증하기').setStyle(ButtonStyle.Success).setEmoji('✅'))],
    });
    return interaction.reply({ content: `${channel} 에 인증 버튼을 올렸습니다. 인증하면 ${role} 을(를) 줍니다.`, ...hidden });
  },

  async handleButton(interaction) {
    const cfg = sec.get(interaction.guild.id);
    const role = cfg.verify.roleId && interaction.guild.roles.cache.get(cfg.verify.roleId);
    if (!role) return interaction.reply({ content: '인증 역할이 설정되어 있지 않습니다. 관리자에게 알려 주세요.', flags: MessageFlags.Ephemeral });
    if (interaction.member.roles.cache.has(role.id)) return interaction.reply({ content: '이미 인증했습니다.', flags: MessageFlags.Ephemeral });
    const q = sec.question();
    // 답은 사람에게 보이지 않는 customId 에 담긴다
    return interaction.showModal(
      new ModalBuilder()
        .setCustomId(`${PREFIX}:answer:${q.answer}`)
        .setTitle('인증 문제')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('a').setLabel(`${q.text} = ? (숫자로)`).setStyle(TextInputStyle.Short).setMaxLength(4).setRequired(true),
          ),
        ),
    );
  },

  async handleModal(interaction) {
    const answer = interaction.customId.split(':')[2];
    const given = interaction.fields.getTextInputValue('a').trim();
    if (given !== answer) return interaction.reply({ content: '❌ 틀렸습니다. 버튼을 다시 눌러 새 문제를 푸세요.', flags: MessageFlags.Ephemeral });
    const cfg = sec.get(interaction.guild.id);
    const role = interaction.guild.roles.cache.get(cfg.verify.roleId);
    if (!role) return interaction.reply({ content: '인증 역할이 사라졌습니다. 관리자에게 알려 주세요.', flags: MessageFlags.Ephemeral });
    await interaction.member.roles.add(role, '인증 통과');
    return interaction.reply({ content: `✅ 인증되었습니다! ${role} 을(를) 받았습니다.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },
};
