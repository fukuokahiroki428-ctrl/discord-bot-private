const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  InviteTargetType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const keeper = require('../features/voice-keeper');

// 디스코드 공식 임베드 액티비티.
// 봇이 영상을 직접 송출하는 게 아니라, 음성 채널에서 액티비티를 열어주는 방식이다.
//
// 여기 적힌 ID 는 2026-08-04 에 GET /api/v9/applications/<id>/rpc 로 직접 확인했다.
// flags 에 EMBEDDED(1<<17) 와 EMBEDDED_RELEASED(1<<1) 가 모두 켜진 것만 남겼다.
// 인터넷에 도는 ID 목록에는 이미 은퇴하거나 삭제된 앱이 섞여 있어 그대로 쓰면 안 된다.
// (예: Fishington.io·Checkers 는 은퇴, Doodle Crew·Gartic Phone 은 삭제됨)
const ACTIVITIES = [
  { name: '같이 보기 (유튜브)', value: '880218394199220334' },
  { name: '포커 나이트', value: '755827207812677713' },
  { name: '체스', value: '832012774040141894' },
  { name: '워들', value: '1211781489931452447' },
  { name: '스케치 헤즈 (그림 맞히기)', value: '902271654783242291' },
  { name: '레터 리그 (단어 게임)', value: '879863686565621790' },
  { name: '블레이징 8s (카드)', value: '832025144389533716' },
  { name: '땅따먹기 (Land-io)', value: '903769130790969345' },
  { name: '퍼트 파티 (미니골프)', value: '945737671223947305' },
  { name: '보블 리그', value: '947957217959759964' },
  { name: '화이트보드', value: '1070087967294631976' },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('같이보기')
    .setDescription('음성 채널에서 다 같이 유튜브를 보거나 게임을 합니다.')
    .addStringOption((o) =>
      o
        .setName('종류')
        .setDescription('무엇을 열지 (기본: 같이 보기)')
        .addChoices(...ACTIVITIES.map((a) => ({ name: a.name, value: a.value }))),
    ),

  async execute(interaction) {
    // 내가 음성 채널에 없어도, 봇이 대기 상주 중이면 그 채널에 연다
    const voiceChannel = interaction.member.voice?.channel ?? keeper.stayChannel(interaction.guild);
    if (!voiceChannel) {
      return interaction.reply({
        content: '먼저 음성 채널에 들어가주세요. 액티비티는 음성 채널 안에서만 열립니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const chosenId = interaction.options.getString('종류') ?? ACTIVITIES[0].value;
    const activity = ACTIVITIES.find((a) => a.value === chosenId) ?? ACTIVITIES[0];

    const me = interaction.guild.members.me;
    if (!voiceChannel.permissionsFor(me).has(PermissionFlagsBits.CreateInstantInvite)) {
      return interaction.reply({
        content:
          `${voiceChannel} 에 **초대 코드 만들기** 권한이 없어 링크를 만들 수 없습니다.\n` +
          '서버 설정 → 역할 → 봇 역할에서 켜주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    // 링크를 누르는 쪽(사용자)에게 필요한 권한이다. 봇 권한과는 별개라 미리 짚어준다.
    const myPerms = voiceChannel.permissionsFor(interaction.member);
    const missing = [];
    if (!myPerms.has(PermissionFlagsBits.UseEmbeddedActivities)) missing.push('활동 사용하기');
    if (!myPerms.has(PermissionFlagsBits.SendMessages)) missing.push('메시지 보내기');

    await interaction.deferReply();

    let invite;
    try {
      invite = await voiceChannel.createInvite({
        targetType: InviteTargetType.EmbeddedApplication,
        targetApplication: activity.value,
        maxAge: 3600,
        maxUses: 0,
        reason: `${interaction.user.tag} 님이 ${activity.name} 실행`,
      });
    } catch (err) {
      return interaction.editReply(
        `액티비티 링크를 만들지 못했습니다: ${String(err.message).slice(0, 200)}`,
      );
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(activity.name)
      .setDescription(
        `${voiceChannel} 에서 열렸습니다. 아래 버튼을 눌러 참여하세요.\n` +
          '음성 채널에 들어가 있어야 화면이 보입니다. 링크는 1시간 뒤 만료됩니다.',
      )
      .addFields({
        name: '안 열리면',
        value:
          '음성 채널에 입장한 상태에서 아래쪽 **로켓 아이콘**을 눌러 직접 실행해보세요.\n' +
          '디스코드가 권장하는 방식이고, 처음 쓰는 액티비티는 한 번 **인가(승인)** 를 눌러야 합니다.',
      })
      .setFooter({ text: `${interaction.user.displayName} 님이 시작` });

    if (missing.length) {
      embed.addFields({
        name: '[주의] 권한 부족',
        value:
          `${interaction.member} 님에게 이 채널의 **${missing.join('**, **')}** 권한이 없습니다.\n` +
          '이 상태로는 액티비티가 "실행 불가" 로 뜹니다. 관리자에게 요청해주세요.',
      });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('참여하기')
        .setStyle(ButtonStyle.Link)
        .setURL(invite.url),
    );

    return interaction.editReply({ embeds: [embed], components: [row] });
  },
};
