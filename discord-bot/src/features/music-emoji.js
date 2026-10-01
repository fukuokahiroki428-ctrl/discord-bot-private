// 시루봇의 진행 막대 그림(assets/siru/*.png, MIT)을 이 봇의 "앱 이모지" 로 올려 둔다.
//
// 시루봇은 자기 서버에 올린 이모지를 ID 로 쓰는데, 그 이모지는 시루봇만 쓸 수 있다.
// 디스코드는 봇마다 자기 이모지(앱 이모지, 최대 2000개)를 둘 수 있어서, 같은 그림을 우리 봇에 올려 쓴다.
// 봇이 켜질 때 한 번 확인하고, 없는 것만 올린다. 실패하면 글자 막대로 대신한다 (music-format.js).
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', '..', 'assets', 'siru');
// 화면에서 부르는 이름 -> 그림 파일
const FILES = {
  start_black: 'progress_start_black',
  start_single: 'progress_start_single',
  start_white: 'progress_start_white',
  bar_white: 'progress_bar_white',
  bar_black: 'progress_bar_black',
  end_middle_white: 'progress_end_middle_white',
  end_white: 'progress_end_white',
  end_black: 'progress_end_black',
};

let ready = null; // { key: '<:siru_...:id>' }

function progress() {
  return ready;
}

async function setup(client) {
  try {
    const manager = client.application?.emojis;
    if (!manager) throw new Error('앱 이모지를 쓸 수 없는 discord.js 판입니다');
    const have = await manager.fetch();
    const out = {};
    for (const [key, file] of Object.entries(FILES)) {
      const name = `siru_${file}`;
      let e = have.find((x) => x.name === name);
      if (!e) {
        const png = path.join(DIR, `${file}.png`);
        if (!fs.existsSync(png)) throw new Error(`${file}.png 가 없습니다`);
        e = await manager.create({ attachment: png, name });
      }
      out[key] = `<:${e.name}:${e.id}>`;
    }
    ready = out;
    console.log('   음악: 진행 막대 이모지 준비 (시루봇 그림)');
  } catch (err) {
    ready = null;
    console.warn(`   음악: 진행 막대 이모지를 못 올려 글자 막대를 씁니다 — ${err.message}`);
  }
}

module.exports = { setup, progress };
