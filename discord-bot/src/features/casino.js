// 도박 게임의 규칙만 모아둔 곳.
//
// 화면 만들기와 지갑 처리는 여기 없다. 규칙만 있어야 숫자를 시험할 수 있고,
// "안내에 적힌 확률" 과 "실제로 도는 확률" 이 어긋나지 않는다.
//
// 모든 무작위는 economy.pick 을 쓴다 (예측 불가능한 난수).
const { pick } = require('./economy');

// ── 슬롯 ────────────────────────────────────────────────────
// 릴 세 개. 자주 나오는 그림일수록 배당이 낮다.
// weight 는 그 그림이 릴에 몇 칸 있는지 (합이 100 이라 그대로 확률 %).
//
// 배당은 눈대중으로 정하면 안 된다. 처음에 두 개 맞는 것에 후하게 줬더니
// 돌려주는 비율이 120% 가 나와서, 오래 할수록 거는 쪽이 버는 구조가 됐다.
// 아래 숫자는 확률에 배당을 곱해 더한 값이 95% 근처가 되도록 맞춘 것이다.
//
//   세 개 맞을 확률 = (weight/100)^3
//   두 개만 맞을 확률 = 3 * (weight/100)^2 * (1 - weight/100)
//
// 체리·레몬은 두 개 맞아도 배당이 없다. 너무 자주 나와서 여기에 배당을 주면
// 그것만으로 전체가 뒤집힌다.
const SLOT_SYMBOLS = [
  { name: '체리', weight: 30, three: 6, two: 0 },
  { name: '레몬', weight: 25, three: 12, two: 0 },
  { name: '수박', weight: 20, three: 20, two: 1 },
  { name: '종', weight: 13, three: 45, two: 1.5 },
  { name: '별', weight: 8, three: 120, two: 3 },
  { name: '칠', weight: 4, three: 500, two: 8 },
];

/** 배당표만 보고 돌려주는 비율을 계산한다 (시뮬레이션 없이). */
function slotRTP(symbols = SLOT_SYMBOLS) {
  const total = symbols.reduce((a, s) => a + s.weight, 0);
  return symbols.reduce((sum, s) => {
    const p = s.weight / total;
    return sum + p ** 3 * s.three + 3 * p ** 2 * (1 - p) * s.two;
  }, 0);
}

const SLOT_TOTAL = SLOT_SYMBOLS.reduce((a, s) => a + s.weight, 0);

function spinReel() {
  let n = pick(SLOT_TOTAL);
  for (const s of SLOT_SYMBOLS) {
    if (n < s.weight) return s;
    n -= s.weight;
  }
  return SLOT_SYMBOLS[0];
}

/**
 * 슬롯 한 판.
 * @returns { reels, multiplier, label }  multiplier 는 건 돈의 몇 배를 돌려받는지 (0 = 꽝)
 */
function slot() {
  const reels = [spinReel(), spinReel(), spinReel()];
  const [a, b, c] = reels;

  if (a.name === b.name && b.name === c.name) {
    return { reels, multiplier: a.three, label: `${a.name} 세 개` };
  }
  // 두 개만 같아도 조금 돌려준다 (앞의 둘 또는 뒤의 둘)
  const pairName =
    a.name === b.name ? a.name : b.name === c.name ? b.name : a.name === c.name ? a.name : null;
  if (pairName) {
    const sym = SLOT_SYMBOLS.find((s) => s.name === pairName);
    // 배당이 없는 그림은 두 개 맞아도 꽝이다. 괜히 이긴 것처럼 보이지 않게 한다.
    if (sym.two > 0) return { reels, multiplier: sym.two, label: `${pairName} 두 개` };
  }
  return { reels, multiplier: 0, label: '꽝' };
}

// ── 홀짝 ────────────────────────────────────────────────────
// 주사위 두 개의 합. 정확히 반반이지만 배당이 1.95 배라 그만큼이 집 몫이다.
const ODD_EVEN_PAYOUT = 1.95;

function oddEven(choice) {
  const dice = [pick(6) + 1, pick(6) + 1];
  const sum = dice[0] + dice[1];
  const isOdd = sum % 2 === 1;
  const won = (choice === '홀') === isOdd;
  return { dice, sum, result: isOdd ? '홀' : '짝', multiplier: won ? ODD_EVEN_PAYOUT : 0 };
}

// ── 바카라 ──────────────────────────────────────────────────
// 실제 규칙 그대로. 카드 합의 끝자리가 9에 가까운 쪽이 이긴다.
// 뱅커가 조금 유리하도록 규칙이 짜여 있어서, 뱅커에 걸어 이기면 5% 를 뗀다.
const BACCARAT_PAYOUT = { 플레이어: 2, 뱅커: 1.95, 타이: 9 };

function drawCard() {
  // 1~13 중 10 이상은 0 으로 친다
  const rank = pick(13) + 1;
  return { rank, value: rank >= 10 ? 0 : rank };
}

const point = (cards) => cards.reduce((a, c) => a + c.value, 0) % 10;

function baccarat(choice) {
  const player = [drawCard(), drawCard()];
  const banker = [drawCard(), drawCard()];

  let p = point(player);
  let b = point(banker);

  // 어느 쪽이든 8 이나 9 면 그대로 끝 (내추럴)
  const natural = p >= 8 || b >= 8;

  if (!natural) {
    // 플레이어는 5 이하면 한 장 더
    let third = null;
    if (p <= 5) {
      third = drawCard();
      player.push(third);
      p = point(player);
    }

    // 뱅커 규칙: 플레이어가 안 뽑았으면 5 이하일 때 뽑고,
    // 뽑았으면 그 카드에 따라 달라진다 (실제 바카라 표 그대로)
    const bankerDraws = (() => {
      if (!third) return b <= 5;
      const t = third.value;
      if (b <= 2) return true;
      if (b === 3) return t !== 8;
      if (b === 4) return t >= 2 && t <= 7;
      if (b === 5) return t >= 4 && t <= 7;
      if (b === 6) return t === 6 || t === 7;
      return false; // 7 이상이면 안 뽑는다
    })();

    if (bankerDraws) {
      banker.push(drawCard());
      b = point(banker);
    }
  }

  const winner = p > b ? '플레이어' : b > p ? '뱅커' : '타이';
  // 타이가 나오면 플레이어·뱅커에 건 돈은 돌려준다 (잃지 않는다)
  const multiplier =
    winner === choice ? BACCARAT_PAYOUT[choice] : winner === '타이' && choice !== '타이' ? 1 : 0;

  return { player, banker, playerPoint: p, bankerPoint: b, winner, multiplier, natural };
}

// ── 주사위 대결 ─────────────────────────────────────────────
// 봇과 주사위를 굴려 큰 쪽이 이긴다. 비기면 돌려받는다.
function diceDuel() {
  const mine = pick(6) + 1 + (pick(6) + 1);
  const bot = pick(6) + 1 + (pick(6) + 1);
  return {
    mine,
    bot,
    multiplier: mine > bot ? 2 : mine === bot ? 1 : 0,
    result: mine > bot ? '승' : mine === bot ? '무' : '패',
  };
}

module.exports = {
  SLOT_SYMBOLS,
  slotRTP,
  ODD_EVEN_PAYOUT,
  BACCARAT_PAYOUT,
  slot,
  oddEven,
  baccarat,
  diceDuel,
  point,
};
