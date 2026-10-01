const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { getVoiceConnection } = require('../voice');
const music = require('../features/music');
const keeper = require('../features/voice-keeper');
const store = require('../features/music-store');

// 원래는 /음악 안에 있었다. 그런데 디스코드는 하위 명령마다 권한을 따로 줄 수 없어서,
// /음악 이 모두에게 보이는 이상 관리자 전용인 것들까지 목록에 떴다.
// 일반 멤버가 눌러보고 거절당하는 일이 없도록 아예 갈라냈다.
module.exports = {
  data: new SlashCommandBuilder()
    .setName('음악설정')
    .setDescription('음악 기능의 서버 설정입니다. (서버 관리 권한)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName('대기상주')
        .setDescription('음성 채널에 계속 머무르게 합니다.')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 내가 있는 음성 채널')
            .addChannelTypes(ChannelType.GuildVoice),
        ),
    )
    .addSubcommand((s) =>
      s.setName('대기해제').setDescription('대기 상주를 끄고 음성 채널에서 나갑니다.'),
    )
    .addSubcommand((s) =>
      s
        .setName('음질')
        .setDescription('소리가 끊기거나 뭉갤 때 바꿔봅니다.')
        .addStringOption((o) =>
          o
            .setName('방식')
            .setDescription('무엇을 우선할지')
            .setRequired(true)
            .addChoices(
              { name: '최고 음질 (손대지 않고 그대로 내보냄, 볼륨 조절 불가)', value: 'pure' },
              { name: '보통 (볼륨 조절 가능)', value: 'normal' },
            ),
        ),
    )
    // 아래 셋은 시루봇(SiruBOT, MIT)의 /설정 (DJ 역할 · 명령어 채널 · 컨트롤러) 을 따른 것
    .addSubcommand((s) =>
      s
        .setName('dj역할')
        .setDescription('DJ 역할을 정합니다. 정하면 멈춤·반복·볼륨 등은 DJ·관리자·혼자 있는 사람만 씁니다.')
        .addRoleOption((o) => o.setName('역할').setDescription('비우면 DJ 역할을 풉니다 (모두 쓸 수 있음)')),
    )
    .addSubcommand((s) =>
      s
        .setName('명령채널')
        .setDescription('음악 명령어를 이 채널에서만 쓰게 합니다.')
        .addChannelOption((o) =>
          o.setName('채널').setDescription('비우면 풉니다 (어디서나 씀)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('컨트롤러')
        .setDescription('곡이 바뀔 때마다 재생 컨트롤러를 채팅에 띄울지 정합니다.')
        .addBooleanOption((o) => o.setName('켜기').setDescription('켜기 / 끄기').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('지금 설정을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === '대기상주') {
      const channel = interaction.options.getChannel('채널') ?? interaction.member.voice?.channel;
      if (!channel) {
        return interaction.reply({
          content: '음성 채널에 들어가 있거나, `채널` 옵션으로 지정해주세요.',
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.deferReply();
      keeper.enable(guildId, channel.id, interaction.user.id);

      // 지금 음악이 나오고 있으면, 곡이 끝나거나 사람이 없어도 나가지 않게 바로 바꿔 둔다.
      // (안 그러면 곡이 끝날 때 한 번 나갔다가 1분 뒤 다시 들어온다)
      const queue = music.getQueue(guildId);
      if (queue) {
        queue.options.leaveOnEnd = false;
        queue.options.leaveOnEmpty = false;
      }
      const result = await keeper.connect(interaction.client, guildId, channel.id);

      if (!result.ok) {
        return interaction.editReply(
          `설정은 저장했지만 지금은 들어가지 못했습니다: ${result.reason}\n` +
            '1분마다 다시 시도하니, 문제를 고치면 알아서 들어갑니다.',
        );
      }

      return interaction.editReply(
        [
          `${channel} 에 대기 상주합니다.`,
          '',
          '• 사람이 없어도, 음악이 끝나도 나가지 않습니다',
          '• 연결이 끊기면 자동으로 다시 들어옵니다 (1분마다 확인)',
          '• 봇을 껐다 켜도 이 설정은 유지됩니다',
          '',
          '끄려면 `/음악설정 대기해제` 를 쓰세요.',
        ].join('\n'),
      );
    }

    if (sub === '대기해제') {
      const wasOn = keeper.disable(guildId);
      music.getQueue(guildId)?.delete();
      getVoiceConnection(guildId)?.destroy();

      return interaction.reply(
        wasOn ? '대기 상주를 끄고 음성 채널에서 나갔습니다.' : '대기 상주가 켜져 있지 않았습니다.',
      );
    }

    if (sub === '음질') {
      const mode = interaction.options.getString('방식');
      music.setQualityMode(guildId, mode);

      return interaction.reply(
        mode === 'pure'
          ? [
              '**최고 음질**로 바꿨습니다.',
              '',
              '소리를 풀었다 다시 묶지 않고 원본 그대로 내보냅니다.',
              '음질 손실이 없고 CPU 도 거의 안 씁니다 — 끊김에도 가장 강합니다.',
              '대신 `/음악 볼륨` 이 듣지 않습니다. 각자 디스코드에서 봇 소리를 조절하세요.',
              '',
              '지금 재생 중인 곡이 있으면 **다음 곡부터** 적용됩니다.',
            ].join('\n')
          : [
              '**보통**으로 바꿨습니다. `/음악 볼륨` 을 쓸 수 있습니다.',
              '',
              '볼륨을 조절하려면 소리를 풀었다 다시 묶어야 해서 CPU 를 더 씁니다.',
              '끊기거나 뭉개지면 최고 음질로 바꿔보세요.',
              '',
              '지금 재생 중인 곡이 있으면 **다음 곡부터** 적용됩니다.',
            ].join('\n'),
      );
    }

    if (sub === 'dj역할') {
      const role = interaction.options.getRole('역할');
      store.saveSettings(guildId, { djRoleId: role?.id ?? null });
      return interaction.reply({
        content: role
          ? `🎧 DJ 역할을 ${role} 로 정했습니다.\n멈춤·반복·볼륨·탐색·삭제·이동·섞기·필터·강제 건너뛰기는 DJ 역할·관리자·음성 채널에 혼자 있는 사람만 쓸 수 있습니다.\n건너뛰기는 자기 곡이면 바로, 남의 곡이면 투표로 넘깁니다.`
          : '🎧 DJ 역할을 풀었습니다. 누구나 모든 음악 명령어를 씁니다.',
        allowedMentions: { parse: [] },
      });
    }

    if (sub === '명령채널') {
      const channel = interaction.options.getChannel('채널');
      store.saveSettings(guildId, { textChannelId: channel?.id ?? null });
      return interaction.reply(
        channel
          ? `💬 음악 명령어는 이제 ${channel} 에서만 쓸 수 있습니다. (음악 채널은 언제나 됩니다)`
          : '💬 명령 채널을 풀었습니다. 어느 채널에서나 음악 명령어를 씁니다.',
      );
    }

    if (sub === '컨트롤러') {
      const on = interaction.options.getBoolean('켜기');
      store.saveSettings(guildId, { controller: on });
      return interaction.reply(
        on
          ? '🎛️ 곡이 바뀔 때마다 재생 컨트롤러를 띄웁니다.'
          : '🎛️ 재생 컨트롤러를 띄우지 않습니다. 필요하면 `/음악 컨트롤러` 로 불러오세요. (음악 채널 패널은 그대로 움직입니다)',
      );
    }

    // 확인
    const stay = keeper.status(interaction.client, guildId);
    const cfg = store.settings(guildId);
    return interaction.reply({
      content: [
        `음질: ${music.qualityMode(guildId) === 'pure' ? '최고 음질 (볼륨 조절 불가)' : '보통'}`,
        stay.enabled ? `대기 상주: <#${stay.channelId}> — ${keeper.describe(stay)}` : '대기 상주: 꺼짐',
        `DJ 역할: ${cfg.djRoleId ? `<@&${cfg.djRoleId}>` : '없음 (누구나)'}`,
        `명령 채널: ${cfg.textChannelId ? `<#${cfg.textChannelId}>` : '어디서나'}`,
        `재생 컨트롤러: ${cfg.controller ? '켜짐' : '꺼짐'}`,
        `추천곡 자동재생: ${cfg.related ? '켜짐' : '꺼짐'} (\`/음악 추천곡\`)`,
      ].join('\n'),
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};
