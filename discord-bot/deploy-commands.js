require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('.env 에 DISCORD_TOKEN 과 CLIENT_ID 가 필요합니다.');
  process.exit(1);
}

// 슬래시 명령(src/commands)과 우클릭 앱 명령(src/context)을 함께 등록한다.
// 디스코드는 둘을 한 목록으로 받으므로 나눠 보내면 뒤에 보낸 쪽만 남는다.
const commands = [];
let slashCount = 0;
let contextCount = 0;

for (const [dir, bump] of [
  [path.join(__dirname, 'src', 'commands'), () => (slashCount += 1)],
  [path.join(__dirname, 'src', 'context'), () => (contextCount += 1)],
]) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const command = require(path.join(dir, file));
    if ('data' in command && 'execute' in command) {
      commands.push(command.data.toJSON());
      bump();
    }
  }
}

const rest = new REST().setToken(DISCORD_TOKEN);

/**
 * 봇이 들어가 있는 서버 전부에 등록한다.
 * 전역 등록은 반영까지 최대 1시간이 걸려서, 서버마다 따로 넣는 쪽이 훨씬 빠르다.
 * .env 에 GUILD_ID 를 적어두면 그 서버에만 넣는다 (테스트용).
 */
async function targetGuilds() {
  if (GUILD_ID?.trim()) {
    return { guilds: [{ id: GUILD_ID.trim(), name: '(.env 지정)' }], pinned: true };
  }
  const guilds = await rest.get(Routes.userGuilds()).catch(() => null);
  return { guilds: guilds ?? [], pinned: false };
}

// 서버가 이만큼을 넘으면 서버별 등록을 포기하고 전역으로 간다.
// 서버마다 PUT 을 한 번씩 보내는데, 디스코드가 이걸 세게 제한해서
// 수십 곳만 되어도 중간에 막히고 일부 서버만 갱신되는 상태가 된다.
const GUILD_LIMIT = 20;

async function deployGlobal(rest) {
  const data = await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log(`${data.length}개를 전역 등록했습니다.`);
  console.log('전역 등록은 반영까지 최대 1시간 걸립니다. 그 뒤에는 모든 서버에서 보입니다.');
  return data;
}

(async () => {
  try {
    const { guilds, pinned } = await targetGuilds();

    // 서버가 많으면 서버별 등록이 오히려 해가 된다
    if (!pinned && guilds.length > GUILD_LIMIT) {
      console.log(
        `서버가 ${guilds.length}곳입니다. 서버마다 등록하면 디스코드 제한에 걸리므로 전역으로 등록합니다.`,
      );
      await deployGlobal(rest);

      // 예전에 서버별로 넣어둔 것이 남아 있으면 목록이 두 벌로 보인다
      let cleaned = 0;
      for (const guild of guilds) {
        const had = await rest
          .get(Routes.applicationGuildCommands(CLIENT_ID, guild.id))
          .catch(() => []);
        if (!had.length) continue;
        await rest
          .put(Routes.applicationGuildCommands(CLIENT_ID, guild.id), { body: [] })
          .catch(() => {});
        cleaned += 1;
      }
      if (cleaned) console.log(`서버별로 남아 있던 옛 명령어를 ${cleaned}곳에서 치웠습니다.`);
      return;
    }

    if (guilds.length === 0) {
      console.log('봇이 들어가 있는 서버가 없습니다. 먼저 봇을 서버에 초대해주세요.');
      console.log('전역으로 등록합니다 (반영까지 최대 1시간).');
      const data = await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
      console.log(`${data.length}개 명령어를 전역 등록했습니다.`);
      return;
    }

    console.log(
      `명령어 ${slashCount}개 + 우클릭 ${contextCount}개를 서버 ${guilds.length}곳에 등록합니다${pinned ? ' (.env 지정)' : ''}...`,
    );

    let ok = 0;
    for (const guild of guilds) {
      try {
        const data = await rest.put(Routes.applicationGuildCommands(CLIENT_ID, guild.id), {
          body: commands,
        });
        console.log(`  · ${guild.name} — ${data.length}개`);
        ok += 1;
      } catch (err) {
        // 봇이 나갔거나 applications.commands 권한 없이 초대된 서버
        console.log(`  ! ${guild.name} — 실패: ${String(err.message).slice(0, 100)}`);
      }
    }

    // 전역에 남은 옛 명령어를 지운다. 안 지우면 목록에 두 벌이 겹쳐 보인다.
    const global = await rest.get(Routes.applicationCommands(CLIENT_ID)).catch(() => []);
    if (global.length) {
      await rest.put(Routes.applicationCommands(CLIENT_ID), { body: [] });
      console.log(`전역에 남아 있던 옛 명령어 ${global.length}개를 정리했습니다.`);
    }

    console.log(`\n서버 ${ok}/${guilds.length}곳 완료. 디스코드에서 Ctrl+R 로 새로고침하세요.`);
    if (ok < guilds.length) {
      console.log('실패한 서버는 봇을 다시 초대해야 합니다 (초대 링크에 applications.commands 포함 필요).');
    }
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
})();

