const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const music = require('../features/music');
const { getQueue } = music;
const library = require('../features/library');
const keeper = require('../features/voice-keeper');

const REPEAT = {
  off: QueueRepeatMode.OFF,
  track: QueueRepeatMode.TRACK,
  queue: QueueRepeatMode.QUEUE,
  autoplay: QueueRepeatMode.AUTOPLAY,
};

const REPEAT_SAID = {
  off: '반복을 껐습니다. 대기열이 끝나면 멈춥니다.',
  track: '이 곡을 무한 반복합니다.',
  queue: '대기열 전체를 돌려가며 무한 반복합니다.',
  autoplay:
    '자동 재생을 켰습니다. 대기열이 비면 방금 튼 곡과 비슷한 곡을 이어서 찾아 틉니다.\n' +
    '음원 출처에 따라 이어붙일 곡을 못 찾을 수도 있습니다.',
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('음악')
    .setDescription('재생 중인 음악을 조작합니다.')
    .addSubcommand((s) => s.setName('정지').setDescription('재생을 멈추고 음성 채널에서 나갑니다.'))
    .addSubcommand((s) => s.setName('스킵').setDescription('현재 곡을 건너뜁니다.'))
    .addSubcommand((s) => s.setName('일시정지').setDescription('재생을 잠시 멈춥니다.'))
    .addSubcommand((s) => s.setName('다시재생').setDescription('멈춘 재생을 이어갑니다.'))
    .addSubcommand((s) => s.setName('대기열').setDescription('대기 중인 곡 목록을 봅니다.'))
    .addSubcommand((s) => s.setName('섞기').setDescription('대기열 순서를 무작위로 섞습니다.'))
    .addSubcommand((s) =>
      s.setName('보관함').setDescription('music 폴더에 들어있는 음원 목록을 봅니다.'),
    )
    .addSubcommand((s) =>
      s
        .setName('볼륨')
        .setDescription('볼륨을 조절합니다.')
        .addIntegerOption((o) =>
          o
            .setName('크기')
            .setDescription('0 ~ 100')
            .setMinValue(0)
            .setMaxValue(100)
            .setRequired(true),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('반복')
        .setDescription('무한 재생을 켜고 끕니다.')
        .addStringOption((o) =>
          o
            .setName('방식')
            .setDescription('무엇을 반복할지')
            .setRequired(true)
            .addChoices(
              { name: '끄기', value: 'off' },
              { name: '이 곡만 무한 반복', value: 'track' },
              { name: '대기열 전체를 돌려가며 무한 반복', value: 'queue' },
              { name: '자동 재생 (끝나면 비슷한 곡을 이어서)', value: 'autoplay' },
            ),
        ),
    )
    .addSubcommand((s) => s.setName('이전').setDescription('바로 앞에 튼 곡으로 돌아갑니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    // 보관함은 재생 중이 아니어도 볼 수 있다
    if (sub === '보관함') {
      const tracks = library.scan(true);
      const totalMB = tracks.reduce((sum, t) => sum + t.size, 0) / 1024 / 1024;

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('음원 보관함')
        .setDescription(
          tracks.length === 0
            ? [
                '보관함이 비어 있습니다.',
                '',
                `아래 폴더에 mp3·flac·m4a 같은 음원 파일을 넣으면 자동으로 인식합니다.`,
                `\`${library.MUSIC_DIR}\``,
                '',
                '넣은 뒤 `/재생`에서 제목을 치면 자동완성으로 뜹니다.',
              ].join('\n')
            : tracks
                .slice(0, 20)
                .map((t, i) => `${i + 1}. ${t.folder ? `\`${t.folder}/\` ` : ''}${t.title}`)
                .join('\n'),
        )
        .setFooter({
          text:
            tracks.length === 0
              ? '폴더 경로는 위를 참고하세요'
              : `총 ${tracks.length}곡 · ${totalMB.toFixed(1)} MB` +
                (tracks.length > 20 ? ` (20곡까지 표시)` : ''),
        });

      return interaction.reply({ embeds: [embed] });
    }

    const queue = getQueue(interaction.guild.id);

    if (!queue || !queue.currentTrack) {
      return interaction.reply({
        content: '지금 재생 중인 음악이 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    // 대기열·정보 조회를 뺀 조작 명령은 같은 음성 채널에 있어야 한다
    const readOnly = sub === '대기열';
    if (!readOnly) {
      const myVoice = interaction.member.voice?.channelId;
      if (myVoice !== queue.channel?.id) {
        return interaction.reply({
          content: '봇과 같은 음성 채널에 있어야 조작할 수 있습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
    }

    switch (sub) {
      case '정지': {
        const stay = keeper.get(interaction.guild.id);
        queue.delete();
        if (stay) {
          // 대기 상주 중이면 곧바로 다시 붙는다 (감시자를 1분 기다리지 않게)
          keeper.connect(interaction.client, interaction.guild.id, stay.channel_id).catch(() => {});
          return interaction.reply('재생을 멈췄습니다. 대기 상주 중이라 채널에는 남아 있습니다.');
        }
        return interaction.reply('재생을 멈추고 나갑니다.');
      }

      case '스킵': {
        const title = queue.currentTrack.title;
        queue.node.skip();
        return interaction.reply(`건너뜀: **${title}**`);
      }

      case '일시정지':
        if (queue.node.isPaused()) {
          return interaction.reply({
            content: '이미 멈춰 있습니다.',
            flags: MessageFlags.Ephemeral,
          });
        }
        queue.node.pause();
        return interaction.reply('일시정지했습니다.');

      case '다시재생':
        if (!queue.node.isPaused()) {
          return interaction.reply({
            content: '이미 재생 중입니다.',
            flags: MessageFlags.Ephemeral,
          });
        }
        queue.node.resume();
        return interaction.reply('다시 재생합니다.');

      case '섞기':
        queue.tracks.shuffle();
        return interaction.reply(`대기열 ${queue.tracks.size}곡을 섞었습니다.`);

      case '반복': {
        const mode = interaction.options.getString('방식');
        queue.setRepeatMode(REPEAT[mode]);
        return interaction.reply(REPEAT_SAID[mode]);
      }

      case '이전': {
        if (!queue.history.previousTrack) {
          return interaction.reply({
            content: '앞에 튼 곡이 없습니다.',
            flags: MessageFlags.Ephemeral,
          });
        }
        await queue.history.back();
        return interaction.reply('앞 곡으로 돌아갑니다.');
      }

      case '볼륨': {
        if (music.qualityMode(interaction.guild.id) === 'pure') {
          return interaction.reply({
            content: [
              '지금은 **최고 음질** 이라 볼륨을 조절할 수 없습니다.',
              '소리를 손대지 않고 그대로 내보내고 있기 때문입니다.',
              '',
              '볼륨을 쓰려면 `/음악설정 음질 방식:보통` 으로 바꾸거나,',
              '각자 디스코드에서 봇을 우클릭해 소리를 조절하세요.',
            ].join('\n'),
            flags: MessageFlags.Ephemeral,
          });
        }
        const volume = interaction.options.getInteger('크기');
        queue.node.setVolume(volume);
        return interaction.reply(`볼륨을 ${volume}% 로 맞췄습니다.`);
      }

      case '대기열': {
        const tracks = queue.tracks.toArray();
        const lines = tracks
          .slice(0, 10)
          .map((t, i) => `${i + 1}. ${t.title} — ${t.duration}`)
          .join('\n');

        const embed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle('대기열')
          .setDescription(
            `**지금 재생 중**\n${queue.currentTrack.title} — ${queue.currentTrack.duration}` +
              (lines ? `\n\n**다음 곡**\n${lines}` : '\n\n대기 중인 곡이 없습니다.'),
          );

        if (tracks.length > 10) {
          embed.setFooter({ text: `그 외 ${tracks.length - 10}곡 더 있음` });
        }
        return interaction.reply({ embeds: [embed] });
      }

      default:
        return interaction.reply({
          content: '알 수 없는 하위 명령입니다.',
          flags: MessageFlags.Ephemeral,
        });
    }
  },
};
