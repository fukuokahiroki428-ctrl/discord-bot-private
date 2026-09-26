const { Events } = require('discord.js');
const security = require('../features/security');

// 보안 테러 방지 — 채널·역할 삭제, 밴 등이 몰리는지 본다 (features/security.js)
// 봇에게 "감사 로그 보기" 권한이 있어야 이 알림이 온다.
module.exports = {
  name: Events.GuildAuditLogEntryCreate,
  async execute(entry, guild) {
    await security.onAudit(entry, guild);
  },
};
