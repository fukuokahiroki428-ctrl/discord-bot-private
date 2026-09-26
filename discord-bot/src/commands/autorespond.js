const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const learn = require('../features/learn');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('자동응답')
    .setDescription('정해 둔 말이 채팅에 나오면 봇이 바로 답합니다. 가르치기(/배워) 설정도 여기서.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((s) =>
      s
        .setName('추가')
        .setDescription('자동응답을 만듭니다.')
        .addStringOption((o) => o.setName('말').setDescription('이 말이 나오면').setRequired(true).setMaxLength(100))
        .addStringOption((o) => o.setName('대답').setDescription('이렇게 답합니다. {유저} {멘션} {서버} {채널}, 줄바꿈 \\n').setRequired(true).setMaxLength(1500))
        .addStringOption((o) =>
          o.setName('방식').setDescription('언제 답할지 (기본: 정확히 같을 때)').addChoices(...Object.entries(learn.MODES).map(([value, name]) => ({ name, value }))),
        ),
    )
    .addSubcommand((s) =>
      s.setName('삭제').setDescription('자동응답을 지웁니다.').addStringOption((o) => o.setName('말').setDescription('지울 말').setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('자동응답과 가르친 말을 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('호출어')
        .setDescription('봇을 부르는 이름을 더하거나 뺍니다 (봇 이름·별명은 늘 됩니다).')
        .addStringOption((o) => o.setName('이름').setDescription('예: 크시').setRequired(true).setMaxLength(20)),
    )
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('가르치기·자동응답을 켜고 끄거나, 모르는 말에 AI 가 답할지 정합니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('자동응답·가르치기 전체'))
        .addBooleanOption((o) => o.setName('ai대답').setDescription('모르는 말을 부르면 AI 가 대신 답할지')),
    ),

  async autocomplete(interaction) {
    const typed = learn.norm(interaction.options.getFocused());
    await interaction.respond(
      learn.responders(interaction.guild.id).filter((r) => r.trigger.includes(typed)).slice(0, 25).map((r) => ({ name: r.trigger.slice(0, 100), value: r.trigger.slice(0, 100) })),
    );
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '추가') {
      const mode = interaction.options.getString('방식') ?? 'exact';
      try {
        learn.addResponder(guildId, interaction.options.getString('말'), interaction.options.getString('대답'), mode, interaction.user.id);
      } catch (err) {
        return interaction.reply({ content: err.message, ...hidden });
      }
      return interaction.reply({ content: `✅ "${learn.norm(interaction.options.getString('말'))}" (${learn.MODES[mode]}) 자동응답을 만들었습니다.`, ...hidden });
    }
    if (sub === '삭제') {
      const n = learn.removeResponder(guildId, interaction.options.getString('말'));
      return interaction.reply({ content: n ? '지웠습니다.' : '그런 자동응답이 없습니다.', ...hidden });
    }
    if (sub === '호출어') {
      const name = interaction.options.getString('이름').trim();
      const words = learn.settings(guildId).callWords;
      const has = words.includes(name);
      learn.saveSettings(guildId, { callWords: has ? words.filter((w) => w !== name) : [...words, name].slice(0, 10) });
      return interaction.reply({ content: has ? `"${name}" 호출어를 뺐습니다.` : `이제 "${name}아 안녕" 처럼 불러도 답합니다.`, ...hidden });
    }
    if (sub === '설정') {
      const patch = {};
      const on = interaction.options.getBoolean('켜기');
      const aiOn = interaction.options.getBoolean('ai대답');
      if (on !== null) patch.enabled = on;
      if (aiOn !== null) patch.aiFallback = aiOn;
      const s = learn.saveSettings(guildId, patch);
      return interaction.reply({ content: `자동응답·가르치기: **${s.enabled ? '켜짐' : '꺼짐'}** · 모르는 말 AI 대답: **${s.aiFallback ? '켜짐' : '꺼짐'}**`, ...hidden });
    }

    const rs = learn.responders(guildId);
    const ls = learn.list(guildId);
    const s = learn.settings(guildId);
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('자동응답 · 가르친 말')
      .addFields(
        { name: `자동응답 ${rs.length}개`, value: rs.slice(0, 20).map((r) => `\`${r.trigger}\` (${learn.MODES[r.mode]}) → ${r.answer.slice(0, 60)}`).join('\n') || '없음' },
        { name: `가르친 말 (최근 ${ls.length}개)`, value: ls.slice(0, 40).map((r) => `\`${r.keyword}\`${r.n > 1 ? `×${r.n}` : ''}`).join(' ') || '없음' },
        { name: '부르는 이름', value: [interaction.guild.members.me.displayName, ...s.callWords].join(', ') },
      )
      .setFooter({ text: `켜짐: ${s.enabled ? '예' : '아니오'} · 모르는 말 AI 대답: ${s.aiFallback ? '예' : '아니오'}` });
    return interaction.reply({ embeds: [embed], ...hidden });
  },
};
