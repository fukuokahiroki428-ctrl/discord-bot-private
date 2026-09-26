// 제어판 화면. 통째로 한 장이고, 자료는 /api/state 를 불러서 그린다.
// 서버가 HTML 을 조립하지 않으므로 새로 고칠 때 깜빡이지 않는다.
const PAGE = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>봇 제어판</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin:0; background:#1a1b1e; color:#dbdee1;
         font-family:"Malgun Gothic","맑은 고딕",system-ui,sans-serif; font-size:14px; }
  a { color:#7a8cff; }

  header { background:#232428; border-bottom:1px solid #35373c; padding:14px 20px;
           display:flex; align-items:center; gap:14px; position:sticky; top:0; z-index:10; }
  header img { width:44px; height:44px; border-radius:50%; }
  header .who { flex:1; min-width:0; }
  header h1 { margin:0; font-size:17px; }
  header .meta { color:#949ba4; font-size:12px; margin-top:3px; }
  .dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:#3ba55d;
         margin-right:5px; vertical-align:middle; }

  nav { display:flex; gap:2px; padding:0 12px; background:#232428;
        border-bottom:1px solid #35373c; overflow-x:auto; position:sticky; top:73px; z-index:10; }
  nav button { background:none; border:0; color:#949ba4; padding:11px 14px; font-size:14px;
               cursor:pointer; border-bottom:2px solid transparent; white-space:nowrap; }
  nav button:hover { color:#dbdee1; }
  nav button.on { color:#fff; border-bottom-color:#5865f2; }

  main { max-width:900px; margin:0 auto; padding:18px 14px 70px; }
  section { display:none; } section.on { display:block; }

  h2 { font-size:14px; margin:22px 0 9px; color:#f2f3f5; }
  h2:first-child { margin-top:4px; }
  .card { background:#232428; border:1px solid #35373c; border-radius:8px;
          padding:14px 16px; margin-bottom:12px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; }
  .stat { background:#232428; border:1px solid #35373c; border-radius:8px; padding:12px 14px; }
  .stat .n { font-size:20px; font-weight:600; color:#fff; }
  .stat .l { color:#949ba4; font-size:12px; margin-top:2px; }

  table { width:100%; border-collapse:collapse; }
  td, th { padding:7px 4px; border-bottom:1px solid #35373c; text-align:left; font-weight:400; }
  th { color:#949ba4; font-size:12px; }
  tr:last-child td { border-bottom:none; }
  td.k { color:#949ba4; width:38%; }
  .ok { color:#3ba55d; } .no { color:#ed4245; } .dim { color:#949ba4; }

  label { display:block; margin:11px 0 4px; color:#949ba4; font-size:12px; }
  input, select, textarea { width:100%; background:#1a1b1e; color:#dbdee1; border:1px solid #3f4147;
    border-radius:4px; padding:8px; font-size:14px; font-family:inherit; }
  textarea { resize:vertical; min-height:70px; }
  button.act { background:#5865f2; color:#fff; border:0; border-radius:4px;
               padding:8px 15px; font-size:13px; cursor:pointer; margin:10px 6px 0 0; }
  button.act:hover { background:#4752c4; }
  button.act.sub { background:#3f4147; } button.act.sub:hover { background:#4e5058; }
  button.act.danger { background:#a12d30; } button.act.danger:hover { background:#c03539; }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  .row > * { margin-top:0; }

  .msg { margin-top:10px; padding:9px 12px; border-radius:4px; font-size:13px; display:none; }
  .msg.good { display:block; background:#1e3a2a; color:#7fe0a0; }
  .msg.bad  { display:block; background:#3a1e20; color:#ff9a9d; }
  .warn { background:#3a371e; color:#ecd97a; padding:9px 12px; border-radius:4px;
          margin-top:10px; font-size:13px; }

  .seg { display:inline-flex; border:1px solid #3f4147; border-radius:4px; overflow:hidden; }
  .seg button { background:#1a1b1e; color:#949ba4; border:0; padding:6px 10px; font-size:12px;
                cursor:pointer; white-space:nowrap; }
  .seg button + button { border-left:1px solid #3f4147; }
  .seg button:hover:not(:disabled) { color:#fff; }
  .seg button:disabled { opacity:.35; cursor:not-allowed; }
  .seg button.m-on.sel { background:#1e3a2a; color:#7fe0a0; }
  .seg button.m-admin.sel { background:#3a371e; color:#ecd97a; }
  .seg button.m-off.sel { background:#3a1e20; color:#ff9a9d; }
  #cList td { vertical-align:middle; }
  #cList .nm { color:#f2f3f5; font-weight:600; }
  #cList .ds { color:#949ba4; font-size:12px; margin-top:2px; }
  #cList td.sw { text-align:right; width:1%; white-space:nowrap; }
  @media (max-width:600px) { #cList td.sw { text-align:left; } #cList tr { display:block; padding:6px 0; }
    #cList td { display:block; border:0; } }

  /* 수동 조종 */
  main.wide { max-width:1200px; }
  .mc { display:grid; grid-template-columns:250px 1fr; gap:12px; height:calc(100vh - 240px); min-height:420px; }
  .mc .side { background:#232428; border:1px solid #35373c; border-radius:8px; display:flex;
              flex-direction:column; min-height:0; }
  .mc .side .top { padding:10px; border-bottom:1px solid #35373c; }
  .mc .chs { overflow-y:auto; flex:1; padding:6px; }
  .mc .cat { color:#949ba4; font-size:11px; font-weight:700; margin:10px 6px 3px; text-transform:uppercase; }
  .mc .ch { padding:5px 8px; border-radius:4px; cursor:pointer; color:#949ba4; white-space:nowrap;
            overflow:hidden; text-overflow:ellipsis; }
  .mc .ch:hover { background:#2e3035; color:#dbdee1; }
  .mc .ch.sel { background:#404249; color:#fff; }
  .mc .ch .ppl { font-size:11px; color:#80848e; padding-left:18px; white-space:normal; }
  .mc .ch .jn { float:right; font-size:11px; color:#7a8cff; }
  .mc .chat { background:#232428; border:1px solid #35373c; border-radius:8px; display:flex;
              flex-direction:column; min-width:0; min-height:0; }
  .mc .chat .head { padding:10px 14px; border-bottom:1px solid #35373c; }
  .mc .chat .head b { color:#fff; }
  #mList { flex:1; overflow-y:auto; padding:8px 0; }
  .mm { display:flex; gap:10px; padding:5px 14px; position:relative; }
  .mm:hover { background:#2a2c31; }
  .mm img.av { width:36px; height:36px; border-radius:50%; flex:none; margin-top:2px; }
  .mm .bd { min-width:0; flex:1; }
  .mm .au { color:#f2f3f5; font-weight:600; }
  .mm .au .tg { background:#5865f2; color:#fff; font-size:10px; border-radius:3px; padding:0 4px; margin-left:4px; font-weight:400; }
  .mm .tm { color:#80848e; font-size:11px; margin-left:6px; font-weight:400; }
  .mm .tx { white-space:pre-wrap; word-break:break-word; line-height:1.45; }
  .mm .tx img.em { width:20px; height:20px; vertical-align:middle; }
  .mm .rp { color:#949ba4; font-size:12px; margin-bottom:2px; }
  .mm .eb { border-left:3px solid #5865f2; background:#1e1f22; padding:5px 9px; margin-top:4px;
            border-radius:3px; font-size:12px; color:#b5bac1; }
  .mm .fl img { max-width:320px; max-height:240px; border-radius:4px; margin-top:4px; display:block; }
  .mm .rx { display:flex; flex-wrap:wrap; gap:4px; margin-top:4px; }
  .mm .rx span { background:#2b2d31; border:1px solid #3f4147; border-radius:8px; padding:1px 7px;
                 font-size:12px; cursor:pointer; }
  .mm .rx span.me { border-color:#5865f2; background:#373a6d; }
  .mm .rx img { width:16px; height:16px; vertical-align:middle; }
  .mm .tools { position:absolute; right:12px; top:-10px; display:none; background:#313338;
               border:1px solid #3f4147; border-radius:6px; }
  .mm:hover .tools { display:flex; }
  .mm .tools button { background:none; border:0; color:#b5bac1; padding:4px 7px; cursor:pointer; font-size:12px; }
  .mm .tools button:hover { color:#fff; background:#404249; }
  .mm.sel { background:#3a3c43; }
  .compose { border-top:1px solid #35373c; padding:10px 12px; }
  .compose .bar { font-size:12px; color:#949ba4; margin-bottom:6px; display:none; }
  .compose .bar.on { display:block; }
  .compose textarea { min-height:44px; max-height:200px; }
  .mc .empty { color:#949ba4; padding:30px; text-align:center; }
  dialog { background:#313338; color:#dbdee1; border:1px solid #3f4147; border-radius:8px; padding:16px;
           width:min(420px, 92vw); }
  dialog::backdrop { background:#0008; }
  .quick button { background:#1a1b1e; border:1px solid #3f4147; border-radius:4px; font-size:18px;
                  padding:4px 7px; margin:3px; cursor:pointer; }
  @media (max-width:760px) { .mc { grid-template-columns:1fr; height:auto; }
    .mc .side { max-height:260px; } .mc .chat { height:70vh; } .mm { flex-wrap:wrap; } .mm .tools { display:flex; flex-wrap:wrap; position:static; flex-basis:100%; margin-left:46px; } }

  #dTables td, #dView td, #dView th { font-size:13px; }
  #dTables tr.click { cursor:pointer; } #dTables tr.click:hover td { background:#2e3035; }
  #dView { overflow-x:auto; } #dView table { min-width:600px; } #dView td { max-width:260px; overflow:hidden;
    text-overflow:ellipsis; white-space:nowrap; font-family:Consolas,"D2Coding",monospace; }
  #log { background:#111214; border:1px solid #35373c; border-radius:6px; padding:10px;
         height:440px; overflow-y:auto; font-family:Consolas,"D2Coding",monospace; font-size:12px;
         line-height:1.55; white-space:pre-wrap; word-break:break-all; }
  #log .err { color:#ff9a9d; }
  #log .t { color:#6d6f78; }
</style></head><body>

<header>
  <img id="hAvatar" alt="">
  <div class="who">
    <h1 id="hName">불러오는 중</h1>
    <div class="meta" id="hMeta"></div>
  </div>
</header>

<nav>
  <button class="on" data-tab="home">요약</button>
  <button data-tab="presence">표시</button>
  <button data-tab="profile">프로필</button>
  <button data-tab="music">음악</button>
  <button data-tab="ai">AI</button>
  <button data-tab="get">받기</button>
  <button data-tab="stats">통계</button>
  <button data-tab="manual">수동 조종</button>
  <button data-tab="servers">서버</button>
  <button data-tab="commands">명령어</button>
  <button data-tab="data">데이터</button>
  <button data-tab="log">로그</button>
</nav>

<main>
  <section id="home" class="on">
    <div class="grid" id="stats"></div>
    <h2>도구</h2><div class="card"><table id="tools"></table></div>
    <h2>봇 관리자</h2>
    <div class="card">
      <table id="admins"></table>
      <div class="warn">여기서는 볼 수만 있습니다. 더하고 빼는 것은 <b>봇 관리.bat -&gt; B번</b>.</div>
    </div>
  </section>

  <section id="presence">
    <h2>봇 목록에 뜨는 표시</h2>
    <div class="card">
      <label>문구</label><input id="pText" placeholder="비우면 표시 없음">
      <label>종류</label>
      <select id="pType">
        <option value="playing">게임 중</option><option value="streaming">방송 중</option>
        <option value="listening">듣는 중</option><option value="watching">시청 중</option>
        <option value="competing">경쟁 중</option><option value="custom">그냥 문구만</option>
      </select>
      <label>방송 주소 (안 넣어도 됩니다. 넣으면 눌러서 갈 수 있게 됩니다 — 트위치·유튜브만)</label>
      <input id="pUrl" placeholder="비워두면 글자만 뜹니다">
      <label>접속 상태</label>
      <select id="pStatus">
        <option value="online">온라인</option><option value="idle">자리 비움</option>
        <option value="dnd">다른 용무 중</option><option value="invisible">오프라인으로 보이기</option>
      </select>
      <button class="act" onclick="savePresence()">바꾸기</button>
      <div class="msg" id="pMsg"></div>
    </div>
  </section>

  <section id="profile">
    <h2>봇 프로필</h2>
    <div class="warn">이름과 프로필 사진은 디스코드가 바꾸는 횟수를 제한합니다. 자주 바꾸면 한동안 막힙니다.</div>
    <div class="card">
      <label>이름</label>
      <div class="row"><input id="fName" style="flex:1">
        <button class="act" onclick="prof('name','fName')">바꾸기</button></div>
      <label>프로필 사진 (그림 주소)</label>
      <div class="row"><input id="fAvatar" placeholder="https://... .png" style="flex:1">
        <button class="act" onclick="prof('avatar','fAvatar')">바꾸기</button></div>
      <label>배너 (그림 주소)</label>
      <div class="row"><input id="fBanner" placeholder="https://... .png" style="flex:1">
        <button class="act" onclick="prof('banner','fBanner')">바꾸기</button></div>
      <label>소개 (나에 대하여)</label>
      <textarea id="fBio" maxlength="400"></textarea>
      <button class="act" onclick="prof('bio','fBio')">바꾸기</button>
      <div class="msg" id="fMsg"></div>
    </div>

    <h2>서버별 별명</h2>
    <div class="card">
      <div class="dim" style="margin-bottom:8px">이 서버에서만 다르게 부릅니다. 다른 서버에는 영향이 없습니다.</div>
      <div class="row">
        <select id="nGuild" style="flex:1"></select>
        <input id="nNick" placeholder="비우면 원래 이름" style="flex:1">
        <button class="act" onclick="saveNick()">바꾸기</button>
      </div>
      <div class="msg" id="nMsg"></div>
    </div>
  </section>

  <section id="music">
    <h2>지금 음악이 도는 서버</h2>
    <div id="musicBody"></div>
    <h2>음질 바꾸기</h2>
    <div class="card">
      <label>서버 고르기</label>
      <div class="row">
        <select id="qGuild" style="flex:1"></select>
        <select id="qMode" style="flex:1">
          <option value="normal">보통 (볼륨 조절 가능)</option>
          <option value="pure">최고 음질 (손대지 않고 그대로)</option>
        </select>
        <button class="act" onclick="setQuality()">적용</button>
      </div>
    </div>
    <div class="msg" id="mMsg"></div>
  </section>

  <section id="ai">
    <h2>AI</h2>
    <div class="card">
      <label>어느 AI 를 쓸지</label>
      <div class="row">
        <select id="aMode" style="flex:1">
          <option value="auto">자동 (로컬 먼저, 안 되면 온라인)</option>
          <option value="local">로컬만 (Ollama)</option>
          <option value="cloud">온라인만</option>
        </select>
        <button class="act" onclick="setAiMode()">바꾸기</button>
      </div>
      <button class="act sub" onclick="resetKeys()">막힌 키 되살리기</button>
      <div class="msg" id="aMsg"></div>
    </div>
    <h2>공급자</h2><div class="card"><table id="aiTable"></table>
      <div class="warn">키 값은 이 화면에 표시하지 않습니다. 넣거나 바꾸려면
        <b>봇 관리.bat -&gt; C번</b>.</div></div>
  </section>

  <section id="get">
    <h2>링크에서 받기</h2>
    <div class="card">
      <label>주소 (유튜브·니코동 등 1700곳 넘게)</label>
      <input id="dUrl" placeholder="https://...">
      <div class="row" style="margin-top:10px">
        <select id="dMode"><option value="video">영상 (mp4)</option>
          <option value="audio">소리만 (opus)</option><option value="best">원본 그대로</option></select>
        <select id="dHeight"><option value="480">480p</option><option value="720" selected>720p</option>
          <option value="1080">1080p</option><option value="0">제한 없음</option></select>
        <button class="act" onclick="startGet()">받기</button>
      </div>
      <div class="msg" id="dMsg"></div>
    </div>
    <div class="card"><table id="dList"><tr><td class="dim">아직 받은 것이 없습니다.</td></tr></table></div>

    <h2>앱 연동</h2>
    <div class="card">
      <label>앱이 보낸 알림을 받을 채널</label>
      <div class="row">
        <select id="lChannel" style="flex:1"><option value="">끄기</option></select>
        <button class="act" onclick="saveLink()">적용</button>
      </div>
      <label>앱에게 받아달라고 맡기기 (앱 쪽 기능 대기 중)</label>
      <div class="row">
        <input id="lUrl" placeholder="https://..." style="flex:1">
        <button class="act sub" onclick="sendJob()">맡기기</button>
      </div>
      <div class="msg" id="lMsg"></div>
    </div>
  </section>

  <section id="stats">
    <h2>서버 통계</h2>
    <div class="card">
      <div class="row">
        <select id="stGuild" style="flex:1"></select>
        <select id="stDays">
          <option value="7">최근 7일</option>
          <option value="14" selected>최근 14일</option>
          <option value="30">최근 30일</option>
        </select>
        <button class="act" onclick="loadStats()">보기</button>
      </div>
    </div>
    <div id="stBody"></div>
  </section>

  <section id="manual">
    <div class="warn" style="margin:0 0 10px">봇 계정을 사람처럼 직접 씁니다. 여기서 한 일은 모두 <b>봇 이름</b>으로 나가고 로그에 남습니다.
      <button class="act" style="margin:0 0 0 10px" onclick="window.open('/discord' + K, '_blank')">디스코드 화면으로 열기 ↗</button></div>
    <div class="mc">
      <div class="side">
        <div class="top">
          <select id="mGuild"></select>
          <div class="row" style="margin-top:8px">
            <input id="mUser" placeholder="DM: 이름 또는 사용자 ID" style="flex:1"
              onkeydown="if(event.key==='Enter')findUser()">
          </div>
          <div id="mUsers"></div>
          <div id="mVoice" class="dim" style="font-size:12px;margin-top:8px"></div>
        </div>
        <div class="chs" id="mChannels"><div class="empty">서버를 고르세요</div></div>
      </div>
      <div class="chat">
        <div class="head" id="mHead"><span class="dim">채널을 고르세요</span></div>
        <div id="mList"></div>
        <div class="compose">
          <div class="bar" id="mBar"></div>
          <textarea id="mText" placeholder="메시지 보내기 (Enter 보내기 · Shift+Enter 줄바꿈)" disabled></textarea>
          <div class="row" style="margin-top:6px">
            <input type="file" id="mFiles" multiple style="flex:1;width:auto">
            <label style="margin:0"><input type="checkbox" id="mAll" style="width:auto"> @everyone·역할 멘션 허용</label>
            <button class="act" style="margin:0" onclick="mSend()">보내기</button>
          </div>
          <div class="msg" id="mMsg"></div>
        </div>
      </div>
    </div>
    <dialog id="mDlg"></dialog>
  </section>

  <section id="servers">
    <h2>서버</h2>
    <div class="card">
      <input id="sFind" placeholder="이름으로 거르기" oninput="drawServers()">
      <div id="sCount" class="dim" style="margin-top:8px"></div>
      <table id="sList"></table>
    </div>
    <div id="sDetail"></div>
  </section>

  <section id="commands">
    <h2>명령어 공개 범위</h2>
    <div class="card">
      <div class="dim" style="line-height:1.6">
        <b class="ok">모두</b> 누구나 보고 씀 ·
        <b style="color:#ecd97a">운영자만</b> 서버 관리 권한이 있는 사람만 ·
        <b class="no">끄기</b> 목록에서 빠지고 실행도 안 됨<br>
        바꾸면 몇 초 뒤 디스코드에 반영됩니다. 디스코드에서 <b>Ctrl+R</b> 로 새로고침하면 바로 보입니다.<br>
        밴·경고처럼 원래 권한이 필요한 명령어는 <b>모두</b> 에게 열 수 없고, 그 권한이 있는 사람에게만 보입니다.
      </div>
      <div class="row" style="margin-top:12px">
        <input id="cFind" placeholder="이름·설명으로 거르기" oninput="drawCommands()" style="flex:1;min-width:160px">
        <select id="cShow" onchange="drawCommands()" style="width:auto">
          <option value="">전체</option><option value="on">모두</option>
          <option value="admin">운영자만</option><option value="off">꺼짐</option>
        </select>
      </div>
      <div class="row">
        <button class="act sub" onclick="setAllCommands('on')">전부 원래대로</button>
      </div>
      <div id="cMsg" class="msg"></div>
      <div id="cApply" class="dim" style="margin-top:8px;font-size:12px"></div>
    </div>
    <div class="card"><table id="cList"></table></div>
  </section>

  <section id="data">
    <h2>봇데이터 폴더</h2>
    <div class="card">
      <div class="dim">봇이 기억하는 것은 모두 이 폴더 하나에 있습니다. 다른 PC 로 옮길 때는 폴더째 복사하세요.</div>
      <div id="dFolder" style="margin:8px 0;font-family:Consolas,monospace;word-break:break-all"></div>
      <div class="row">
        <button class="act sub" onclick="dataDo('open','')">폴더 열기</button>
        <button class="act sub" onclick="dataDo('open','설정')">설정</button>
        <button class="act sub" onclick="dataDo('open','기록')">기록</button>
        <button class="act sub" onclick="dataDo('open','로그')">로그</button>
        <button class="act sub" onclick="dataDo('open','백업')">백업</button>
      </div>
      <table id="dFiles" style="margin-top:10px"></table>
      <div class="warn">설정 파일에는 토큰·키가 있어 여기서 내용을 보여주지 않습니다. 고칠 때는 [봇 관리] 메뉴(C·B번)나 메모장으로 여세요.</div>
    </div>

    <h2>서버 기록 (bot.db)</h2>
    <div class="card">
      <div id="dDb" class="dim"></div>
      <div class="row">
        <button class="act" onclick="dataDo('backup')">지금 백업</button>
        <button class="act sub" onclick="dataDo('optimize')">정리 (용량 줄이기)</button>
      </div>
      <div class="dim" style="margin-top:8px;font-size:12px">하루 한 번 저절로 백업하고 14개까지 남깁니다. 봇이 켜져 있어도 안전하게 복사합니다.</div>
      <table id="dBackups" style="margin-top:8px"></table>
      <div class="msg" id="dMsg"></div>
    </div>

    <h2>기록 지우기</h2>
    <div class="card">
      <div id="dOrphan"></div>
      <label>서버 하나의 기록을 모두 지우기 (레벨·지갑·경고·설정 …)</label>
      <div class="row">
        <select id="dGuild" style="flex:1"></select>
        <button class="act danger" onclick="clearGuildData()">이 서버 기록 지우기</button>
      </div>
      <div class="dim" style="font-size:12px;margin-top:6px">지우기 전에 늘 백업을 먼저 만듭니다. 잘못 지웠으면 백업 폴더의 파일로 되돌릴 수 있습니다.</div>
    </div>

    <h2>표</h2>
    <div class="card"><table id="dTables"></table></div>
    <div id="dView"></div>
  </section>

  <section id="log">
    <h2>실시간 로그</h2>
    <div class="row" style="margin-bottom:8px">
      <label style="margin:0"><input type="checkbox" id="logAuto" checked style="width:auto"> 자동 갱신</label>
      <button class="act sub" onclick="loadLog()">지금 새로고침</button>
    </div>
    <div id="log"></div>
  </section>
</main>

<script>
const K = location.search;
let S = null;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function say(id, text, good) {
  const el = $(id);
  el.className = 'msg ' + (good ? 'good' : 'bad');
  el.textContent = text;
  setTimeout(() => { if (el.textContent === text) el.className = 'msg'; }, 6000);
}

async function api(path, body) {
  const res = await fetch('/api/' + path + K, body ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);
  // JSON 이 아닌 답(오래된 봇의 오류 글 등)이 와도 알아볼 수 있는 말로 바꾼다
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch {
    throw new Error(res.status === 403
      ? '열쇠말이 맞지 않습니다. 봇이 다시 켜져 주소가 바뀌었습니다. 이 탭을 닫고 [봇 관리] P번으로 다시 여세요.'
      : '봇이 알아볼 수 없는 답을 했습니다 (' + res.status + '): ' + text.slice(0, 100));
  }
  if (!res.ok) throw new Error(data.error || '실패');
  return data;
}

document.querySelectorAll('nav button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('nav button').forEach((x) => x.classList.remove('on'));
    document.querySelectorAll('section').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    $(b.dataset.tab).classList.add('on');
    if (b.dataset.tab === 'log') loadLog();
    if (b.dataset.tab === 'commands') loadCommands();
    if (b.dataset.tab === 'data') loadData();
    // 수동 조종은 채팅 화면이라 넓게 쓴다
    document.querySelector('main').classList.toggle('wide', b.dataset.tab === 'manual');
    if (b.dataset.tab === 'manual' && !MC.guild && $('mGuild').value) mLoadChannels();
  };
});

function hhmm(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? h + '시간 ' + m + '분' : m + '분';
}

async function refresh() {
  S = await api('state');
  const b = S.bot;

  $('hAvatar').src = b.avatar;
  $('hName').textContent = b.name;
  $('hMeta').innerHTML = '<span class="dot"></span>' +
    esc(S.presence.shown) + ' · 응답 ' + b.ping + 'ms · ' + hhmm(b.uptimeSeconds) + '째';

  $('stats').innerHTML = [
    ['서버', S.guildCount + '곳'],
    ['멤버', S.memberCount.toLocaleString('ko') + '명'],
    ['명령어', b.commands + ' + 우클릭 ' + b.contextMenus],
    ['음원', S.library + '곡'],
    ['메모리', b.memoryMb + 'MB'],
    ['쓸 수 있는 AI', S.ai.usable + '곳'],
  ].map(([l, n]) => '<div class="stat"><div class="n">' + esc(n) + '</div><div class="l">' + l + '</div></div>').join('');

  $('tools').innerHTML = S.tools.map((t) =>
    '<tr><td class="k">' + esc(t.label) + '</td><td class="' + (t.ok ? 'ok' : 'no') + '">' +
    esc(t.ok ? t.detail : '없음') + '</td></tr>').join('');

  $('admins').innerHTML = S.admins.length
    ? S.admins.map((a) => '<tr><td class="k">' + esc(a.id) + '</td><td>' + (esc(a.note) || '-') + '</td></tr>').join('')
    : '<tr><td class="dim">등록된 사람 없음 (봇을 만든 계정은 언제나 가능)</td></tr>';

  if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
    $('pText').value = S.presence.text;
    $('pType').value = S.presence.type;
    $('pStatus').value = S.presence.status;
    $('pUrl').value = S.presence.url ?? '';
    $('fName').value = b.username;
    $('fBio').value = b.bio;
    $('aMode').value = S.ai.mode;
  }

  $('aiTable').innerHTML =
    '<tr><th>공급자</th><th>모델</th><th>상태</th></tr>' +
    S.ai.providers.map((p) => {
      let st = '꺼짐', cls = 'dim';
      if (p.enabled && p.type === 'ollama') { st = p.reachable === false ? '응답 없음' : '켜짐'; cls = p.reachable === false ? 'no' : 'ok'; }
      else if (p.enabled) { st = '키 ' + p.keysReady + '/' + p.keysTotal + '개 쓸 수 있음'; cls = p.keysReady ? 'ok' : 'no'; }
      return '<tr><td>' + esc(p.name) + '</td><td class="dim">' + esc(p.model) + '</td><td class="' + cls + '">' + esc(st) + '</td></tr>';
    }).join('');

  drawMusic();
  drawServers();
}

// 서버가 100곳을 넘어도 화면이 무거워지지 않게, 음악이 실제로 도는 곳만 그린다.
function drawMusic() {
  $('musicBody').innerHTML = S.playing.length
    ? S.playing.map((g) => {
        const q = g.voice;
        return '<div class="card"><b>' + esc(g.name) + '</b><table style="margin-top:8px">' +
          '<tr><td class="k">지금 곡</td><td>' + esc(q.title) + ' <span class="dim">' + esc(q.duration) + '</span></td></tr>' +
          '<tr><td class="k">음성 채널</td><td>' + esc(q.channel) + '</td></tr>' +
          '<tr><td class="k">반복</td><td>' + esc(q.repeat) + '</td></tr>' +
          '<tr><td class="k">대기열</td><td>' + q.total + '곡' +
            (q.upcoming.length ? '<br><span class="dim">' + q.upcoming.map(esc).join('<br>') + '</span>' : '') + '</td></tr></table>' +
          '<div class="row" style="margin-top:12px">' +
          '<button class="act" onclick="mus(\'' + g.id + '\',\'' + (q.paused ? 'resume' : 'pause') + '\')">' + (q.paused ? '이어서' : '멈춤') + '</button>' +
          '<button class="act" onclick="mus(\'' + g.id + '\',\'skip\')">건너뛰기</button>' +
          '<button class="act sub" onclick="mus(\'' + g.id + '\',\'shuffle\')">섞기</button>' +
          '<button class="act danger" onclick="mus(\'' + g.id + '\',\'stop\')">정지</button></div>' +
          '<label>반복</label><div class="row"><select id="r_' + g.id + '" style="flex:1">' +
          ['끄기', '이 곡 무한 반복', '대기열 무한 반복', '자동 재생'].map((t, i) =>
            '<option value="' + i + '"' + (q.repeatMode === i ? ' selected' : '') + '>' + t + '</option>').join('') +
          '</select><button class="act" onclick="mus(\'' + g.id + '\',\'repeat\',document.getElementById(\'r_' + g.id + '\').value)">적용</button></div>' +
          (g.quality === 'pure' ? '<div class="warn">최고 음질이라 볼륨은 조절할 수 없습니다.</div>' :
            '<label>볼륨 (' + q.volume + '%)</label><div class="row"><input type="range" min="0" max="100" value="' + q.volume +
            '" id="v_' + g.id + '" style="flex:1"><button class="act" onclick="mus(\'' + g.id + '\',\'volume\',document.getElementById(\'v_' + g.id + '\').value)">적용</button></div>') +
          '</div>';
      }).join('')
    : '<div class="card"><span class="dim">지금 음악을 트는 서버가 없습니다.</span></div>';

  // 음질은 재생 중이 아니어도 바꿀 수 있으므로 서버를 골라서 정한다
  for (const id of ['qGuild', 'nGuild', 'stGuild', 'mGuild']) {
    const sel = $(id);
    if (sel.options.length !== S.guilds.length) {
      sel.innerHTML = S.guilds.map((g) =>
        '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
      if (id === 'nGuild') {
        sel.onchange = loadGuildBits;
        loadGuildBits();
      }
      if (id === 'mGuild') sel.onchange = () => { MC.channel = null; mLoadChannels(); };
    }
  }
}

function setQuality() {
  mus($('qGuild').value, 'quality', $('qMode').value);
}

// 별명과 앱 알림 채널은 서버를 골라야 하므로, 고를 때마다 그 서버 것을 불러온다
async function loadGuildBits() {
  const id = $('nGuild').value;
  if (!id) return;
  try {
    const g = await api('guild/' + id);
    $('nNick').value = g.nickname ?? '';
    $('lChannel').innerHTML =
      '<option value="">끄기</option>' +
      g.textChannels.map((c) =>
        '<option value="' + c.id + '"' + (c.id === g.notifyChannel ? ' selected' : '') + '>#' + esc(c.name) + '</option>').join('');
  } catch (e) {
    say('nMsg', e.message, false);
  }
}

async function saveNick() {
  try {
    const r = await api('nickname', { guildId: $('nGuild').value, value: $('nNick').value });
    say('nMsg', r.done, true);
  } catch (e) { say('nMsg', e.message, false); }
}

async function saveLink() {
  try {
    const r = await api('link', { channelId: $('lChannel').value });
    say('lMsg', r.done, true);
  } catch (e) { say('lMsg', e.message, false); }
}

async function sendJob() {
  try {
    const r = await api('app-job', { url: $('lUrl').value });
    say('lMsg', r.done, true);
    $('lUrl').value = '';
  } catch (e) { say('lMsg', e.message, false); }
}

// 서버 목록은 이름으로 걸러 20곳까지만. 자세한 것은 눌렀을 때만 따로 불러온다.
function drawServers() {
  const find = $('sFind').value.trim().toLowerCase();
  const hits = S.guilds.filter((g) => !find || g.name.toLowerCase().includes(find));

  $('sCount').textContent =
    '전체 ' + S.guildCount + '곳' +
    (S.guildCount > S.guilds.length ? ' (인원 많은 순 ' + S.guilds.length + '곳만 표시)' : '') +
    (find ? ' · 거른 결과 ' + hits.length + '곳' : '');

  $('sList').innerHTML = hits.slice(0, 20).map((g) =>
    '<tr><td>' + esc(g.name) + (g.playing ? ' <span class="ok">재생 중</span>' : '') + '</td>' +
    '<td class="dim">' + g.members + '명</td>' +
    '<td><button class="act sub" style="margin:0" onclick="openGuild(\'' + g.id + '\')">자세히</button></td></tr>',
  ).join('') || '<tr><td class="dim">맞는 서버가 없습니다.</td></tr>';
}

// 꺾은선 그래프. 새 라이브러리를 쓰지 않고 SVG 를 직접 그린다.
function lineChart(rows, valueOf, labelOf, color) {
  const W = 640, H = 160, PAD = 28;
  const vals = rows.map(valueOf);
  const max = Math.max(...vals, 1);
  const step = rows.length > 1 ? (W - PAD * 2) / (rows.length - 1) : 0;
  const x = (i) => PAD + i * step;
  const y = (v) => H - PAD - (v / max) * (H - PAD * 2);

  const line = vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const area = line + ' L' + x(vals.length - 1).toFixed(1) + ' ' + (H - PAD) + ' L' + x(0).toFixed(1) + ' ' + (H - PAD) + ' Z';

  // 눈금은 처음·가운데·끝만 (촘촘하면 겹쳐서 못 읽는다)
  const marks = [0, Math.floor(rows.length / 2), rows.length - 1];
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">' +
    '<path d="' + area + '" fill="' + color + '22"/>' +
    '<path d="' + line + '" fill="none" stroke="' + color + '" stroke-width="2"/>' +
    vals.map((v, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2.5" fill="' + color + '"><title>' + esc(labelOf(rows[i])) + ': ' + v + '</title></circle>').join('') +
    marks.map((i) => '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" fill="#949ba4" font-size="11" text-anchor="middle">' + esc(labelOf(rows[i])) + '</text>').join('') +
    '<text x="4" y="14" fill="#949ba4" font-size="11">' + max.toLocaleString('ko') + '</text>' +
    '</svg>';
}

// 막대 그래프 (시간대용)
function barChart(rows, valueOf, labelOf, color) {
  const W = 640, H = 150, PAD = 24;
  const vals = rows.map(valueOf);
  const max = Math.max(...vals, 1);
  const bw = (W - PAD * 2) / rows.length;
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">' +
    vals.map((v, i) => {
      const h = (v / max) * (H - PAD * 2);
      return '<rect x="' + (PAD + i * bw + 1).toFixed(1) + '" y="' + (H - PAD - h).toFixed(1) +
        '" width="' + (bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + color + '" rx="2">' +
        '<title>' + esc(labelOf(rows[i])) + ': ' + v + '</title></rect>';
    }).join('') +
    rows.map((r, i) => (i % 3 === 0 ? '<text x="' + (PAD + i * bw + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" fill="#949ba4" font-size="10" text-anchor="middle">' + esc(labelOf(r)) + '</text>' : '')).join('') +
    '</svg>';
}

function rankTable(rows, valueText) {
  if (!rows.length) return '<span class="dim">기록 없음</span>';
  return '<table>' + rows.map((r, i) =>
    '<tr><td class="k">' + (i + 1) + '위</td><td>' + esc(r.name) + '</td><td class="dim">' + valueText(r) + '</td></tr>').join('') + '</table>';
}

async function loadStats() {
  const id = $('stGuild').value;
  if (!id) return;
  const days = $('stDays').value;
  $('stBody').innerHTML = '<div class="card dim">불러오는 중...</div>';
  try {
    const d = await api('stats/' + id + '/' + days);
    const s = d.summary;

    if (!s.messages) {
      $('stBody').innerHTML = '<div class="card"><span class="dim">최근 ' + days + '일 동안 쌓인 기록이 없습니다.' +
        (s.firstDay ? ' (' + esc(s.firstDay) + ' 부터 세고 있습니다)' : ' 봇이 막 세기 시작했다면 조금 지나서 보세요.') + '</span></div>';
      return;
    }

    const hhmm = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? h + '시간 ' + m + '분' : m + '분'; };

    $('stBody').innerHTML =
      '<div class="grid">' + [
        ['메시지', s.messages.toLocaleString('ko')],
        ['하루 평균', s.perDay.toLocaleString('ko')],
        ['말한 사람', s.people + '명'],
        ['들어옴', s.joins + '명'],
        ['나감', s.leaves + '명'],
        ['가장 붐빌 때', s.busiestHour === null ? '-' : s.busiestHour + '시'],
      ].map(([l, n]) => '<div class="stat"><div class="n">' + esc(n) + '</div><div class="l">' + l + '</div></div>').join('') + '</div>' +

      '<h2>날짜별 메시지</h2><div class="card">' +
        lineChart(d.daily, (r) => r.count, (r) => r.day.slice(5), '#5865f2') + '</div>' +

      '<h2>시간대별 (한국 시간)</h2><div class="card">' +
        barChart(d.byHour, (r) => r.count, (r) => r.hour + '시', '#3ba55d') + '</div>' +

      '<h2>멤버 증감</h2><div class="card">' +
        lineChart(d.members, (r) => r.joins, (r) => r.day.slice(5), '#3ba55d') +
        '<div class="dim" style="margin-top:6px">들어온 사람</div>' +
        lineChart(d.members, (r) => r.leaves, (r) => r.day.slice(5), '#ed4245') +
        '<div class="dim" style="margin-top:6px">나간 사람</div></div>' +

      '<h2>채널 순위</h2><div class="card">' + rankTable(d.topChannels, (r) => r.n.toLocaleString('ko') + '개') + '</div>' +
      '<h2>사람 순위</h2><div class="card">' + rankTable(d.topUsers, (r) => r.n.toLocaleString('ko') + '개') + '</div>' +
      '<h2>음성 채널 체류</h2><div class="card">' + rankTable(d.topVoice, (r) => hhmm(r.seconds)) + '</div>' +
      '<div class="dim" style="margin-top:10px">' + esc(s.firstDay) + ' 부터 기록 중</div>';
  } catch (e) {
    $('stBody').innerHTML = '<div class="card no">' + esc(e.message) + '</div>';
  }
}

async function openGuild(id) {
  try {
    const g = await api('guild/' + id);
    $('sDetail').innerHTML = '<h2>' + esc(g.name) + '</h2><div class="card"><table>' +
      '<tr><td class="k">멤버</td><td>' + g.members + '명</td></tr>' +
      '<tr><td class="k">환영 채널</td><td>' + (g.welcomeChannel ? esc(g.welcomeChannel) : '<span class="dim">꺼짐</span>') + '</td></tr>' +
      '<tr><td class="k">환영 역할</td><td>' + (g.welcomeRole ? esc(g.welcomeRole) : '<span class="dim">없음</span>') + '</td></tr>' +
      '<tr><td class="k">욕설 필터</td><td>' + (g.filter ? '켜짐' : '<span class="dim">꺼짐</span>') + '</td></tr>' +
      '<tr><td class="k">도배 차단</td><td>' + (g.spam ? '켜짐' : '<span class="dim">꺼짐</span>') + '</td></tr>' +
      '<tr><td class="k">제재 기록 채널</td><td>' + (g.modLog ? esc(g.modLog) : '<span class="dim">없음</span>') + '</td></tr>' +
      '<tr><td class="k">서버 로그</td><td>' + (g.serverLog
        ? esc(g.serverLog.channel) + ' <span class="dim">(' + g.serverLog.kinds.join(', ') + ')</span>'
        : '<span class="dim">꺼짐</span>') + '</td></tr>' +
      '<tr><td class="k">음악 음질</td><td>' + (g.quality === 'pure' ? '최고 음질' : '보통') + '</td></tr>' +
      '<tr><td class="k">음성 접속</td><td>' + (g.voice ? esc(g.voice.channel) + ' <span class="dim">(음악)</span>'
        : g.stay ? esc(g.stay.channel) + ' <span class="dim">(대기 상주)</span>' : '<span class="dim">없음</span>') + '</td></tr>' +
      '<tr><td class="k">대기 상주</td><td>' + (g.stay ? esc(g.stay.channel) + ' — ' + esc(g.stay.state) : '<span class="dim">꺼짐</span>') + '</td></tr>' +
      '</table></div>';
  } catch (e) {
    $('sDetail').innerHTML = '<div class="card no">' + esc(e.message) + '</div>';
  }
}

async function savePresence() {
  try {
    const r = await api('presence', { text: $('pText').value, type: $('pType').value, status: $('pStatus').value, url: $('pUrl').value });
    say('pMsg', '바꿨습니다 — ' + r.shown, true); refresh();
  } catch (e) { say('pMsg', e.message, false); }
}

async function prof(action, field) {
  try {
    const r = await api('profile', { action, value: $(field).value });
    say('fMsg', r.done, true); refresh();
  } catch (e) { say('fMsg', e.message, false); }
}

async function mus(guildId, action, value) {
  try {
    const r = await api('music', { guildId, action, value });
    say('mMsg', r.done, true); refresh();
  } catch (e) { say('mMsg', e.message, false); }
}

async function setAiMode() {
  try { const r = await api('ai', { action: 'mode', value: $('aMode').value }); say('aMsg', r.done, true); refresh(); }
  catch (e) { say('aMsg', e.message, false); }
}
async function resetKeys() {
  try { const r = await api('ai', { action: 'resetKeys' }); say('aMsg', r.done, true); refresh(); }
  catch (e) { say('aMsg', e.message, false); }
}

const jobs = [];
async function startGet() {
  try {
    const r = await api('download', { url: $('dUrl').value, mode: $('dMode').value, height: $('dHeight').value });
    say('dMsg', '시작했습니다.', true);
    $('dUrl').value = '';
    jobs.unshift(r.id);
    pollJobs();
  } catch (e) { say('dMsg', e.message, false); }
}

async function pollJobs() {
  if (!jobs.length) return;
  const rows = [];
  let working = false;
  for (const id of jobs.slice(0, 8)) {
    const j = await api('download/' + id);
    if (j.state === 'working') working = true;
    const cls = j.state === 'failed' ? 'no' : j.state === 'done' ? 'ok' : 'dim';
    rows.push('<tr><td>' + esc(j.title || j.url || '') + '</td><td class="' + cls + '">' + esc(j.message) +
      (j.files?.length ? '<br><span class="dim">' + j.files.map((f) => esc(f.name) + ' (' + f.mb + 'MB)').join('<br>') + '</span>' : '') +
      '</td></tr>');
  }
  $('dList').innerHTML = rows.join('');
  if (working) setTimeout(pollJobs, 1500);
  else refresh();
}

async function loadLog() {
  try {
    const r = await api('log');
    const box = $('log');
    const bottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
    box.innerHTML = r.lines.map((l) =>
      '<div class="' + (l.kind === 'err' ? 'err' : '') + '">' + esc(l.text) + '</div>').join('');
    if (bottom) box.scrollTop = box.scrollHeight;
  } catch (e) { $('log').textContent = e.message; }
}

// ── 데이터 탭 ─────────────────────────────────────────────
let D = null;
const mb = (n) => n === null || n === undefined ? '-' : n < 1024 * 1024 ? (n / 1024).toFixed(1) + 'KB' : (n / 1024 / 1024).toFixed(2) + 'MB';

async function loadData() {
  try { D = await api('data'); drawData(); }
  catch (e) { say('dMsg', e.message, false); }
}

function drawData() {
  $('dFolder').textContent = D.folder;
  $('dFiles').innerHTML = D.configFiles.map((f) =>
    '<tr><td class="k">설정\\' + esc(f.name) + '</td><td>' + esc(f.what) + '</td><td class="' + (f.size === null ? 'no' : 'ok') + '">' +
    (f.size === null ? '없음' : '있음 (' + mb(f.size) + ')') + '</td></tr>').join('');
  $('dDb').textContent = D.dbFile + ' · ' + mb(D.dbSize) + ' · 표 ' + D.tables.length + '개 · ' +
    D.tables.reduce((a, t) => a + t.rows, 0).toLocaleString('ko') + '줄';
  $('dBackups').innerHTML = D.backups.length
    ? '<tr><th>백업</th><th>크기</th><th>만든 때</th></tr>' + D.backups.slice(0, 8).map((b) =>
        '<tr><td>' + esc(b.name) + '</td><td class="dim">' + mb(b.size) + '</td><td class="dim">' + new Date(b.at).toLocaleString('ko') + '</td></tr>').join('')
    : '<tr><td class="dim">아직 백업이 없습니다.</td></tr>';
  $('dOrphan').innerHTML = D.orphanTotal
    ? '봇이 이미 나간 서버의 기록이 <b>' + D.orphanTotal.toLocaleString('ko') + '줄</b> 남아 있습니다. ' +
      '<button class="act sub" style="margin:0 0 0 6px" onclick="cleanOrphans()">지우기</button>'
    : '<span class="dim">봇이 나간 서버의 기록은 남아 있지 않습니다.</span>';
  const sel = $('dGuild');
  if (sel.options.length !== D.guilds.length) sel.innerHTML = D.guilds.map((g) => '<option value="' + g.id + '">' + esc(g.name) + '</option>').join('');
  $('dTables').innerHTML = '<tr><th>표</th><th>무엇</th><th>줄</th><th></th></tr>' + D.tables.map((t) =>
    '<tr class="click" onclick="openTable(\'' + t.name + '\', 0)"><td>' + esc(t.name) + '</td><td>' + esc(t.label) + '</td>' +
    '<td>' + t.rows.toLocaleString('ko') + '</td><td class="dim">' + (t.orphan ? '나간 서버 ' + t.orphan : '') + '</td></tr>').join('');
}

async function dataDo(action, which) {
  try {
    const r = await api('data', { action, which });
    say('dMsg', r.done, true);
    if (action !== 'open') loadData();
  } catch (e) { say('dMsg', e.message, false); }
}

async function cleanOrphans() {
  if (!confirm('봇이 나간 서버의 기록 ' + D.orphanTotal + '줄을 지울까요? (먼저 백업합니다)')) return;
  await dataDo('clean');
}

async function clearGuildData() {
  const sel = $('dGuild');
  const name = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
  const typed = prompt('"' + name + '" 서버의 레벨·지갑·경고·설정 등 기록을 모두 지웁니다.\n정말이면 서버 이름을 그대로 적으세요.');
  if (typed === null) return;
  if (typed.trim() !== name) return say('dMsg', '서버 이름이 달라서 지우지 않았습니다.', false);
  try {
    const r = await api('data', { action: 'clearGuild', guildId: sel.value });
    say('dMsg', r.done, true);
    loadData();
  } catch (e) { say('dMsg', e.message, false); }
}

let DV = { table: '', search: '' };
async function openTable(table, page) {
  if (DV.table !== table) DV = { table, search: '' };
  try {
    const r = await api('data/table/' + encodeURIComponent(table) + '/' + page + (DV.search ? '/' + encodeURIComponent(DV.search) : ''));
    const guildName = {};
    (D ? D.guilds : []).forEach((g) => { guildName[g.id] = g.name; });
    const gi = r.columns.indexOf('guild_id');
    $('dView').innerHTML = '<h2>' + esc(r.table) + (r.label ? ' — ' + esc(r.label) : '') + '</h2><div class="card">' +
      '<div class="row"><input id="dSearch" placeholder="찾기 (어느 칸이든)" value="' + esc(DV.search) + '" style="flex:1" ' +
      'onkeydown="if(event.key===\'Enter\'){DV.search=this.value;openTable(DV.table,0)}">' +
      '<button class="act sub" style="margin:0" onclick="location.href=\'/api/data/csv/' + encodeURIComponent(r.table) + '\' + K">CSV 로 받기 (엑셀)</button></div>' +
      '<div class="dim" style="margin:8px 0">' + r.total.toLocaleString('ko') + '줄 · ' + (r.page + 1) + '/' + r.pages + '쪽 · 읽기만 됩니다</div>' +
      '<table><tr>' + r.columns.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr>' +
      r.rows.map((row) => '<tr>' + row.map((v, i) => '<td title="' + esc(v) + '">' +
        (v === null ? '<span class="dim">-</span>' : esc(v) + (i === gi && guildName[v] ? ' <span class="dim">(' + esc(guildName[v]) + ')</span>' : '')) + '</td>').join('') + '</tr>').join('') +
      '</table><div class="row">' +
      (r.page > 0 ? '<button class="act sub" onclick="openTable(DV.table,' + (r.page - 1) + ')">이전</button>' : '') +
      (r.page + 1 < r.pages ? '<button class="act sub" onclick="openTable(DV.table,' + (r.page + 1) + ')">다음</button>' : '') +
      '</div></div>';
    $('dView').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { say('dMsg', e.message, false); }
}

let C = null;

async function loadCommands() {
  try { C = await api('commands'); drawCommands(); }
  catch (e) { say('cMsg', e.message, false); }
}

function drawCommands() {
  if (!C) return;
  const q = $('cFind').value.trim().toLowerCase();
  const show = $('cShow').value;
  const rows = C.commands.filter((c) =>
    (!show || c.mode === show) &&
    (!q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)));

  const btn = (c, mode, label, disabled) =>
    '<button class="m-' + mode + (c.mode === mode ? ' sel' : '') + '"' +
    (disabled ? ' disabled title="원래 권한이 필요한 명령어라 이렇게 바꿀 수 없습니다"' : '') +
    ' onclick="setCommand(\'' + esc(c.key).replace(/'/g, "\\'") + '\', \'' + mode + '\')">' + label + '</button>';

  $('cList').innerHTML = rows.map((c) =>
    '<tr><td><div class="nm">' + (c.kind === '명령어' ? '/' : '') + esc(c.name) +
    (c.kind !== '명령어' ? ' <span class="dim" style="font-weight:400">(' + esc(c.kind) + ')</span>' : '') +
    (c.restricted ? ' <span class="dim" style="font-weight:400">· 권한 필요</span>' : '') + '</div>' +
    '<div class="ds">' + esc(c.description) + '</div></td>' +
    '<td class="sw"><span class="seg">' +
      btn(c, 'on', c.restricted ? '켜기' : '모두') +
      btn(c, 'admin', '운영자만', c.restricted) +
      btn(c, 'off', '끄기') +
    '</span></td></tr>').join('') ||
    '<tr><td class="dim">맞는 명령어가 없습니다</td></tr>';

  const a = C.apply || {};
  const last = a.last || {};
  $('cApply').textContent = a.pending ? '디스코드에 반영하는 중...' :
    last.at ? '마지막 반영: ' + new Date(last.at).toLocaleTimeString() + ' — ' + (last.ok ? last.message : '실패: ' + last.message) : '';
}

async function setCommand(key, mode) {
  try {
    const r = await api('commands', { key, mode });
    say('cMsg', r.done, true);
    await loadCommands();
    setTimeout(loadCommands, 4000); // 반영이 끝났는지 다시 본다
  } catch (e) { say('cMsg', e.message, false); }
}

async function setAllCommands(mode) {
  if (!confirm('모든 명령어를 원래대로 돌릴까요?')) return;
  try {
    const r = await api('commands', { all: mode });
    say('cMsg', r.done, true);
    await loadCommands();
    setTimeout(loadCommands, 4000);
  } catch (e) { say('cMsg', e.message, false); }
}

// ── 수동 조종 ─────────────────────────────────────────────
// 서버·채널을 고르면 메시지를 4초마다 새로 읽는다 (이 탭을 보고 있을 때만).
const MC = { guild: null, channel: null, msgs: [], more: false, reply: null, info: null, lastTyping: 0, sig: '' };
const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🎉', '👀', '✅', '❌', '🔥'];

function mSay(text, good) { say('mMsg', text, good); }

function mTime(ms) {
  const d = new Date(ms), now = new Date();
  const hm = d.toLocaleTimeString('ko', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
}

async function mLoadChannels() {
  const id = $('mGuild').value;
  if (!id) return;
  try {
    MC.info = await api('manual/channels/' + id);
    MC.guild = id;
    mDrawChannels();
  } catch (e) { $('mChannels').innerHTML = '<div class="empty no">' + esc(e.message) + '</div>'; }
}

function mDrawChannels() {
  const g = MC.info;
  if (!g) return;
  let cat = null;
  const out = [];
  for (const c of g.channels) {
    if (c.category !== cat) { cat = c.category; if (cat) out.push('<div class="cat">' + esc(cat) + '</div>'); }
    const icon = c.kind === 'voice' ? '🔊 ' : c.kind === 'thread' ? '🧵 ' : '# ';
    const here = g.voice && g.voice.id === c.id;
    out.push('<div class="ch' + (MC.channel === c.id ? ' sel' : '') + '" onclick="mOpen(\'' + c.id + '\')">' +
      (c.kind === 'voice' && c.canJoin
        ? '<span class="jn" onclick="event.stopPropagation();' + (here ? 'mVoiceLeave()' : 'mVoiceJoin(\'' + c.id + '\')') + '">' + (here ? '나가기' : '들어가기') + '</span>'
        : '') +
      icon + esc(c.name) + (here ? ' <span class="ok">●</span>' : '') +
      (c.people && c.people.length ? '<div class="ppl">' + c.people.map((x) => esc(x.name)).join(', ') + '</div>' : '') + '</div>');
  }
  $('mChannels').innerHTML = out.join('') || '<div class="empty">봇이 볼 수 있는 채널이 없습니다</div>';
  $('mVoice').innerHTML = g.voice
    ? '음성: <span class="ok">' + esc(g.voice.name) + '</span>' + (g.stay ? ' (대기 상주)' : '') +
      ' <a href="#" onclick="mVoiceLeave();return false">나가기</a>'
    : '음성: 안 들어가 있음 — 🔊 채널의 <b>들어가기</b>';
}

async function mOpen(channelId) {
  MC.channel = channelId;
  MC.msgs = [];
  MC.sig = '';
  MC.reply = null;
  mBar();
  $('mList').innerHTML = '<div class="empty">불러오는 중...</div>';
  mDrawChannels();
  await mPoll(true);
}

async function mPoll(first) {
  if (!MC.channel) return;
  const id = MC.channel;
  try {
    const r = await api('manual/messages/' + id);
    if (MC.channel !== id) return; // 그새 다른 채널로 옮겼다
    const c = r.channel;
    $('mHead').innerHTML = '<b>' + (c.dm ? '@ ' : '# ') + esc(c.name) + '</b>' +
      (c.topic ? ' <span class="dim">— ' + esc(c.topic.slice(0, 120)) + '</span>' : '') +
      (!c.canSend ? ' <span class="no">(봇이 쓸 수 없는 채널)</span>' : '');
    $('mText').disabled = !c.canSend;
    MC.canManage = c.canManage;
    // 위로 더 불러온 옛 메시지는 두고, 최근 것만 바꿔 끼운다
    const oldest = r.messages.length ? r.messages[0].at : 0;
    const keep = first ? [] : MC.msgs.filter((m) => m.at < oldest);
    MC.msgs = keep.concat(r.messages);
    if (first) MC.more = r.more;
    mDraw(first);
  } catch (e) {
    if (first) $('mList').innerHTML = '<div class="empty no">' + esc(e.message) + '</div>';
  }
}

async function mOlder() {
  if (!MC.msgs.length) return;
  const id = MC.channel;
  try {
    const r = await api('manual/messages/' + id + '/' + MC.msgs[0].id);
    if (MC.channel !== id) return;
    const box = $('mList'), from = box.scrollHeight - box.scrollTop;
    MC.msgs = r.messages.concat(MC.msgs);
    MC.more = r.more;
    MC.sig = '';
    mDraw(false);
    box.scrollTop = box.scrollHeight - from;
  } catch (e) { mSay(e.message, false); }
}

function mFormat(t) {
  // 주소는 눌러서 열 수 있게, 서버 이모지 <:이름:ID> 는 그림으로.
  // 주소를 먼저 떼어 두어야 이모지 그림 주소가 다시 링크로 바뀌지 않는다.
  return String(t ?? '').split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => i % 2
    ? '<a href="' + esc(part) + '" target="_blank" rel="noreferrer">' + esc(part) + '</a>'
    : esc(part).replace(/&lt;(a?):(\w+):(\d+)&gt;/g, (_, a, n, id) =>
        '<img class="em" title=":' + n + ':" src="https://cdn.discordapp.com/emojis/' + id + (a ? '.gif' : '.png') + '?size=40">'),
  ).join('');
}

function mDraw(forceBottom) {
  const sig = JSON.stringify(MC.msgs) + MC.more + (MC.reply || '');
  if (sig === MC.sig) return;
  MC.sig = sig;
  const box = $('mList');
  // 글을 고치는 중이면 다시 그리지 않는다 (쓰던 것이 날아간다)
  if (box.querySelector('textarea')) return;
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 60;
  const b = (m, act, label) => '<button onclick="mDo(\'' + act + '\',\'' + m.id + '\')">' + label + '</button>';
  box.innerHTML = (MC.more ? '<div style="text-align:center"><button class="act sub" onclick="mOlder()">이전 메시지 더 보기</button></div>' : '') +
    (MC.msgs.length ? '' : '<div class="empty">메시지가 없습니다</div>') +
    MC.msgs.map((m) =>
      '<div class="mm' + (MC.reply === m.id ? ' sel' : '') + '" id="mm_' + m.id + '">' +
      '<img class="av" src="' + esc(m.avatar) + '" alt="">' +
      '<div class="bd">' +
        (m.reply ? '<div class="rp">↪ ' + esc(m.reply.author) + ': ' + esc(m.reply.text) + '</div>' : '') +
        '<div class="au">' + esc(m.author) + (m.bot ? '<span class="tg">' + (m.mine ? '나 (봇)' : '봇') + '</span>' : '') +
          '<span class="tm">' + mTime(m.at) + (m.edited ? ' (수정됨)' : '') + (m.pinned ? ' 📌' : '') + '</span></div>' +
        '<div class="tx" id="mt_' + m.id + '">' + mFormat(m.text) + '</div>' +
        m.embeds.filter((e) => e.title || e.description).map((e) => '<div class="eb">' + esc([e.title, e.description].filter(Boolean).join(' — ').slice(0, 300)) + '</div>').join('') +
        (m.stickers.length ? '<div class="dim">[스티커: ' + m.stickers.map(esc).join(', ') + ']</div>' : '') +
        m.files.map((f) => '<div class="fl">' + (f.image
          ? '<a href="' + esc(f.url) + '" target="_blank"><img src="' + esc(f.url) + '" alt="' + esc(f.name) + '"></a>'
          : '📎 <a href="' + esc(f.url) + '" target="_blank">' + esc(f.name) + '</a>') + '</div>').join('') +
        (m.thread ? '<div class="dim" style="font-size:12px;cursor:pointer" onclick="mOpen(\'' + m.thread.id + '\')">🧵 ' + esc(m.thread.name) + ' — 열기</div>' : '') +
        (m.reactions.length ? '<div class="rx">' + m.reactions.map((r) =>
          '<span class="' + (r.me ? 'me' : '') + '" title="' + (r.me ? '누르면 봇 반응 빼기' : '누르면 봇도 달기') + '" ' +
          'onclick="mReact(\'' + m.id + '\',\'' + esc(r.key).replace(/'/g, "\\'") + '\',' + r.me + ')">' +
          (r.image ? '<img src="' + esc(r.image) + '">' : esc(r.emoji)) + ' ' + r.count + '</span>').join('') + '</div>' : '') +
      '</div>' +
      '<div class="tools">' +
        b(m, 'reply', '답장') + b(m, 'react', '반응') +
        (m.mine ? b(m, 'edit', '수정') : '') +
        (m.mine || MC.canManage ? b(m, 'delete', '삭제') : '') +
        (MC.canManage ? b(m, 'pin', m.pinned ? '고정 해제' : '고정') : '') +
        (m.thread ? '' : b(m, 'thread', '스레드')) + b(m, 'forward', '전달') +
      '</div></div>').join('');
  if (forceBottom || atBottom) box.scrollTop = box.scrollHeight;
}

function mFind(id) { return MC.msgs.find((m) => m.id === id); }

function mBar() {
  const m = MC.reply && mFind(MC.reply);
  $('mBar').className = 'bar' + (m ? ' on' : '');
  $('mBar').innerHTML = m ? '↪ <b>' + esc(m.author) + '</b> 에게 답장 — ' + esc(m.text.slice(0, 60)) +
    ' <a href="#" onclick="MC.reply=null;mBar();MC.sig=\'\';mDraw();return false">취소</a>' : '';
}

async function mAct(body, after) {
  try {
    const r = await api('manual/act', Object.assign({ channelId: MC.channel }, body));
    mSay(r.done, true);
    if (after) after();
    MC.sig = '';
    await mPoll(false);
  } catch (e) { mSay(e.message, false); }
}

function mDialog(html) {
  const d = $('mDlg');
  d.innerHTML = html;
  d.showModal();
  const first = d.querySelector('input,select,textarea');
  if (first) first.focus();
}
function mClose() { $('mDlg').close(); }

function mDo(action, id) {
  const m = mFind(id);
  if (!m) return;
  if (action === 'reply') {
    MC.reply = id; mBar(); MC.sig = ''; mDraw(); $('mText').focus();
  } else if (action === 'react') {
    mDialog('<b>반응 달기</b><div class="quick" style="margin:10px 0">' +
      QUICK.map((q) => '<button onclick="mClose();mReact(\'' + id + '\',\'' + q + '\',false)">' + q + '</button>').join('') +
      '</div><label>다른 이모지 (😀 또는 :서버이모지이름:)</label><input id="dEmoji" onkeydown="if(event.key===\'Enter\')this.nextElementSibling.click()">' +
      '<button class="act" onclick="const v=$(\'dEmoji\').value;mClose();mReact(\'' + id + '\',v,false)">달기</button>' +
      '<button class="act sub" onclick="mClose()">닫기</button>');
  } else if (action === 'edit') {
    const el = $('mt_' + id);
    // 화면 글은 멘션을 이름으로 바꾼 것이라, 고칠 때는 원래 글(raw)을 쓴다 (안 그러면 멘션이 풀린다)
    el.innerHTML = '<textarea id="me_' + id + '">' + esc(m.raw) + '</textarea>' +
      '<button class="act" onclick="mSaveEdit(\'' + id + '\')">저장</button>' +
      '<button class="act sub" onclick="MC.sig=\'\';this.parentNode.innerHTML=\'\';mDraw()">취소</button>';
    $('me_' + id).focus();
  } else if (action === 'delete') {
    if (confirm((m.mine ? '봇의 메시지' : m.author + ' 님의 메시지') + '를 지울까요?')) mAct({ action: 'delete', messageId: id });
  } else if (action === 'pin') {
    mAct({ action: 'pin', messageId: id });
  } else if (action === 'thread') {
    mDialog('<b>스레드 만들기</b><label>이름 (비우면 메시지 앞부분)</label><input id="dThread" maxlength="100">' +
      '<button class="act" onclick="const v=$(\'dThread\').value;mClose();mAct({action:\'thread\',messageId:\'' + id + '\',content:v})">만들기</button>' +
      '<button class="act sub" onclick="mClose()">닫기</button>');
  } else if (action === 'forward') {
    const chs = (MC.info ? MC.info.channels : []).filter((c) => c.canSend);
    mDialog('<b>다른 채널로 전달</b><label>' + esc(MC.info ? MC.info.guild.name : '') + ' 의 채널</label><select id="dFwd">' +
      chs.map((c) => '<option value="' + c.id + '">' + (c.kind === 'voice' ? '🔊 ' : '# ') + esc(c.name) + '</option>').join('') + '</select>' +
      '<button class="act" onclick="const v=$(\'dFwd\').value;mClose();mAct({action:\'forward\',messageId:\'' + id + '\',targetId:v})">전달</button>' +
      '<button class="act sub" onclick="mClose()">닫기</button>');
  }
}

function mSaveEdit(id) {
  const v = $('me_' + id).value;
  $('mt_' + id).innerHTML = mFormat(v);
  mAct({ action: 'edit', messageId: id, content: v });
}

function mReact(id, emoji, remove) {
  if (!String(emoji || '').trim()) return;
  mAct({ action: remove ? 'unreact' : 'react', messageId: id, emoji });
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve({ name: file.name, data: String(fr.result).split(',')[1] || '' });
    fr.onerror = () => reject(new Error(file.name + ' 을(를) 읽지 못했습니다.'));
    fr.readAsDataURL(file);
  });
}

async function mSend() {
  if (!MC.channel) return mSay('채널을 먼저 고르세요.', false);
  const text = $('mText').value;
  const list = [...$('mFiles').files];
  if (!text.trim() && !list.length) return;
  const total = list.reduce((a, f) => a + f.size, 0);
  if (list.some((f) => f.size > 10 * 1024 * 1024)) return mSay('파일 하나가 10MB 를 넘습니다.', false);
  if (total > 25 * 1024 * 1024) return mSay('파일을 합쳐 25MB 까지 보낼 수 있습니다.', false);
  try {
    const files = await Promise.all(list.map(readFile));
    await mAct({ action: 'send', content: text, files, replyTo: MC.reply, allowAll: $('mAll').checked }, () => {
      $('mText').value = '';
      $('mFiles').value = '';
      MC.reply = null;
      mBar();
    });
    const box = $('mList');
    box.scrollTop = box.scrollHeight;
  } catch (e) { mSay(e.message, false); }
}

$('mText').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); mSend(); return; }
  // 글을 쓰는 동안 디스코드에 "봇이 입력 중..." 을 띄운다 (8초에 한 번)
  if (MC.channel && Date.now() - MC.lastTyping > 8000) {
    MC.lastTyping = Date.now();
    api('manual/act', { action: 'typing', channelId: MC.channel }).catch(() => {});
  }
});

async function findUser() {
  const q = $('mUser').value.trim();
  if (!q) return;
  try {
    const r = await api('manual/users', { query: q, guildId: $('mGuild').value });
    $('mUsers').innerHTML = r.users.length ? r.users.map((u) =>
      '<div class="ch" onclick="mOpenDm(\'' + u.id + '\')"><img src="' + esc(u.avatar) + '" style="width:18px;height:18px;border-radius:50%;vertical-align:middle"> ' +
      esc(u.name) + ' <span class="dim">' + esc(u.tag) + (u.bot ? ' · 봇' : '') + '</span></div>').join('')
      : '<div class="dim" style="font-size:12px;margin-top:6px">찾지 못했습니다</div>';
  } catch (e) { mSay(e.message, false); }
}

async function mOpenDm(userId) {
  try {
    const r = await api('manual/dm', { userId });
    $('mUsers').innerHTML = '';
    $('mUser').value = '';
    await mOpen(r.channelId);
  } catch (e) { mSay(e.message, false); }
}

async function mVoiceJoin(channelId) {
  try {
    mSay('들어가는 중...', true);
    const r = await api('manual/act', { action: 'voiceJoin', guildId: MC.guild, channelId });
    mSay(r.done, true);
  } catch (e) { mSay(e.message, false); }
  mLoadChannels();
}

async function mVoiceLeave() {
  try {
    const r = await api('manual/act', { action: 'voiceLeave', guildId: MC.guild });
    mSay(r.done, true);
  } catch (e) { mSay(e.message, false); }
  mLoadChannels();
}

// 이 탭을 보고 있을 때만 새로 읽는다
setInterval(() => {
  if (!$('manual').classList.contains('on') || document.visibilityState !== 'visible') return;
  mPoll(false);
}, 4000);
setInterval(() => {
  if ($('manual').classList.contains('on') && document.visibilityState === 'visible' && MC.guild) mLoadChannels();
}, 15000);

setInterval(() => { refresh().catch(() => {}); }, 5000);
setInterval(() => { if ($('logAuto').checked && $('log').classList.contains('on')) loadLog(); }, 3000);
refresh().catch((e) => { document.body.innerHTML = '<main><div class="card">' + esc(e.message) + '</div></main>'; });
</script>
</body></html>`;

module.exports = { PAGE };
