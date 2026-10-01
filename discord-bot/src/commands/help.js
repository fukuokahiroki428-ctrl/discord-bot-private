const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

// 명령어를 묶어서 보여줄 분류. 여기 없는 명령어는 '기타'로 들어간다.
const GROUPS = [
  { title: '환영 · 역할', names: ['환영설정', '역할패널', '역할', '음성역할', '상점'] },
  { title: '보안', names: ['보안'] },
  { title: '서버 홍보 · 스레드', names: ['범프알림', '스레드', '임베드'] },
  { title: '가르치기 · 자동응답', names: ['배워', '잊어', '자동응답'] },
  { title: '레벨', names: ['레벨', '레벨랭킹', '레벨설정'] },
  { title: '음악 · 시청', names: ['재생', '검색', '음악', '즐겨찾기', '플레이리스트', '가사', '음악채널', '같이보기', '음악설정'] },
  { title: '읽어주기', names: ['읽기'] },
  { title: '관리 (제재)', names: ['밴', '밴해제', '추방', '뮤트', '뮤트해제', '음성'] },
  { title: '경고 누적', names: ['경고', '경고목록', '경고취소', '경고설정'] },
  {
    title: '관리 (채널)',
    names: ['청소', '채널', '공지', '닉네임', '자동관리', '통계채널', '임시음성'],
  },
  { title: '기록', names: ['로그설정'] },
  { title: '문의 · 안내', names: ['티켓', '태그', '태그관리', '알림'] },
  { title: '작품', names: ['작품'] },
  { title: '참여', names: ['투표', '추첨', '출석', '출석랭킹', '생일'] },
  { title: '재미', names: ['주사위', '뽑기', '가위바위보', '끝말잇기', '운세'] },
  { title: '화폐 · 게임', names: ['지갑', '도박', '낚시', '강화'] },
  { title: '자잘한 것', names: ['익명', '잠수', '타자변환', '이모지', '이모지추가', '고정메시지'] },
  { title: 'AI', names: ['대화', '대화초기화'] },
  { title: '정보', names: ['통계', '유저정보', '서버정보', '아바타', 'ping', '안녕', '도움말'] },
  { title: '서버 설정', names: ['서버설정', '진단', '봇으로'] },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('도움말')
    .setDescription('이 봇이 할 수 있는 것을 모두 봅니다.')
    .addStringOption((o) =>
      o.setName('명령어').setDescription('특정 명령어의 자세한 사용법').setAutocomplete(true),
    ),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    const hits = [...interaction.client.commands.keys()]
      .filter((name) => name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((name) => ({ name: `/${name}`, value: name }));
    await interaction.respond(hits);
  },

  async execute(interaction) {
    const commands = interaction.client.commands;
    const wanted = interaction.options.getString('명령어');

    // 특정 명령어 상세
    if (wanted) {
      const command = commands.get(wanted);
      if (!command) {
        return interaction.reply({
          content: `\`/${wanted}\`라는 명령어가 없습니다.`,
          flags: MessageFlags.Ephemeral,
        });
      }
      const json = command.data.toJSON();
      const subs = (json.options ?? []).filter((o) => o.type === 1);
      const opts = (json.options ?? []).filter((o) => o.type !== 1 && o.type !== 2);

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`/${json.name}`)
        .setDescription(json.description);

      if (subs.length) {
        embed.addFields({
          name: '하위 명령',
          value: subs.map((s) => `\`/${json.name} ${s.name}\` — ${s.description}`).join('\n'),
        });
      }
      if (opts.length) {
        embed.addFields({
          name: '옵션',
          value: opts
            .map((o) => `\`${o.name}\`${o.required ? ' (필수)' : ''} — ${o.description}`)
            .join('\n'),
        });
      }
      if (json.default_member_permissions) {
        embed.setFooter({ text: '관리 권한이 있는 사람만 쓸 수 있습니다' });
      }
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    // 전체 목록
    const used = new Set();
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('명령어 목록')
      .setDescription(
        `총 **${commands.size}개**. 자세한 사용법은 \`/도움말 명령어:<이름>\`으로 보세요.`,
      );

    for (const group of GROUPS) {
      const lines = [];
      for (const name of group.names) {
        const command = commands.get(name);
        if (!command) continue;
        used.add(name);
        lines.push(`\`/${name}\` — ${command.data.description}`);
      }
      if (lines.length) embed.addFields({ name: group.title, value: lines.join('\n') });
    }

    const rest = [...commands.keys()].filter((n) => !used.has(n));
    if (rest.length) {
      embed.addFields({
        name: '기타',
        value: rest.map((n) => `\`/${n}\` — ${commands.get(n).data.description}`).join('\n'),
      });
    }

    // 봇 자체 설정(표시·프로필·AI·연동)은 일부러 디스코드에 두지 않았다.
    // 관리자에게는 어차피 목록에 뜨는데, 서버 사람들이 쓸 것이 아니기 때문이다.
    embed.addFields({
      name: '봇 자체 설정',
      value:
        '봇 표시·프로필·AI·앱 연동은 디스코드 명령어가 아니라 **봇을 돌리는 PC** 에서 합니다.\n' +
        '`봇 관리.bat` -> **P번(제어판)**',
    });

    embed.setFooter({ text: '회색으로 안 보이는 명령어는 권한이 없어 쓸 수 없는 것입니다' });
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
