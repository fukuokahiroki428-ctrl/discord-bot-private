const crypto = require('node:crypto');
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

// 오늘의 운세 · 별자리 운세 (아침별점처럼).
// 재미용이다. 같은 사람·같은 날이면 몇 번을 봐도 같은 결과가 나오도록 날짜와 ID 로 정한다.

const SIGNS = [
  ['양자리', '3/21~4/19'], ['황소자리', '4/20~5/20'], ['쌍둥이자리', '5/21~6/21'], ['게자리', '6/22~7/22'],
  ['사자자리', '7/23~8/22'], ['처녀자리', '8/23~9/22'], ['천칭자리', '9/23~10/22'], ['전갈자리', '10/23~11/22'],
  ['사수자리', '11/23~12/21'], ['염소자리', '12/22~1/19'], ['물병자리', '1/20~2/18'], ['물고기자리', '2/19~3/20'],
];
const LINES = {
  total: [
    '생각지 못한 곳에서 좋은 소식이 들어옵니다.', '서두르지 않으면 모든 일이 제자리를 찾습니다.', '작은 친절이 큰 행운으로 돌아옵니다.',
    '오늘은 한 걸음 물러서서 보는 것이 이득입니다.', '미뤄 둔 일을 끝내기 좋은 날입니다.', '새로운 사람과의 대화에서 힌트를 얻습니다.',
    '평소보다 직감이 잘 맞는 하루입니다.', '말 한마디가 분위기를 바꿉니다. 부드럽게 말하세요.', '쉬어 가는 것도 전략입니다. 무리하지 마세요.',
    '오랫동안 고민한 문제의 실마리가 보입니다.', '계획대로 되지 않아도 결과는 나쁘지 않습니다.', '주변 사람에게 도움을 청하면 쉽게 풀립니다.',
  ],
  love: ['마음을 먼저 표현하면 좋은 반응이 옵니다.', '연락이 뜸했던 사람이 먼저 다가옵니다.', '오해는 대화로 금방 풀립니다.', '혼자만의 시간도 관계에 도움이 됩니다.', '작은 선물이 큰 감동을 줍니다.', '오늘은 듣는 쪽이 되어 주세요.'],
  money: ['충동구매만 참으면 괜찮습니다.', '작은 이득이 생깁니다.', '지갑을 한 번 더 확인하세요.', '미뤄 둔 정산을 하기 좋은 날입니다.', '아끼던 것이 제값을 합니다.', '큰 결정은 내일로 미루세요.'],
  health: ['물을 자주 마시세요.', '가벼운 산책이 기분을 바꿔 줍니다.', '일찍 자는 것이 최고의 보약입니다.', '목과 어깨를 자주 풀어 주세요.', '밥을 거르지 마세요.', '오늘은 컨디션이 좋습니다.'],
};
const COLORS = ['빨강', '주황', '노랑', '초록', '하늘', '파랑', '보라', '분홍', '하양', '검정', '금색', '은색'];
const ITEMS = ['손수건', '이어폰', '따뜻한 차', '초콜릿', '볼펜', '열쇠고리', '향수', '모자', '책 한 권', '우산', '사탕', '반지'];

function todayKST() {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 날짜와 열쇠로 늘 같은 숫자들을 뽑는다 */
function seeded(key) {
  const h = crypto.createHash('sha256').update(`${todayKST()}:${key}`).digest();
  let i = 0;
  return (n) => h.readUInt16BE((i++ % 15) * 2) % n;
}

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

function reading(key) {
  const r = seeded(key);
  const score = [r(5) + 1, r(5) + 1, r(5) + 1, r(5) + 1];
  return {
    total: score[0], love: score[1], money: score[2], health: score[3],
    text: LINES.total[r(LINES.total.length)],
    loveText: LINES.love[r(LINES.love.length)],
    moneyText: LINES.money[r(LINES.money.length)],
    healthText: LINES.health[r(LINES.health.length)],
    color: COLORS[r(COLORS.length)],
    number: r(99) + 1,
    item: ITEMS[r(ITEMS.length)],
  };
}

function embedFor(title, x) {
  return new EmbedBuilder()
    .setColor(0xf0b232)
    .setTitle(title)
    .setDescription(`**종합 ${stars(x.total)}**\n${x.text}`)
    .addFields(
      { name: `애정 ${stars(x.love)}`, value: x.loveText },
      { name: `금전 ${stars(x.money)}`, value: x.moneyText },
      { name: `건강 ${stars(x.health)}`, value: x.healthText },
      { name: '행운', value: `색 **${x.color}** · 숫자 **${x.number}** · 물건 **${x.item}**` },
    )
    .setFooter({ text: `${todayKST()} · 재미로 보세요` });
}

module.exports = {
  SIGNS,
  reading,
  data: new SlashCommandBuilder()
    .setName('운세')
    .setDescription('오늘의 운세와 별자리 운세를 봅니다. (재미용)')
    .addSubcommand((s) => s.setName('오늘').setDescription('나의 오늘 운세'))
    .addSubcommand((s) =>
      s
        .setName('별자리')
        .setDescription('별자리별 오늘의 운세')
        .addStringOption((o) =>
          o
            .setName('별자리')
            .setDescription('별자리')
            .setRequired(true)
            .addChoices(...SIGNS.map(([n, d]) => ({ name: `${n} (${d})`, value: n }))),
        ),
    )
    .addSubcommand((s) => s.setName('순위').setDescription('오늘의 별자리 순위')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === '오늘') {
      const x = reading(`user:${interaction.user.id}`);
      return interaction.reply({ embeds: [embedFor(`🔮 ${interaction.member?.displayName ?? interaction.user.username} 님의 오늘 운세`, x)] });
    }
    if (sub === '별자리') {
      const name = interaction.options.getString('별자리');
      return interaction.reply({ embeds: [embedFor(`✨ ${name} 오늘의 운세`, reading(`sign:${name}`))] });
    }
    const ranked = SIGNS.map(([n]) => ({ n, x: reading(`sign:${n}`) }))
      .map((s) => ({ ...s, score: s.x.total * 4 + s.x.love + s.x.money + s.x.health + s.x.number / 100 }))
      .sort((a, b) => b.score - a.score);
    const embed = new EmbedBuilder()
      .setColor(0xf0b232)
      .setTitle(`🌅 ${todayKST()} 별자리 순위`)
      .setDescription(ranked.map((s, i) => `**${i + 1}위** ${s.n} ${stars(s.x.total)} — ${s.x.text}`).join('\n'))
      .setFooter({ text: '재미로 보세요' });
    return interaction.reply({ embeds: [embed] });
  },
};
