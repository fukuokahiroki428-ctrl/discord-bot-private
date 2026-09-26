// 제어판 "디스코드 화면" (/discord).
// 봇 계정을 사람 계정처럼 쓰도록 디스코드 앱과 같은 모양으로 만든 한 장짜리 화면이다.
//   왼쪽부터: 서버 아이콘 줄 · 채널 목록(+음성 연결·내 정보) · 대화 · 멤버 목록
// 자료는 panel-manual.js 의 /api/manual/* 를, 음성 통화는 /voice 웹소켓(voice-call.js)을 쓴다.
//
// 이 파일은 String.raw 템플릿이라 안에서 백틱(역따옴표)과 달러-중괄호를 쓰면 안 된다.
// 백틱이 필요한 정규식은 \x60 으로 쓴다.
const DISCORD_PAGE = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>봇 디스코드</title>
<style>
  :root {
    color-scheme: dark;
    --bg1:#313338; --bg2:#2b2d31; --bg3:#1e1f22; --bg4:#111214;
    --hover:#35373c; --sel:#404249; --text:#dbdee1; --muted:#949ba4; --head:#f2f3f5;
    --blurple:#5865f2; --green:#23a55a; --red:#f23f43; --yellow:#f0b232; --link:#00a8fc;
  }
  * { box-sizing:border-box; }
  html, body { margin:0; height:100%; overflow:hidden; background:var(--bg3); color:var(--text);
    font-family:"gg sans","Noto Sans KR","Malgun Gothic","맑은 고딕",system-ui,sans-serif; font-size:15px; }
  button { font-family:inherit; }
  a { color:var(--link); text-decoration:none; } a:hover { text-decoration:underline; }
  ::-webkit-scrollbar { width:8px; height:8px; } ::-webkit-scrollbar-thumb { background:#1a1b1e; border-radius:4px; }
  ::-webkit-scrollbar-track { background:transparent; }

  #app { display:grid; grid-template-columns:72px 240px 1fr 240px; height:100vh; }
  #app.nomem { grid-template-columns:72px 240px 1fr 0; }
  #app.nomem #members { display:none; }

  /* 서버 아이콘 줄 */
  #rail { background:var(--bg3); overflow-y:auto; padding:12px 0; display:flex; flex-direction:column; align-items:center; gap:8px; }
  #rail::-webkit-scrollbar { display:none; }
  .gi { width:48px; height:48px; border-radius:50%; background:var(--bg1); display:flex; align-items:center; justify-content:center;
        cursor:pointer; color:var(--text); font-size:14px; font-weight:600; transition:border-radius .15s, background .15s;
        position:relative; flex:none; overflow:visible; }
  .gi img { width:48px; height:48px; border-radius:inherit; object-fit:cover; }
  .gi:hover, .gi.on { border-radius:16px; background:var(--blurple); color:#fff; }
  .gi::before { content:""; position:absolute; left:-16px; width:8px; border-radius:0 4px 4px 0; background:#fff; height:0; transition:height .15s; }
  .gi:hover::before { height:20px; } .gi.on::before { height:40px; }
  .gi .tip { display:none; position:fixed; left:78px; background:var(--bg4); color:var(--head); padding:6px 10px; border-radius:5px;
             font-size:14px; white-space:nowrap; z-index:50; pointer-events:none; box-shadow:0 4px 12px #0008; }
  .gi:hover .tip { display:block; }
  .gi .vo { position:absolute; right:-3px; bottom:-3px; background:var(--green); border:3px solid var(--bg3); border-radius:50%;
            width:18px; height:18px; font-size:9px; display:flex; align-items:center; justify-content:center; }
  .rsep { width:32px; height:2px; background:var(--hover); border-radius:1px; flex:none; }

  /* 채널 목록 */
  #side { background:var(--bg2); display:flex; flex-direction:column; min-height:0; }
  #sideHead { height:48px; padding:0 16px; display:flex; align-items:center; font-weight:600; color:var(--head);
              box-shadow:0 1px 0 #0003, 0 1.5px 0 #0001; flex:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #sideHead input { width:100%; background:var(--bg3); border:0; border-radius:4px; color:var(--text); padding:6px 8px; font-size:13px; }
  #chans { flex:1; overflow-y:auto; padding:8px 8px 12px; }
  .cat { display:flex; align-items:center; gap:2px; margin:16px 0 4px; padding:0 2px; color:var(--muted); font-size:12px;
         font-weight:600; letter-spacing:.02em; cursor:pointer; user-select:none; text-transform:uppercase; }
  .cat:hover { color:var(--text); }
  .cat .ar { font-size:9px; width:12px; transition:transform .1s; }
  .cat.fold .ar { transform:rotate(-90deg); }
  .ch { display:flex; align-items:center; gap:6px; padding:6px 8px; margin:1px 0; border-radius:4px; color:var(--muted);
        cursor:pointer; white-space:nowrap; overflow:hidden; }
  .ch:hover { background:var(--hover); color:var(--text); }
  .ch.on { background:var(--sel); color:#fff; }
  .ch .ic { width:20px; text-align:center; font-size:17px; opacity:.8; flex:none; }
  .ch .nm { flex:1; overflow:hidden; text-overflow:ellipsis; }
  .ch .chat { display:none; font-size:13px; padding:0 4px; border-radius:3px; }
  .ch:hover .chat { display:block; } .ch .chat:hover { background:var(--bg3); }
  .ch.nosend { opacity:.6; }
  .vm { display:flex; align-items:center; gap:8px; padding:3px 8px 3px 36px; color:var(--muted); font-size:14px; border-radius:4px; }
  .vm:hover { background:var(--hover); color:var(--text); }
  .vm img { width:24px; height:24px; border-radius:50%; box-shadow:0 0 0 2px transparent; transition:box-shadow .1s; }
  .vm.talk img { box-shadow:0 0 0 2px var(--green); }
  .vm .st { margin-left:auto; font-size:12px; }
  .dm { display:flex; align-items:center; gap:12px; padding:6px 8px; border-radius:4px; color:var(--muted); cursor:pointer; margin:1px 0; }
  .dm:hover { background:var(--hover); color:var(--text); } .dm.on { background:var(--sel); color:#fff; }
  .dm img { width:32px; height:32px; border-radius:50%; }
  .dm .x { margin-left:auto; display:none; font-size:14px; } .dm:hover .x { display:block; }

  /* 음성 연결 · 내 정보 */
  #voiceBar { background:var(--bg2); border-bottom:1px solid var(--hover); padding:8px 10px; display:none; flex:none; }
  #voiceBar.on { display:flex; align-items:center; gap:8px; background:#232428; }
  #voiceBar .t { flex:1; min-width:0; }
  #voiceBar .g { color:var(--green); font-weight:600; font-size:14px; }
  #voiceBar .g.wait { color:var(--yellow); }
  #voiceBar .s { color:var(--muted); font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #userBar { background:#232428; height:52px; padding:0 8px; display:flex; align-items:center; gap:8px; flex:none; }
  #userBar .av { position:relative; width:32px; height:32px; flex:none; }
  #userBar .av img { width:32px; height:32px; border-radius:50%; box-shadow:0 0 0 2px transparent; }
  #userBar .av.talk img { box-shadow:0 0 0 2px var(--green); }
  #userBar .av i { position:absolute; right:-2px; bottom:-2px; width:12px; height:12px; border-radius:50%; background:var(--green);
                   border:3px solid #232428; }
  #userBar .who { flex:1; min-width:0; line-height:1.2; }
  #userBar .who b { display:block; color:var(--head); font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #userBar .who span { color:var(--muted); font-size:12px; }
  .ib { background:none; border:0; color:var(--muted); width:32px; height:32px; border-radius:4px; cursor:pointer;
        display:flex; align-items:center; justify-content:center; position:relative; flex:none; }
  .ib:hover { background:var(--hover); color:var(--text); }
  .ib svg { width:20px; height:20px; }
  .ib.off { color:var(--red); }
  .ib.off::after { content:""; position:absolute; width:22px; height:2px; background:var(--red); transform:rotate(-45deg); border-radius:1px; }
  .ib.hang { color:var(--text); } .ib.hang:hover { color:var(--red); }

  /* 대화 */
  #main { background:var(--bg1); display:flex; flex-direction:column; min-width:0; min-height:0; }
  #chatHead { height:48px; padding:0 16px; display:flex; align-items:center; gap:10px; flex:none;
              box-shadow:0 1px 0 #0003, 0 1.5px 0 #0001; min-width:0; }
  #chatHead .hic { color:var(--muted); font-size:22px; }
  #chatHead b { color:var(--head); white-space:nowrap; }
  #chatHead .topic { color:var(--muted); font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:1;
                     border-left:1px solid var(--sel); padding-left:10px; margin-left:4px; }
  #chatHead .sp { flex:1; }
  #menuBtn { display:none; }
  #msgs { flex:1; overflow-y:auto; overflow-x:hidden; padding:16px 0 8px; }
  .welcome { padding:16px; margin-top:auto; }
  .welcome .big { width:68px; height:68px; border-radius:50%; background:var(--sel); display:flex; align-items:center;
                  justify-content:center; font-size:38px; color:#fff; margin-bottom:8px; }
  .welcome h1 { color:var(--head); margin:8px 0; font-size:30px; }
  .welcome p { color:var(--muted); margin:0; }
  .more { text-align:center; padding:8px; }
  .more button { background:var(--bg2); color:var(--text); border:0; border-radius:4px; padding:6px 14px; cursor:pointer; }
  .div { display:flex; align-items:center; margin:18px 16px 6px; color:var(--muted); font-size:12px; font-weight:600; }
  .div::before, .div::after { content:""; flex:1; height:1px; background:var(--sel); }
  .div span { padding:0 6px; }
  .m { position:relative; padding:2px 48px 2px 72px; min-height:22px; }
  .m.first { margin-top:17px; padding-top:2px; }
  .m:hover { background:#2e3035; }
  .m.me { background:#444037; box-shadow:inset 2px 0 0 var(--yellow); } .m.me:hover { background:#4a4538; }
  .m.rp { background:#393c5a; box-shadow:inset 2px 0 0 var(--blurple); }
  .m .av { position:absolute; left:16px; top:4px; width:40px; height:40px; border-radius:50%; cursor:pointer; }
  .m .h { line-height:22px; }
  .m .an { color:var(--head); font-weight:500; cursor:pointer; }
  .m .an:hover { text-decoration:underline; }
  .m .bt { background:var(--blurple); color:#fff; font-size:10px; font-weight:600; border-radius:3px; padding:1px 4px; margin-left:4px;
           vertical-align:2px; }
  .m .ts { color:var(--muted); font-size:12px; margin-left:6px; }
  .m .lt { position:absolute; left:0; width:72px; text-align:center; color:var(--muted); font-size:11px; top:5px; display:none; }
  .m:hover .lt { display:block; }
  .m .tx { white-space:pre-wrap; word-wrap:break-word; line-height:1.375; }
  .m .tx .ed { color:var(--muted); font-size:11px; }
  .m .tx.jumbo img.em { width:48px; height:48px; }
  .m .ref { display:flex; align-items:center; gap:4px; color:var(--muted); font-size:13px; margin:0 0 2px -40px; line-height:18px;
            white-space:nowrap; overflow:hidden; }
  .m .ref::before { content:""; width:30px; height:10px; border-left:2px solid #4e5058; border-top:2px solid #4e5058;
                    border-top-left-radius:6px; margin-top:8px; flex:none; margin-right:2px; }
  .m .ref b { color:var(--head); font-weight:500; }
  .m .sys { color:var(--muted); }
  .m .sys b { color:var(--head); }
  img.em { width:22px; height:22px; vertical-align:bottom; object-fit:contain; }
  .mention { background:#5865f24d; color:#c9cdfb; border-radius:3px; padding:0 2px; font-weight:500; cursor:pointer; }
  .mention:hover { background:var(--blurple); color:#fff; }
  code { background:var(--bg3); border-radius:4px; padding:1px 4px; font-size:85%; font-family:Consolas,"D2Coding",monospace; }
  pre.cb { background:var(--bg2); border:1px solid var(--bg3); border-radius:4px; padding:8px; margin:4px 0; white-space:pre-wrap;
           font-family:Consolas,"D2Coding",monospace; font-size:13px; }
  .quote { border-left:4px solid #4e5058; padding-left:10px; }
  .spoiler { background:var(--bg3); color:transparent; border-radius:3px; cursor:pointer; }
  .spoiler.show { background:#ffffff1a; color:inherit; }
  .h1 { font-size:24px; font-weight:700; color:var(--head); } .h2 { font-size:20px; font-weight:700; color:var(--head); }
  .h3 { font-size:16px; font-weight:700; color:var(--head); }
  .emb { display:grid; max-width:520px; background:var(--bg2); border-left:4px solid var(--bg3); border-radius:4px;
         padding:8px 16px 12px 12px; margin-top:4px; gap:6px; }
  .emb .ea { font-size:13px; font-weight:600; color:var(--head); }
  .emb .et { font-weight:600; color:var(--head); }
  .emb .ed2 { font-size:14px; white-space:pre-wrap; }
  .emb .ef { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
  .emb .ef div { grid-column:span 3; font-size:14px; } .emb .ef div.in { grid-column:span 1; }
  .emb .ef b { display:block; font-size:13px; color:var(--head); }
  .emb img { max-width:100%; max-height:300px; border-radius:4px; }
  .emb .foot { font-size:12px; color:var(--muted); }
  .att img { max-width:min(400px,100%); max-height:300px; border-radius:8px; margin-top:4px; display:block; cursor:pointer; }
  .file { display:flex; align-items:center; gap:10px; background:var(--bg2); border:1px solid var(--bg3); border-radius:8px;
          padding:10px; max-width:420px; margin-top:4px; }
  .file .fi { font-size:28px; }
  .rx { display:flex; flex-wrap:wrap; gap:4px; margin-top:4px; }
  .rx span { background:var(--bg2); border:1px solid transparent; border-radius:8px; padding:2px 6px; font-size:14px; cursor:pointer;
             display:flex; align-items:center; gap:4px; color:var(--muted); }
  .rx span:hover { border-color:#4e5058; }
  .rx span.me { background:#373a6d; border-color:var(--blurple); color:#dee0fc; }
  .rx img { width:18px; height:18px; }
  .tools { position:absolute; right:14px; top:-16px; display:none; background:var(--bg1); border:1px solid #2b2d31;
           border-radius:4px; box-shadow:0 0 0 1px #0000000f; z-index:3; }
  .m:hover .tools, .m.menu .tools { display:flex; }
  .tools button { background:none; border:0; color:var(--muted); width:32px; height:32px; cursor:pointer; font-size:16px; }
  .tools button:hover { background:var(--hover); color:var(--text); }
  .thr { color:var(--link); font-size:13px; cursor:pointer; margin-top:2px; }
  .editBox textarea { width:100%; background:#383a40; border:0; border-radius:8px; color:var(--text); padding:10px; font:inherit; resize:none; }
  .editBox .hint { font-size:12px; color:var(--muted); }

  /* 글쓰기 */
  #compose { padding:0 16px 24px; flex:none; position:relative; }
  #replyBar { display:none; background:var(--bg2); border-radius:8px 8px 0 0; padding:8px 12px; font-size:14px; color:var(--muted); }
  #replyBar.on { display:flex; } #replyBar b { color:var(--head); } #replyBar .sp { flex:1; }
  #replyBar button { background:none; border:0; color:var(--muted); cursor:pointer; font-size:16px; }
  #chips { display:none; background:#383a40; padding:10px 16px 0; gap:8px; flex-wrap:wrap; border-radius:8px 8px 0 0; }
  #chips.on { display:flex; }
  #chips div { background:var(--bg2); border-radius:4px; padding:6px 10px; font-size:13px; }
  #chips button { background:none; border:0; color:var(--red); cursor:pointer; }
  .box { display:flex; align-items:flex-start; background:#383a40; border-radius:8px; padding:0 8px; }
  #replyBar.on + #chips.on { border-radius:0; }
  #replyBar.on ~ .box, #chips.on ~ .box { border-radius:0 0 8px 8px; }
  .box .ib { margin-top:6px; }
  #text { flex:1; background:none; border:0; color:var(--text); font:inherit; resize:none; padding:11px 4px; max-height:40vh;
          outline:none; line-height:1.375; min-height:44px; }
  #text::placeholder { color:#6d6f78; }
  #typing { height:20px; font-size:12px; color:var(--muted); padding:2px 16px 0; margin-top:-22px; position:absolute; bottom:2px; }

  /* 멤버 */
  #members { background:var(--bg2); overflow-y:auto; padding:0 8px 16px; }
  .mg { color:var(--muted); font-size:12px; font-weight:600; margin:24px 8px 4px; text-transform:uppercase; }
  .mb { display:flex; align-items:center; gap:12px; padding:5px 8px; border-radius:4px; cursor:pointer; }
  .mb:hover { background:var(--hover); }
  .mb img { width:32px; height:32px; border-radius:50%; }
  .mb .nm { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--muted); }
  .mb:hover .nm { color:var(--text); }

  /* 떠 있는 것들 */
  .pop { position:fixed; z-index:40; background:var(--bg3); border-radius:8px; box-shadow:0 8px 24px #000a; }
  #menu { padding:6px 8px; min-width:190px; }
  #menu div { padding:7px 8px; border-radius:3px; cursor:pointer; font-size:14px; color:#b5bac1; }
  #menu div:hover { background:var(--blurple); color:#fff; }
  #menu div.red { color:var(--red); } #menu div.red:hover { background:var(--red); color:#fff; }
  #menu hr { border:0; border-top:1px solid var(--hover); margin:4px 0; }
  #emoji { width:360px; height:380px; display:flex; flex-direction:column; background:var(--bg2); }
  #emoji input { margin:10px; background:var(--bg3); border:0; border-radius:4px; color:var(--text); padding:7px 10px; font:inherit; }
  #emoji .grid { flex:1; overflow-y:auto; padding:0 10px 10px; }
  #emoji .gh { font-size:12px; color:var(--muted); font-weight:600; margin:8px 0 4px; }
  #emoji button { background:none; border:0; width:40px; height:40px; font-size:24px; cursor:pointer; border-radius:4px; }
  #emoji button:hover { background:var(--hover); }
  #emoji button img { width:30px; height:30px; object-fit:contain; }
  #ac { left:0; right:0; bottom:100%; margin:0 16px 8px; position:absolute; background:var(--bg2); border-radius:8px;
        padding:8px 0; display:none; z-index:10; box-shadow:0 4px 16px #0008; }
  #ac.on { display:block; }
  #ac .t { font-size:12px; color:var(--muted); font-weight:600; padding:0 12px 6px; }
  #ac div.o { display:flex; align-items:center; gap:10px; padding:6px 12px; cursor:pointer; }
  #ac div.o.on, #ac div.o:hover { background:var(--sel); }
  #ac img { width:24px; height:24px; border-radius:50%; }
  #ac .u { color:var(--muted); font-size:13px; }
  #card { width:300px; overflow:hidden; background:#232428; }
  #card .bn { height:60px; }
  #card .ci { padding:0 16px 16px; }
  #card img { width:80px; height:80px; border-radius:50%; border:6px solid #232428; margin-top:-40px; }
  #card h3 { margin:6px 0 0; color:var(--head); }
  #card .u { color:var(--muted); font-size:14px; }
  #card button { width:100%; margin-top:10px; }
  .btn { background:var(--blurple); color:#fff; border:0; border-radius:4px; padding:9px 16px; cursor:pointer; font-size:14px; font-weight:500; }
  .btn:hover { background:#4752c4; } .btn.gray { background:#4e5058; } .btn.gray:hover { background:#6d6f78; }
  .btn.red { background:#da373c; } .btn.red:hover { background:#a12828; }
  #toast { position:fixed; left:50%; bottom:90px; transform:translateX(-50%); background:var(--bg4); color:var(--head); padding:10px 16px;
           border-radius:6px; box-shadow:0 8px 24px #000a; z-index:60; font-size:14px; display:none; max-width:80vw; }
  #toast.on { display:block; } #toast.bad { background:#5c1f22; }
  #lightbox { position:fixed; inset:0; background:#000c; display:none; align-items:center; justify-content:center; z-index:70; }
  #lightbox.on { display:flex; } #lightbox img { max-width:90vw; max-height:90vh; }
  dialog { background:var(--bg1); color:var(--text); border:0; border-radius:8px; padding:16px; width:min(440px,92vw); }
  dialog::backdrop { background:#000b; }
  dialog h3 { margin:0 0 12px; color:var(--head); }
  dialog select, dialog input[type=text] { width:100%; background:var(--bg3); color:var(--text); border:0; border-radius:4px; padding:10px; font:inherit; }
  dialog .row { display:flex; gap:8px; justify-content:flex-end; margin-top:16px; }

  /* 설정 (디스코드 사용자 설정처럼 화면 전체) */
  #settings { position:fixed; inset:0; display:none; z-index:80; background:var(--bg1); }
  #settings.on { display:flex; }
  #settings nav { width:max(218px, calc((100vw - 900px) / 2)); background:var(--bg2); display:flex; justify-content:flex-end; padding:60px 6px 0 20px; }
  #settings nav div { width:192px; }
  #settings nav .nh { font-size:12px; font-weight:700; color:var(--muted); padding:6px 10px; text-transform:uppercase; }
  #settings nav .ni { padding:7px 10px; border-radius:4px; color:var(--muted); cursor:pointer; margin-bottom:2px; }
  #settings nav .ni:hover { background:var(--hover); color:var(--text); } #settings nav .ni.on { background:var(--sel); color:#fff; }
  #settings .body { flex:1; overflow-y:auto; padding:60px 40px 80px; }
  #settings .inner { max-width:740px; position:relative; }
  #settings h2 { color:var(--head); font-size:20px; margin:0 0 20px; }
  #settings h4 { color:var(--muted); font-size:12px; text-transform:uppercase; margin:24px 0 8px; font-weight:700; }
  #settings .two { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  #settings select { width:100%; background:var(--bg3); color:var(--text); border:0; border-radius:4px; padding:10px; font:inherit; }
  #settings input[type=range] { width:100%; accent-color:var(--blurple); }
  #settings .note { color:var(--muted); font-size:14px; line-height:1.5; }
  #settings .warnbox { background:#f0b2321a; border:1px solid var(--yellow); border-radius:4px; padding:10px; font-size:14px; margin-top:10px; }
  #settings hr { border:0; border-top:1px solid var(--sel); margin:28px 0; }
  #settings .close { position:absolute; right:-60px; top:-4px; width:36px; height:36px; border:2px solid var(--muted); border-radius:50%;
                     background:none; color:var(--muted); font-size:18px; cursor:pointer; }
  #settings .close:hover { background:var(--hover); color:#fff; }
  .meter { position:relative; height:10px; background:var(--bg3); border-radius:5px; overflow:hidden; margin-top:8px; }
  .meter .lv { position:absolute; left:0; top:0; bottom:0; width:0; background:var(--green); transition:width .05s; }
  .meter .lv.quiet { background:var(--yellow); }
  .meter .th { position:absolute; top:0; bottom:0; width:2px; background:#fff; }
  .radio { display:flex; align-items:center; gap:10px; background:var(--bg2); border-radius:4px; padding:10px 12px; margin-bottom:8px; cursor:pointer; }
  .radio.on { background:var(--sel); } .radio input { accent-color:var(--blurple); }
  .sw { display:flex; align-items:center; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--sel); }
  .sw small { display:block; color:var(--muted); font-size:13px; margin-top:2px; }
  .sw input { width:40px; height:22px; accent-color:var(--green); }

  @media (max-width:1100px) { #app { grid-template-columns:72px 240px 1fr 0; } #members { display:none; }
    #app.showmem #members { display:block; position:fixed; right:0; top:48px; bottom:0; width:240px; z-index:20; box-shadow:-4px 0 12px #0008; } }
  @media (max-width:760px) {
    #app { grid-template-columns:1fr; }
    #rail, #side { position:fixed; top:0; bottom:0; z-index:30; transform:translateX(-120%); transition:transform .15s; }
    #rail { left:0; width:72px; } #side { left:72px; width:min(280px, calc(100vw - 72px)); }
    #app.nav #rail, #app.nav #side { transform:none; }
    #menuBtn { display:flex; }
    .m { padding-right:12px; } .tools { top:-12px; }
    #settings nav { display:none; } #settings .body { padding:20px 16px 60px; } #settings .two { grid-template-columns:1fr; }
    #settings .close { right:0; top:-10px; }
  }
</style></head><body>

<div id="app">
  <nav id="rail"></nav>
  <aside id="side">
    <div id="sideHead"></div>
    <div id="chans"></div>
    <div id="voiceBar">
      <div class="t"><div class="g" id="vbState">음성 연결됨</div><div class="s" id="vbWhere"></div></div>
      <button class="ib hang" title="연결 끊기" onclick="leaveVoice()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.1 13.9c-.9-.9-3.7-2.6-5.2-2.9-.5-.1-1 .1-1.3.4l-1 1c-2.2-1-3.9-2.8-4.9-4.9l1-1c.3-.3.5-.8.4-1.3C9.8 3.7 8.1.9 7.2 0 6.8-.4 6.1-.4 5.7 0L3.3 2.4C2.5 3.2 2.1 4.4 2.4 5.5c1.6 7 7.1 12.5 14.1 14.1 1.1.3 2.3-.1 3.1-.9l2.4-2.4c.4-.4.4-1.1 0-1.5z" transform="rotate(135 12 12)"/></svg></button>
    </div>
    <div id="userBar">
      <div class="av" id="ubAv"><img id="ubImg" alt=""><i></i></div>
      <div class="who"><b id="ubName">봇</b><span id="ubSub">봇 계정</span></div>
      <button class="ib" id="btnMute" title="마이크 끄기" onclick="toggleMute()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z"/></svg></button>
      <button class="ib" id="btnDeaf" title="헤드셋 끄기" onclick="toggleDeaf()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-10 10v7a3 3 0 0 0 3 3h1a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2H4v-2a8 8 0 0 1 16 0v2h-2a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1a3 3 0 0 0 3-3v-7A10 10 0 0 0 12 2z"/></svg></button>
      <button class="ib" title="사용자 설정 (마이크·스피커)" onclick="openSettings()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.3 7.3 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.3 7.3 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.3 7.3 0 0 0 1.7 1L11 21h4l.4-2.9a7.3 7.3 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg></button>
    </div>
  </aside>

  <main id="main">
    <div id="chatHead"></div>
    <div id="msgs"></div>
    <div id="compose">
      <div id="ac"></div>
      <div id="replyBar"></div>
      <div id="chips"></div>
      <div class="box">
        <button class="ib" title="파일 올리기" onclick="$('file').click()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"/></svg></button>
        <textarea id="text" rows="1" disabled placeholder="채널을 고르세요"></textarea>
        <button class="ib" title="이모지" onclick="openEmoji(event, null)">😀</button>
      </div>
      <input type="file" id="file" multiple hidden>
      <div id="typing"></div>
    </div>
  </main>

  <aside id="members"></aside>
</div>

<div id="menu" class="pop" hidden></div>
<div id="emoji" class="pop" hidden></div>
<div id="card" class="pop" hidden></div>
<div id="toast"></div>
<div id="lightbox" onclick="this.className=''"><img id="lbImg" alt=""></div>
<dialog id="dlg"></dialog>

<div id="settings">
  <nav><div>
    <div class="nh">앱 설정</div>
    <div class="ni on">음성 및 오디오</div>
    <div class="ni" onclick="window.open('/' + K, '_blank')">봇 제어판 열기 ↗</div>
  </div></nav>
  <div class="body"><div class="inner">
    <button class="close" onclick="closeSettings()" title="닫기 (Esc)">✕</button>
    <h2>음성 설정</h2>
    <div class="two">
      <div><h4>입력 장치 (마이크)</h4><select id="sIn" onchange="setVS('input', this.value)"></select></div>
      <div><h4>출력 장치 (스피커)</h4><select id="sOut" onchange="setVS('output', this.value)"></select></div>
    </div>
    <div id="sPerm"></div>
    <div class="two">
      <div><h4>입력 음량 <span id="sInV"></span></h4><input type="range" id="sInVol" min="0" max="200" oninput="setVS('inVol', +this.value)"></div>
      <div><h4>출력 음량 <span id="sOutV"></span></h4><input type="range" id="sOutVol" min="0" max="200" oninput="setVS('outVol', +this.value)"></div>
    </div>
    <h4>마이크 테스트</h4>
    <div class="note">문제가 있나요? 버튼을 누르고 말해 보세요. 내 목소리가 스피커로 다시 들립니다 (헤드셋을 쓰면 울림이 없습니다).</div>
    <div style="display:flex;gap:12px;align-items:center;margin-top:10px">
      <button class="btn" id="sTest" onclick="toggleTest()">확인해 볼까요?</button>
      <div class="meter" style="flex:1;margin:0"><div class="lv" id="sTestLv"></div></div>
    </div>
    <hr>
    <h4>입력 모드</h4>
    <label class="radio" id="rVad"><input type="radio" name="mode" onchange="setVS('mode','vad')"> 음성 감지 — 말하면 저절로 켜집니다</label>
    <label class="radio" id="rPtt"><input type="radio" name="mode" onchange="setVS('mode','ptt')"> 눌러서 말하기 — 키를 누르고 있는 동안만</label>
    <div id="vadBox">
      <h4>입력 감도</h4>
      <div class="sw" style="border:0;padding:0 0 8px"><div>자동으로 입력 감도 정하기<small>끄면 아래 막대로 직접 정합니다</small></div>
        <input type="checkbox" id="sAuto" onchange="setVS('autoTh', this.checked)"></div>
      <div id="thBox">
        <input type="range" id="sTh" min="-100" max="0" oninput="setVS('threshold', +this.value)">
        <div class="meter"><div class="lv" id="sVadLv"></div><div class="th" id="sThMark"></div></div>
        <div class="note" style="margin-top:6px">초록색이 흰 선을 넘으면 소리가 나갑니다. 지금 <span id="sDb">-</span> dB · 기준 <span id="sThV"></span> dB</div>
      </div>
    </div>
    <div id="pttBox">
      <h4>단축키</h4>
      <div style="display:flex;gap:10px;align-items:center">
        <button class="btn gray" id="sKey" onclick="captureKey()"></button>
        <span class="note">이 화면을 보고 있을 때만 됩니다 (브라우저 제한). 글 쓰는 칸에 있을 때는 안 됩니다.</span>
      </div>
      <h4>눌러서 말하기를 뗀 뒤 조금 더 보내기</h4>
      <input type="range" id="sPttDelay" min="0" max="2000" step="20" oninput="setVS('pttDelay', +this.value)">
      <div class="note"><span id="sPttDelayV"></span></div>
    </div>
    <hr>
    <h4>음성 처리</h4>
    <div class="sw"><div>에코 제거<small>스피커 소리가 마이크로 다시 들어가는 것을 막습니다</small></div><input type="checkbox" id="sEcho" onchange="setVS('echo', this.checked)"></div>
    <div class="sw"><div>잡음 제거<small>선풍기·키보드 같은 잡음을 줄입니다</small></div><input type="checkbox" id="sNoise" onchange="setVS('noise', this.checked)"></div>
    <div class="sw"><div>자동 음량 조절<small>목소리 크기를 알아서 맞춥니다</small></div><input type="checkbox" id="sAgc" onchange="setVS('agc', this.checked)"></div>
    <hr>
    <div class="note">
      여기서 말한 것은 <b>봇 목소리</b>로 음성 채널에 나가고, 채널 사람들의 목소리는 이 PC 스피커로 들립니다.<br>
      통화하는 동안 그 서버에서는 음악·읽어주기를 쓸 수 없습니다. 이 탭을 닫으면 통화도 끝납니다.<br>
      설정은 이 브라우저에 저장됩니다.
    </div>
  </div></div>
</div>

<script>
const K = location.search;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const q1 = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
function store(key, val) { try { if (val === undefined) return JSON.parse(localStorage.getItem(key)); localStorage.setItem(key, JSON.stringify(val)); } catch { return null; } }

async function api(path, body) {
  const res = await fetch('/api/' + path + K, body ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch {
    throw new Error(res.status === 403 ? '열쇠말이 맞지 않습니다. [봇 관리] P번으로 제어판을 다시 여세요.' : '봇이 알 수 없는 답을 했습니다 (' + res.status + ')');
  }
  if (!res.ok) throw new Error(data.error || '실패');
  return data;
}

let toastTimer = 0;
function toast(text, bad) {
  const t = $('toast');
  t.textContent = text;
  t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3000);
}

// ── 상태 ─────────────────────────────────────────────────
const S = {
  me: null, guilds: [], gid: store('lastGuild') || '@me', g: null, cid: null, chan: null,
  msgs: [], more: false, reply: null, members: null, files: [], ment: {}, lastTyping: 0,
  fold: store('fold') || {}, dms: store('dms') || [], sig: '', editing: null, lastCh: store('lastCh') || {},
};

function initials(name) {
  return String(name).split(/\s+/).map((w) => w[0]).join('').slice(0, 3);
}

// ── 서버 아이콘 줄 ────────────────────────────────────────
async function loadGuilds() {
  try {
    const r = await api('manual/guilds');
    S.me = r.me;
    S.guilds = r.guilds;
    $('ubImg').src = r.me.avatar;
    $('ubName').textContent = r.me.name;
    drawRail();
  } catch (e) { toast(e.message, true); }
}

function drawRail() {
  const inVoice = V.joined ? V.joined.guildId : null;
  $('rail').innerHTML =
    '<div class="gi' + (S.gid === '@me' ? ' on' : '') + '" onclick="pickGuild(\'@me\')">' +
      (S.me ? '<img src="' + esc(S.me.avatar) + '" alt="">' : 'DM') + '<span class="tip">다이렉트 메시지</span></div>' +
    '<div class="rsep"></div>' +
    S.guilds.map((g) =>
      '<div class="gi' + (S.gid === g.id ? ' on' : '') + '" onclick="pickGuild(\'' + g.id + '\')">' +
      (g.icon ? '<img src="' + esc(g.icon) + '" alt="">' : esc(initials(g.name))) +
      (inVoice === g.id ? '<span class="vo">🔊</span>' : '') +
      '<span class="tip">' + esc(g.name) + '</span></div>').join('');
  // 툴팁 높이를 아이콘에 맞춘다 (position:fixed 라 직접 계산)
  document.querySelectorAll('.gi').forEach((el) => {
    el.onmouseenter = () => { const t = el.querySelector('.tip'); if (t) t.style.top = (el.getBoundingClientRect().top + 12) + 'px'; };
  });
}

async function pickGuild(id) {
  if (S.gid !== id) {
    S.gid = id;
    store('lastGuild', id);
    S.g = null;
    S.members = null;
    drawRail();
  }
  if (id === '@me') {
    drawHome();
    const last = S.dms[0];
    if (!S.cid || !S.dms.some((d) => d.channelId === S.cid)) {
      if (last) openChannel(last.channelId); else clearChat();
    }
    $('members').innerHTML = '';
    return;
  }
  await loadChannels();
  const want = S.lastCh[id];
  const first = S.g && S.g.channels.find((c) => c.id === want) || (S.g && S.g.channels.find((c) => c.kind === 'text'));
  if (first && (!S.cid || !S.g.channels.some((c) => c.id === S.cid))) openChannel(first.id);
  loadMembers();
}

// ── 채널 목록 ─────────────────────────────────────────────
async function loadChannels() {
  if (S.gid === '@me') return;
  try {
    S.g = await api('manual/channels/' + S.gid);
    drawChannels();
  } catch (e) { $('chans').innerHTML = '<div style="padding:16px;color:var(--red)">' + esc(e.message) + '</div>'; }
}

function drawChannels() {
  const g = S.g;
  if (!g || S.gid === '@me') return;
  $('sideHead').innerHTML = '<span style="overflow:hidden;text-overflow:ellipsis">' + esc(g.guild.name) + '</span>';
  const out = [];
  let cat = null;
  let folded = false;
  for (const c of g.channels) {
    if (c.category !== cat) {
      cat = c.category;
      folded = Boolean(S.fold[g.guild.id + ':' + cat]);
      if (cat) out.push('<div class="cat' + (folded ? ' fold' : '') + '" onclick="fold(\'' + q1(cat) + '\')"><span class="ar">▼</span>' + esc(cat) + '</div>');
    }
    const on = S.cid === c.id;
    const inCall = V.joined && V.joined.channelId === c.id;
    if (folded && !on && !inCall) continue;
    if (c.kind === 'voice') {
      out.push('<div class="ch' + (on ? ' on' : '') + '" onclick="voiceClick(\'' + c.id + '\')" title="' + (c.canJoin ? '누르면 음성 채널에 들어갑니다' : '들어갈 권한이 없습니다') + '">' +
        '<span class="ic">🔊</span><span class="nm">' + esc(c.name) + '</span>' +
        '<span class="chat" title="채팅 열기" onclick="event.stopPropagation();openChannel(\'' + c.id + '\')">💬</span></div>');
      for (const p of c.people || []) {
        out.push('<div class="vm' + (V.talking.has(p.id) || (p.id === (S.me && S.me.id) && V.sending) ? ' talk' : '') + '" data-uid="' + p.id + '">' +
          '<img src="' + esc(p.avatar) + '" alt=""><span>' + esc(p.name) + '</span>' +
          '<span class="st">' + (p.deaf ? '🔇' : p.mute ? '🎙️̸' : '') + '</span></div>');
      }
    } else {
      out.push('<div class="ch' + (on ? ' on' : '') + (c.canSend ? '' : ' nosend') + '" onclick="openChannel(\'' + c.id + '\')">' +
        '<span class="ic">' + (c.kind === 'thread' ? '🧵' : '#') + '</span><span class="nm">' + esc(c.name) + '</span></div>');
    }
  }
  $('chans').innerHTML = out.join('') || '<div style="padding:16px;color:var(--muted)">봇이 볼 수 있는 채널이 없습니다</div>';
}

function fold(cat) {
  const key = S.gid + ':' + cat;
  S.fold[key] = !S.fold[key];
  store('fold', S.fold);
  drawChannels();
}

// ── DM (홈) ──────────────────────────────────────────────
function drawHome() {
  $('sideHead').innerHTML = '<input id="dmFind" placeholder="대화 찾기 또는 시작하기" onkeydown="if(event.key===\'Enter\')findDm()">';
  drawDms();
}

function drawDms(found) {
  const list = found
    ? '<div class="cat" style="cursor:default">찾은 사람</div>' + (found.length ? found.map((u) =>
        '<div class="dm" onclick="startDm(\'' + u.id + '\')"><img src="' + esc(u.avatar) + '" alt=""><span>' + esc(u.name) +
        ' <small style="color:var(--muted)">' + esc(u.tag) + (u.bot ? ' · 봇' : '') + '</small></span></div>').join('')
        : '<div style="padding:8px;color:var(--muted);font-size:14px">찾지 못했습니다</div>')
    : '';
  $('chans').innerHTML = list +
    '<div class="cat" style="cursor:default">다이렉트 메시지</div>' +
    (S.dms.length ? S.dms.map((d) =>
      '<div class="dm' + (S.cid === d.channelId ? ' on' : '') + '" onclick="openChannel(\'' + d.channelId + '\')">' +
      '<img src="' + esc(d.avatar) + '" alt=""><span>' + esc(d.name) + '</span>' +
      '<span class="x" title="목록에서 빼기" onclick="event.stopPropagation();dropDm(\'' + d.channelId + '\')">✕</span></div>').join('')
      : '<div style="padding:8px;color:var(--muted);font-size:14px;line-height:1.5">위 칸에 이름이나 사용자 ID 를 넣고 Enter.<br>이름은 봇이 들어간 서버의 멤버에서 찾습니다.</div>');
}

async function findDm() {
  const q = $('dmFind').value.trim();
  if (!q) return drawDms();
  try {
    // 이름은 서버 안에서만 찾을 수 있어, 서버마다 찾아 합친다 (ID 는 바로)
    if (/^\d{17,20}$/.test(q)) return drawDms((await api('manual/users', { query: q })).users);
    const seen = new Map();
    for (const g of S.guilds.slice(0, 10)) {
      const r = await api('manual/users', { query: q, guildId: g.id }).catch(() => ({ users: [] }));
      for (const u of r.users) seen.set(u.id, u);
    }
    drawDms([...seen.values()]);
  } catch (e) { toast(e.message, true); }
}

async function startDm(userId, user) {
  try {
    const r = await api('manual/dm', { userId });
    const u = user || { name: r.name };
    rememberDm(r.channelId, userId, r.name, u.avatar);
    if (S.gid !== '@me') { S.gid = '@me'; store('lastGuild', '@me'); drawRail(); $('members').innerHTML = ''; }
    drawHome();
    openChannel(r.channelId);
  } catch (e) { toast(e.message, true); }
}

function rememberDm(channelId, userId, name, avatar) {
  const old = S.dms.find((d) => d.channelId === channelId);
  S.dms = [{ channelId, userId, name, avatar: avatar || (old && old.avatar) || '' }].concat(S.dms.filter((d) => d.channelId !== channelId)).slice(0, 40);
  store('dms', S.dms);
}

function dropDm(id) {
  S.dms = S.dms.filter((d) => d.channelId !== id);
  store('dms', S.dms);
  if (S.cid === id) clearChat();
  drawDms();
}

// ── 대화 ─────────────────────────────────────────────────
function clearChat() {
  S.cid = null; S.chan = null; S.msgs = [];
  $('chatHead').innerHTML = '<button class="ib" id="menuBtn" onclick="$(\'app\').classList.toggle(\'nav\')">☰</button>';
  $('msgs').innerHTML = '<div class="welcome"><div class="big">💬</div><h1>봇 디스코드</h1><p>' +
    (S.gid === '@me' ? '왼쪽에서 대화를 고르거나, 위 칸에서 사람을 찾아 DM 을 시작하세요.' : '왼쪽에서 채널을 고르세요.') + '</p></div>';
  $('text').disabled = true;
  $('text').placeholder = '채널을 고르세요';
}

async function openChannel(id) {
  if (S.cid !== id) {
    S.cid = id; S.msgs = []; S.reply = null; S.sig = ''; S.editing = null;
    drawReply();
    $('msgs').innerHTML = '';
  }
  if (S.gid !== '@me') { S.lastCh[S.gid] = id; store('lastCh', S.lastCh); drawChannels(); } else drawDms();
  $('app').classList.remove('nav');
  await poll(true);
  $('text').focus();
}

async function poll(first) {
  if (!S.cid) return;
  const id = S.cid;
  try {
    const r = await api('manual/messages/' + id);
    if (S.cid !== id) return;
    S.chan = r.channel;
    drawHead();
    const oldest = r.messages.length ? r.messages[0].at : 0;
    S.msgs = (first ? [] : S.msgs.filter((m) => m.at < oldest)).concat(r.messages);
    if (first) S.more = r.more;
    if (r.channel.dm && first) {
      const other = r.messages.find((m) => !m.mine);
      const d = S.dms.find((x) => x.channelId === id);
      if (d && other && !d.avatar) { d.avatar = other.avatar; store('dms', S.dms); drawDms(); }
    }
    drawMsgs(first);
  } catch (e) {
    if (first) $('msgs').innerHTML = '<div class="welcome"><div class="big">⚠️</div><h1>열 수 없습니다</h1><p>' + esc(e.message) + '</p></div>';
  }
}

function drawHead() {
  const c = S.chan;
  if (!c) return;
  const ch = S.g && S.g.channels.find((x) => x.id === c.id);
  const icon = c.dm ? '@' : ch && ch.kind === 'voice' ? '🔊' : ch && ch.kind === 'thread' ? '🧵' : '#';
  $('chatHead').innerHTML =
    '<button class="ib" id="menuBtn" onclick="$(\'app\').classList.toggle(\'nav\')">☰</button>' +
    '<span class="hic">' + icon + '</span><b>' + esc(c.name) + '</b>' +
    (c.topic ? '<span class="topic" title="' + esc(c.topic) + '">' + esc(c.topic) + '</span>' : '<span class="sp"></span>') +
    (c.dm ? '' : '<button class="ib" title="멤버 목록" onclick="toggleMembers()"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-7 1.7-7 4v2h14v-2c0-2.3-3.7-4-7-4zm7.5-2a3.5 3.5 0 1 0-.9-6.9A5.9 5.9 0 0 1 16.9 7a5.9 5.9 0 0 1-1.3 3.9c.3.1.6.1.9.1zm1.3 2.1A5.5 5.5 0 0 1 20 17v2h3v-2c0-1.8-2.3-3.3-5.2-3.9z"/></svg></button>');
  const t = $('text');
  t.disabled = !c.canSend;
  t.placeholder = c.canSend ? (c.dm ? '@' + c.name + '에게 메시지 보내기' : (icon === '#' ? '#' : '') + c.name + '에 메시지 보내기') : '이 채널에는 봇이 글을 쓸 수 없습니다';
}

async function older() {
  if (!S.msgs.length) return;
  const id = S.cid;
  try {
    const r = await api('manual/messages/' + id + '/' + S.msgs[0].id);
    if (S.cid !== id) return;
    const box = $('msgs'), from = box.scrollHeight - box.scrollTop;
    S.msgs = r.messages.concat(S.msgs);
    S.more = r.more;
    S.sig = '';
    drawMsgs(false);
    box.scrollTop = box.scrollHeight - from;
  } catch (e) { toast(e.message, true); }
}

// 디스코드 글 꾸미기(마크다운)를 흉내 낸다
function fmt(raw, names) {
  names = names || { users: {}, roles: {}, channels: {} };
  const hold = [];
  const keep = (html) => { hold.push(html); return '\u0001' + (hold.length - 1) + '\u0002'; };
  let t = String(raw ?? '');
  t = t.replace(/\x60\x60\x60(?:[\w+-]*\n)?([\s\S]*?)\x60\x60\x60/g, (_, c) => keep('<pre class="cb">' + esc(c.replace(/\n$/, '')) + '</pre>'));
  t = t.replace(/\x60([^\x60\n]+)\x60/g, (_, c) => keep('<code>' + esc(c) + '</code>'));
  t = t.replace(/https?:\/\/[^\s<>"\u0001]+/g, (u) => keep('<a href="' + esc(u) + '" target="_blank" rel="noreferrer">' + esc(u) + '</a>'));
  t = esc(t)
    .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => '<span class="mention">@' + esc(names.users[id] || '알 수 없는 사용자') + '</span>')
    .replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => {
      const r = names.roles[id];
      return '<span class="mention"' + (r && r.color ? ' style="color:' + r.color + ';background:' + r.color + '26"' : '') + '>@' + esc(r ? r.name : '역할') + '</span>';
    })
    .replace(/&lt;#(\d+)&gt;/g, (_, id) => '<span class="mention" onclick="openChannel(\'' + id + '\')">#' + esc(names.channels[id] || '채널') + '</span>')
    .replace(/&lt;(a?):(\w+):(\d+)&gt;/g, (_, a, n, id) => '<img class="em" alt=":' + n + ':" title=":' + n + ':" src="https://cdn.discordapp.com/emojis/' + id + (a ? '.gif' : '.png') + '?size=48">')
    .replace(/(^|\s)(@everyone|@here)/g, '$1<span class="mention">$2</span>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler" onclick="this.classList.add(\'show\')">$1</span>')
    .replace(/^### (.*)$/gm, '<div class="h3">$1</div>')
    .replace(/^## (.*)$/gm, '<div class="h2">$1</div>')
    .replace(/^# (.*)$/gm, '<div class="h1">$1</div>')
    .replace(/^&gt; (.*)$/gm, '<div class="quote">$1</div>');
  return t.replace(/\u0001(\d+)\u0002/g, (_, i) => hold[+i]);
}

function when(ms, compact) {
  const d = new Date(ms), now = new Date();
  const hm = d.toLocaleTimeString('ko', { hour: 'numeric', minute: '2-digit' });
  if (compact) return hm;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return '오늘 ' + hm;
  if (d.toDateString() === y.toDateString()) return '어제 ' + hm;
  return d.toLocaleDateString('ko') + ' ' + hm;
}

function drawMsgs(forceBottom) {
  const sig = JSON.stringify(S.msgs) + S.more + S.reply;
  if (sig === S.sig) return;
  if (S.editing || !$('menu').hidden) { S.pending = true; return; }
  S.sig = sig;
  const box = $('msgs');
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 80;
  const c = S.chan || {};
  const out = [];
  if (S.more) out.push('<div class="more"><button onclick="older()">이전 메시지 더 보기</button></div>');
  else out.push('<div class="welcome"><div class="big">' + (c.dm ? '@' : '#') + '</div><h1>' + (c.dm ? esc(c.name) : '#' + esc(c.name) + '에 오신 것을 환영합니다') +
    '</h1><p>' + (c.dm ? esc(c.name) + ' 님과 나눈 다이렉트 메시지의 첫 부분이에요.' : '#' + esc(c.name) + ' 채널의 시작이에요.') + '</p></div>');
  let prev = null;
  for (const m of S.msgs) {
    const day = new Date(m.at).toDateString();
    if (!prev || new Date(prev.at).toDateString() !== day) {
      out.push('<div class="div"><span>' + new Date(m.at).toLocaleDateString('ko', { year: 'numeric', month: 'long', day: 'numeric' }) + '</span></div>');
      prev = null;
    }
    const grouped = prev && prev.authorId === m.authorId && !m.reply && !m.system && !prev.system && m.at - prev.at < 7 * 60 * 1000;
    out.push(drawMsg(m, !grouped));
    prev = m;
  }
  box.innerHTML = out.join('');
  if (forceBottom || atBottom) box.scrollTop = box.scrollHeight;
}

function drawMsg(m, first) {
  const nameStyle = m.color ? ' style="color:' + esc(m.color) + '"' : '';
  const cls = 'm' + (first ? ' first' : '') + (m.mentionsMe ? ' me' : '') + (S.reply === m.id ? ' rp' : '');
  const click = ' onclick="showCard(event,\'' + m.authorId + '\')"';
  let head = '';
  if (m.system) {
    return '<div class="' + cls + '" id="m_' + m.id + '" oncontextmenu="msgMenu(event,\'' + m.id + '\')">' +
      '<span class="lt">→</span><div class="sys">→ <b>' + esc(m.author) + '</b> ' + (m.raw ? fmt(m.raw, m.names) : '님의 시스템 메시지') +
      ' <span class="ts">' + when(m.at) + '</span></div></div>';
  }
  if (first) {
    head = (m.reply ? '<div class="ref">' + (m.reply.author ? '<b>@' + esc(m.reply.author) + '</b>' : '') + '<span>' + esc(m.reply.text || '첨부 파일') + '</span></div>' : '') +
      '<img class="av" src="' + esc(m.avatar) + '" alt=""' + click + '>' +
      '<div class="h"><span class="an"' + nameStyle + click + '>' + esc(m.author) + '</span>' +
      (m.bot ? '<span class="bt">' + (m.mine ? '나 · 봇' : '앱') + '</span>' : '') +
      '<span class="ts">' + when(m.at) + '</span>' + (m.pinned ? ' <span title="고정됨">📌</span>' : '') + '</div>';
  }
  const onlyEmoji = m.raw && !m.raw.replace(/<a?:\w+:\d+>|\p{Extended_Pictographic}|️|‍|\s/gu, '').length && m.raw.length < 80;
  const embeds = m.embeds.map((e) =>
    '<div class="emb" style="border-left-color:' + esc(e.color || '#1e1f22') + '">' +
    (e.author ? '<div class="ea">' + esc(e.author) + '</div>' : '') +
    (e.title ? '<div class="et">' + (e.url ? '<a href="' + esc(e.url) + '" target="_blank">' + esc(e.title) + '</a>' : esc(e.title)) + '</div>' : '') +
    (e.description ? '<div class="ed2">' + fmt(e.description, m.names) + '</div>' : '') +
    (e.fields.length ? '<div class="ef">' + e.fields.map((f) => '<div class="' + (f.inline ? 'in' : '') + '"><b>' + esc(f.name) + '</b>' + fmt(f.value, m.names) + '</div>').join('') + '</div>' : '') +
    (e.image ? '<img src="' + esc(e.image) + '" alt="" onclick="zoom(this.src)">' : '') +
    (e.footer ? '<div class="foot">' + esc(e.footer) + '</div>' : '') + '</div>').join('');
  const files = m.files.map((f) => f.image
    ? '<div class="att"><img src="' + esc(f.url) + '" alt="' + esc(f.name) + '" onclick="zoom(this.src)" loading="lazy"></div>'
    : '<div class="file"><span class="fi">📄</span><a href="' + esc(f.url) + '" target="_blank">' + esc(f.name) + '</a></div>').join('');
  const rx = m.reactions.length ? '<div class="rx">' + m.reactions.map((r) =>
    '<span class="' + (r.me ? 'me' : '') + '" title="' + (r.me ? '누르면 봇 반응 빼기' : '누르면 봇도 달기') + '" onclick="react(\'' + m.id + '\',\'' + q1(r.key) + '\',' + r.me + ')">' +
    (r.image ? '<img src="' + esc(r.image) + '" alt="">' : esc(r.emoji)) + r.count + '</span>').join('') + '</div>' : '';
  const body = S.editing === m.id
    ? '<div class="editBox"><textarea id="editText" rows="2">' + esc(m.raw) + '</textarea><div class="hint">Esc 로 <a href="#" onclick="cancelEdit();return false">취소</a> · Enter 로 <a href="#" onclick="saveEdit();return false">저장</a></div></div>'
    : '<div class="tx' + (onlyEmoji ? ' jumbo' : '') + '">' + fmt(m.raw, m.names) + (m.edited ? ' <span class="ed">(수정됨)</span>' : '') + '</div>';
  return '<div class="' + cls + '" id="m_' + m.id + '" oncontextmenu="msgMenu(event,\'' + m.id + '\')">' +
    (first ? '' : '<span class="lt">' + when(m.at, true) + '</span>') + head + body +
    (m.stickers.length ? '<div style="color:var(--muted)">[스티커] ' + m.stickers.map(esc).join(', ') + '</div>' : '') +
    embeds + files + rx +
    (m.thread ? '<div class="thr" onclick="openChannel(\'' + m.thread.id + '\')">🧵 ' + esc(m.thread.name) + ' — 스레드 열기</div>' : '') +
    '<div class="tools">' +
      '<button title="반응 추가" onclick="openEmoji(event,\'' + m.id + '\')">😀</button>' +
      '<button title="답장" onclick="startReply(\'' + m.id + '\')">↩️</button>' +
      (m.mine ? '<button title="수정" onclick="startEdit(\'' + m.id + '\')">✏️</button>' : '') +
      '<button title="더 보기" onclick="msgMenu(event,\'' + m.id + '\')">⋯</button>' +
    '</div></div>';
}

function findMsg(id) { return S.msgs.find((m) => m.id === id); }
function zoom(src) { $('lbImg').src = src; $('lightbox').className = 'on'; }

async function act(body, okMsg) {
  try {
    const r = await api('manual/act', Object.assign({ channelId: S.cid }, body));
    if (okMsg !== false) toast(okMsg || r.done);
    S.sig = '';
    await poll(false);
    return true;
  } catch (e) { toast(e.message, true); return false; }
}

function react(id, emoji, remove) {
  if (!String(emoji || '').trim()) return;
  act({ action: remove ? 'unreact' : 'react', messageId: id, emoji }, false);
}

function startReply(id) {
  S.reply = id;
  drawReply();
  S.sig = '';
  drawMsgs();
  $('text').focus();
}

function drawReply() {
  const m = S.reply && findMsg(S.reply);
  $('replyBar').className = m ? 'on' : '';
  $('replyBar').innerHTML = m ? '<span><b>' + esc(m.author) + '</b> 님에게 답장하는 중</span><span class="sp"></span><button onclick="cancelReply()" title="답장 취소">✕</button>' : '';
}

function cancelReply() { S.reply = null; drawReply(); S.sig = ''; drawMsgs(); }

function startEdit(id) {
  S.editing = id;
  S.sig = '';
  const el = $('m_' + id);
  const m = findMsg(id);
  if (el && m) {
    el.outerHTML = drawMsg(m, !el.classList.contains('first') ? false : true);
    const t = $('editText');
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
    t.onkeydown = (e) => {
      if (e.key === 'Escape') cancelEdit();
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(); }
    };
  }
}

function cancelEdit() { S.editing = null; S.sig = ''; drawMsgs(); }

async function saveEdit() {
  const id = S.editing;
  const v = $('editText').value;
  S.editing = null;
  const m = findMsg(id);
  if (m && v === m.raw) return cancelEdit();
  await act({ action: 'edit', messageId: id, content: v }, false);
}

// ── 메시지 메뉴 (⋯ · 오른쪽 클릭) ───────────────────────────
function place(el, x, y) {
  el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}

function closePops() {
  for (const id of ['menu', 'emoji', 'card']) $(id).hidden = true;
  document.querySelectorAll('.m.menu').forEach((x) => x.classList.remove('menu'));
  if (S.pending) { S.pending = false; drawMsgs(); }
}

function msgMenu(e, id) {
  e.preventDefault();
  e.stopPropagation();
  closePops();
  const m = findMsg(id);
  if (!m) return;
  const c = S.chan || {};
  const canDel = m.mine || c.canManage;
  const item = (label, fn, cls) => '<div class="' + (cls || '') + '" onclick="closePops();' + fn + '">' + label + '</div>';
  $('menu').innerHTML =
    item('반응 추가', "openEmoji(null,'" + id + "')") +
    (m.mine ? item('메시지 수정', "startEdit('" + id + "')") : '') +
    item('답장', "startReply('" + id + "')") +
    (m.thread || c.dm ? '' : item('스레드 만들기', "makeThread('" + id + "')")) +
    item('전달', "forwardMsg('" + id + "')") +
    '<hr>' +
    (c.canManage || c.dm ? item(m.pinned ? '메시지 고정 해제' : '메시지 고정', "act({action:'pin',messageId:'" + id + "'})") : '') +
    item('텍스트 복사', "copy(findMsg('" + id + "').raw)") +
    item('메시지 ID 복사', "copy('" + id + "')") +
    (canDel ? '<hr>' + item('메시지 삭제', "delMsg('" + id + "')", 'red') : '');
  const el = $('m_' + id);
  if (el) el.classList.add('menu');
  place($('menu'), e.clientX, e.clientY);
}

function copy(text) {
  navigator.clipboard.writeText(String(text)).then(() => toast('복사했습니다'), () => toast('복사하지 못했습니다', true));
}

function delMsg(id) {
  const m = findMsg(id);
  if (!m) return;
  dialog('<h3>메시지 삭제하기</h3><div style="color:var(--muted)">' + (m.mine ? '봇이 쓴' : esc(m.author) + ' 님의') + ' 메시지를 정말 삭제할까요?</div>' +
    '<div style="background:var(--bg2);border-radius:4px;padding:10px;margin-top:10px;max-height:160px;overflow:auto">' + fmt(m.raw, m.names) + '</div>' +
    '<div class="row"><button class="btn gray" onclick="$(\'dlg\').close()">취소</button><button class="btn red" onclick="$(\'dlg\').close();act({action:\'delete\',messageId:\'' + id + '\'})">삭제</button></div>');
}

function makeThread(id) {
  dialog('<h3>스레드 만들기</h3><input type="text" id="dThread" maxlength="100" placeholder="이름 (비우면 메시지 앞부분)">' +
    '<div class="row"><button class="btn gray" onclick="$(\'dlg\').close()">취소</button><button class="btn" onclick="const v=$(\'dThread\').value;$(\'dlg\').close();act({action:\'thread\',messageId:\'' + id + '\',content:v}).then(loadChannels)">만들기</button></div>');
}

function forwardMsg(id) {
  const chs = (S.g ? S.g.channels : []).filter((c) => c.canSend);
  dialog('<h3>전달하기</h3>' + (chs.length ? '<select id="dFwd">' + chs.map((c) => '<option value="' + c.id + '">' + (c.kind === 'voice' ? '🔊 ' : c.kind === 'thread' ? '🧵 ' : '# ') + esc(c.name) + '</option>').join('') + '</select>'
    : '<div style="color:var(--muted)">이 서버에서 전달할 수 있는 채널이 없습니다.</div>') +
    '<div class="row"><button class="btn gray" onclick="$(\'dlg\').close()">취소</button>' + (chs.length ? '<button class="btn" onclick="const v=$(\'dFwd\').value;$(\'dlg\').close();act({action:\'forward\',messageId:\'' + id + '\',targetId:v})">보내기</button>' : '') + '</div>');
}

function dialog(html) {
  $('dlg').innerHTML = html;
  $('dlg').showModal();
  const f = $('dlg').querySelector('input,select');
  if (f) f.focus();
}

// ── 이모지 고르기 ─────────────────────────────────────────
const UNI = ('😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👽 🤖 😺 😹 😻 🙈 🙉 🙊 ' +
  '👍 👎 👌 ✌️ 🤞 🤟 🤘 👈 👉 👆 👇 👋 🤚 ✋ 👏 🙌 🙏 💪 🫡 🫶 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🏆 🥇 ✅ ❌ ❓ ❗ ⚠️ 🚫 👀 👑 💎 🎵 🎶 🎮 🍕 🍗 🍺 ☕ 🍰 🐶 🐱 🐰 🦊 🐻 🐼 🐸 🐧').split(' ');

function openEmoji(e, msgId) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  closePops();
  S.emojiFor = msgId;
  const g = S.g && S.gid !== '@me' ? S.g.emojis || [] : [];
  $('emoji').innerHTML = '<input id="eFind" placeholder="이모지 찾기 (서버 이모지 이름)" oninput="drawEmoji()"><div class="grid" id="eGrid"></div>';
  drawEmoji();
  const r = e ? e.target.getBoundingClientRect() : { left: innerWidth / 2 - 180, top: innerHeight / 2 };
  place($('emoji'), r.left - 330, r.top - 390);
  $('eFind').focus();
}

function drawEmoji() {
  const q = ($('eFind').value || '').toLowerCase();
  const g = (S.g && S.gid !== '@me' ? S.g.emojis || [] : []).filter((x) => !q || x.name.toLowerCase().includes(q));
  $('eGrid').innerHTML =
    (g.length ? '<div class="gh">' + esc(S.g.guild.name) + '</div>' + g.map((x) =>
      '<button title=":' + esc(x.name) + ':" onclick="pickEmoji(\'<' + (x.animated ? 'a' : '') + ':' + esc(x.name) + ':' + x.id + '>\',\':' + esc(x.name) + ':\')"><img src="' + esc(x.url) + '" alt=""></button>').join('') : '') +
    (q ? '' : '<div class="gh">기본</div>' + UNI.map((u) => '<button onclick="pickEmoji(\'' + u + '\')">' + u + '</button>').join(''));
}

function pickEmoji(code, short) {
  const forMsg = S.emojiFor;
  closePops();
  if (forMsg) return react(forMsg, code, false);
  const t = $('text');
  const text = short || code;
  const at = t.selectionStart ?? t.value.length;
  t.value = t.value.slice(0, at) + text + t.value.slice(at);
  t.focus();
  t.selectionStart = t.selectionEnd = at + text.length;
  grow();
}

// ── 멤버 목록 · 프로필 ────────────────────────────────────
async function loadMembers() {
  if (S.gid === '@me') return;
  const gid = S.gid;
  try {
    const r = await api('manual/members/' + gid);
    if (S.gid !== gid) return;
    S.members = r;
    drawMembers();
  } catch (e) { $('members').innerHTML = '<div class="mg">' + esc(e.message) + '</div>'; }
}

function allMembers() {
  return S.members ? S.members.groups.flatMap((g) => g.members) : [];
}

function drawMembers() {
  const r = S.members;
  if (!r) return;
  $('members').innerHTML = r.groups.map((g) =>
    '<div class="mg">' + esc(g.name) + ' — ' + g.members.length + '</div>' +
    g.members.map((m) =>
      '<div class="mb" onclick="showCard(event,\'' + m.id + '\')"><img src="' + esc(m.avatar) + '" alt="">' +
      '<span class="nm"' + (m.color ? ' style="color:' + esc(m.color) + '"' : '') + '>' + esc(m.name) + '</span>' +
      (m.bot ? '<span class="bt" style="background:var(--blurple);color:#fff;font-size:10px;border-radius:3px;padding:1px 4px">앱</span>' : '') + '</div>').join('')).join('') +
    (r.total > r.shown ? '<div class="mg" style="text-transform:none">봇이 아는 ' + r.shown + '명만 보입니다 (전체 ' + r.total + '명)</div>' : '');
}

function toggleMembers() {
  const app = $('app');
  if (innerWidth <= 1100) app.classList.toggle('showmem');
  else { app.classList.toggle('nomem'); store('nomem', app.classList.contains('nomem')); }
}

function showCard(e, userId) {
  e.stopPropagation();
  closePops();
  const m = allMembers().find((x) => x.id === userId);
  const msg = S.msgs.find((x) => x.authorId === userId);
  const name = m ? m.name : msg ? msg.author : '사용자';
  const avatar = m ? m.avatar : msg ? msg.avatar : '';
  const isMe = S.me && S.me.id === userId;
  $('card').innerHTML = '<div class="bn" style="background:' + esc((m && m.color) || '#5865f2') + '"></div><div class="ci">' +
    '<img src="' + esc(avatar) + '" alt=""><h3>' + esc(name) + '</h3><div class="u">' + esc(m ? m.tag : '') + (m && m.bot ? ' · 봇' : '') + '</div>' +
    (isMe ? '<div class="u" style="margin-top:8px">이 봇 계정입니다</div>' :
      (m && m.bot ? '' : '<button class="btn" onclick="closePops();startDm(\'' + userId + '\',{avatar:\'' + q1(avatar) + '\'})">메시지 보내기</button>') +
      (S.chan && !S.chan.dm ? '<button class="btn gray" onclick="closePops();mention(\'' + userId + '\',\'' + q1(name) + '\')">멘션하기</button>' : '')) +
    '<button class="btn gray" onclick="closePops();copy(\'' + userId + '\')">사용자 ID 복사</button></div>';
  const r = e.target.getBoundingClientRect();
  place($('card'), r.right + 10 > innerWidth - 310 ? r.left - 310 : r.right + 10, r.top);
}

function mention(id, name) {
  S.ment[name] = id;
  const t = $('text');
  t.value += (t.value && !/\s$/.test(t.value) ? ' ' : '') + '@' + name + ' ';
  t.focus();
  grow();
}

// ── 글쓰기 ───────────────────────────────────────────────
function grow() {
  const t = $('text');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, innerHeight * 0.4) + 'px';
}

function drawChips() {
  const c = $('chips');
  c.className = S.files.length ? 'on' : '';
  c.innerHTML = S.files.map((f, i) => '<div>📎 ' + esc(f.name) + ' <small style="color:var(--muted)">' + (f.size / 1024 / 1024).toFixed(1) + 'MB</small> <button onclick="S.files.splice(' + i + ',1);drawChips()">✕</button></div>').join('');
}

$('file').onchange = () => {
  S.files = S.files.concat([...$('file').files]).slice(0, 10);
  $('file').value = '';
  drawChips();
};

// 창에 파일을 끌어다 놓거나 붙여 넣어도 올린다
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!S.cid || !e.dataTransfer.files.length) return;
  S.files = S.files.concat([...e.dataTransfer.files]).slice(0, 10);
  drawChips();
});
$('text').addEventListener('paste', (e) => {
  const files = [...(e.clipboardData && e.clipboardData.files || [])];
  if (files.length) { S.files = S.files.concat(files).slice(0, 10); drawChips(); }
});

function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve({ name: file.name, data: String(fr.result).split(',')[1] || '' });
    fr.onerror = () => reject(new Error(file.name + ' 을(를) 읽지 못했습니다.'));
    fr.readAsDataURL(file);
  });
}

async function send() {
  const t = $('text');
  let text = t.value;
  if (!S.cid || (!text.trim() && !S.files.length)) return;
  if (S.files.some((f) => f.size > 10 * 1024 * 1024)) return toast('파일 하나가 10MB 를 넘습니다.', true);
  if (S.files.reduce((a, f) => a + f.size, 0) > 25 * 1024 * 1024) return toast('파일은 합쳐 25MB 까지 보낼 수 있습니다.', true);
  // @이름 → 진짜 멘션, :서버이모지: → 진짜 이모지
  for (const [name, id] of Object.entries(S.ment)) text = text.split('@' + name).join('<@' + id + '>');
  const emojis = S.g && S.gid !== '@me' ? S.g.emojis || [] : [];
  text = text.replace(/(^|[^<a-zA-Z0-9_]):(\w{2,32}):/g, (all, pre, n) => {
    const x = emojis.find((e) => e.name === n);
    return x ? pre + '<' + (x.animated ? 'a' : '') + ':' + x.name + ':' + x.id + '>' : all;
  });
  const everyone = /(^|\s)@(everyone|here)\b/.test(text) || /<@&\d+>/.test(text);
  let files = [];
  try { files = await Promise.all(S.files.map(readFile)); } catch (e) { return toast(e.message, true); }
  const keepText = t.value, keepFiles = S.files, keepReply = S.reply;
  t.value = ''; S.files = []; S.reply = null; S.ment = {}; drawChips(); drawReply(); grow();
  const ok = await act({ action: 'send', content: text, files, replyTo: keepReply, allowAll: everyone }, false);
  if (!ok) { t.value = keepText; S.files = keepFiles; S.reply = keepReply; drawChips(); drawReply(); grow(); return; }
  $('msgs').scrollTop = $('msgs').scrollHeight;
}

// @ 자동완성
function acState() {
  const t = $('text');
  const before = t.value.slice(0, t.selectionStart);
  const m = /(^|\s)@([^\s@]{0,32})$/.exec(before);
  return m ? { q: m[2], start: before.length - m[2].length - 1 } : null;
}

function drawAc() {
  const st = acState();
  const ac = $('ac');
  if (!st || !S.chan || S.chan.dm) { ac.className = ''; S.ac = null; return; }
  const q = st.q.toLowerCase();
  const list = allMembers().filter((m) => !q || m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q)).slice(0, 8)
    .map((m) => ({ id: m.id, label: m.name, sub: m.tag, avatar: m.avatar }));
  for (const x of ['everyone', 'here']) if (x.startsWith(q)) list.push({ id: x, label: x, sub: x === 'everyone' ? '이 채널의 모든 사람' : '지금 접속한 사람', avatar: '' });
  if (!list.length) { ac.className = ''; S.ac = null; return; }
  S.ac = { list, at: Math.min(S.ac && S.ac.at || 0, list.length - 1), st };
  ac.className = 'on';
  ac.innerHTML = '<div class="t">멤버</div>' + list.map((x, i) =>
    '<div class="o' + (i === S.ac.at ? ' on' : '') + '" onmousedown="event.preventDefault();pickAc(' + i + ')">' +
    (x.avatar ? '<img src="' + esc(x.avatar) + '" alt="">' : '<span style="width:24px;text-align:center">@</span>') +
    '<span>' + esc(x.label) + '</span><span class="u">' + esc(x.sub) + '</span></div>').join('');
}

function pickAc(i) {
  const a = S.ac;
  if (!a) return;
  const x = a.list[i];
  const t = $('text');
  const end = t.selectionStart;
  if (x.id !== 'everyone' && x.id !== 'here') S.ment[x.label] = x.id;
  const ins = '@' + x.label + ' ';
  t.value = t.value.slice(0, a.st.start) + ins + t.value.slice(end);
  t.selectionStart = t.selectionEnd = a.st.start + ins.length;
  $('ac').className = '';
  S.ac = null;
  t.focus();
}

$('text').addEventListener('keydown', (e) => {
  if (S.ac && $('ac').className === 'on') {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      S.ac.at = (S.ac.at + (e.key === 'ArrowDown' ? 1 : -1) + S.ac.list.length) % S.ac.list.length;
      drawAc();
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAc(S.ac.at); return; }
    if (e.key === 'Escape') { $('ac').className = ''; S.ac = null; return; }
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); return; }
  if (e.key === 'Escape' && S.reply) { cancelReply(); return; }
  // 위 화살표: 빈 칸이면 봇이 마지막으로 쓴 글 고치기 (디스코드처럼)
  if (e.key === 'ArrowUp' && !$('text').value) {
    const mine = [...S.msgs].reverse().find((m) => m.mine && !m.system);
    if (mine) { e.preventDefault(); startEdit(mine.id); }
    return;
  }
  if (S.cid && Date.now() - S.lastTyping > 8000 && e.key.length === 1) {
    S.lastTyping = Date.now();
    api('manual/act', { action: 'typing', channelId: S.cid }).catch(() => {});
  }
});
$('text').addEventListener('input', () => { grow(); drawAc(); });
$('text').addEventListener('click', drawAc);

document.addEventListener('click', (e) => {
  if (!e.target.closest('.pop')) closePops();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closePops();
    if ($('settings').classList.contains('on')) closeSettings();
    $('lightbox').className = '';
  }
});

// ══ 음성 ════════════════════════════════════════════════
// 마이크 → 48kHz 모노 20ms 조각 → 웹소켓 → 봇 → 디스코드
// 디스코드 → 봇이 섞은 소리 → 웹소켓 → 스피커
const VS_DEFAULT = { input: 'default', output: 'default', inVol: 100, outVol: 100, mode: 'vad', threshold: -55, autoTh: true,
  pttKey: 'Backquote', pttDelay: 200, echo: true, noise: true, agc: true };
const VS = Object.assign({}, VS_DEFAULT, store('voiceSettings') || {});
const V = { ws: null, wsReady: null, ctx: null, spk: null, outGain: null, mic: null, micSrc: null, inGain: null, micNode: null,
  joined: null, joining: false, muted: store('muted') || false, deaf: store('deaf') || false, talking: new Set(), sending: false,
  lastLoud: 0, pttDown: false, pttUp: 0, testing: false, level: -100, noiseFloor: -60, capturing: false };

// 브라우저 안에서 도는 소리 처리기 (AudioWorklet). 이 함수를 글자로 바꿔 넣는다.
function workletMain() {
  class MicProc extends AudioWorkletProcessor {
    constructor() { super(); this.buf = new Float32Array(960); this.n = 0; }
    process(inputs) {
      const ch = inputs[0] && inputs[0][0];
      if (ch) {
        for (let i = 0; i < ch.length; i++) {
          this.buf[this.n++] = ch[i];
          if (this.n === 960) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
        }
      }
      return true;
    }
  }
  class SpkProc extends AudioWorkletProcessor {
    constructor() {
      super();
      this.q = new Float32Array(96000); this.r = 0; this.w = 0; this.on = false;
      this.port.onmessage = (e) => {
        const d = e.data;
        for (let i = 0; i < d.length; i++) { this.q[this.w] = d[i]; this.w = (this.w + 1) % this.q.length; }
        // 0.3초 넘게 밀리면 따라잡는다 (소리가 점점 늦어지지 않게)
        if (this.size() > 14400) this.r = (this.w - 4800 + this.q.length) % this.q.length;
      };
    }
    size() { return (this.w - this.r + this.q.length) % this.q.length; }
    process(inputs, outputs) {
      const out = outputs[0];
      const L = out[0];
      let size = this.size();
      // 조금 모인 뒤에 틀기 시작한다 (0.06초) — 네트워크가 흔들려도 끊기지 않게
      if (!this.on) { if (size < 2880) return true; this.on = true; }
      for (let i = 0; i < L.length; i++) {
        if (size > 0) { L[i] = this.q[this.r]; this.r = (this.r + 1) % this.q.length; size--; }
        else { L[i] = 0; this.on = false; }
      }
      for (let c = 1; c < out.length; c++) out[c].set(L);
      return true;
    }
  }
  registerProcessor('mic-proc', MicProc);
  registerProcessor('spk-proc', SpkProc);
}

async function ensureAudio() {
  if (V.ctx) { if (V.ctx.state !== 'running') await V.ctx.resume(); return; }
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  const url = URL.createObjectURL(new Blob(['(' + workletMain.toString() + ')()'], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  V.spk = new AudioWorkletNode(ctx, 'spk-proc', { numberOfInputs: 0, outputChannelCount: [2] });
  V.outGain = ctx.createGain();
  V.outGain.gain.value = VS.outVol / 100;
  V.spk.connect(V.outGain).connect(ctx.destination);
  V.ctx = ctx;
  await applyOutput();
  if (ctx.state !== 'running') await ctx.resume();
}

async function applyOutput() {
  if (!V.ctx || !V.ctx.setSinkId) return;
  try { await V.ctx.setSinkId(VS.output === 'default' ? '' : VS.output); }
  catch (e) { toast('스피커를 바꾸지 못했습니다: ' + e.message, true); }
}

async function startMic() {
  stopMic();
  await ensureAudio();
  const c = { echoCancellation: VS.echo, noiseSuppression: VS.noise, autoGainControl: VS.agc, channelCount: 1 };
  if (VS.input !== 'default') c.deviceId = { exact: VS.input };
  try {
    V.mic = await navigator.mediaDevices.getUserMedia({ audio: c });
  } catch (e) {
    if (VS.input !== 'default' && e.name === 'OverconstrainedError') {
      toast('고른 마이크가 없어 기본 마이크를 씁니다.', true);
      delete c.deviceId;
      V.mic = await navigator.mediaDevices.getUserMedia({ audio: c });
    } else {
      throw new Error(e.name === 'NotAllowedError' ? '마이크 권한이 막혀 있습니다. 주소창 왼쪽 자물쇠에서 마이크를 허용하세요.' : '마이크를 열지 못했습니다: ' + e.message);
    }
  }
  V.micSrc = V.ctx.createMediaStreamSource(V.mic);
  V.inGain = V.ctx.createGain();
  V.inGain.gain.value = VS.inVol / 100;
  V.micNode = new AudioWorkletNode(V.ctx, 'mic-proc', { numberOfInputs: 1, numberOfOutputs: 1 });
  const mute = V.ctx.createGain();
  mute.gain.value = 0;
  V.micSrc.connect(V.inGain).connect(V.micNode).connect(mute).connect(V.ctx.destination);
  V.micNode.port.onmessage = (e) => onMicFrame(e.data);
  refreshDevices();
}

function stopMic() {
  if (V.mic) V.mic.getTracks().forEach((t) => t.stop());
  try { if (V.micSrc) V.micSrc.disconnect(); if (V.micNode) V.micNode.disconnect(); } catch {}
  V.mic = V.micSrc = V.micNode = V.inGain = null;
  setSending(false);
}

function onMicFrame(f) {
  let sum = 0;
  for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
  const db = Math.max(-100, 20 * Math.log10(Math.sqrt(sum / f.length) + 1e-9));
  V.level = db;
  // 자동 감도: 조용할 때의 바닥 소리를 천천히 따라가고, 그보다 15dB 크면 말하는 것으로 본다
  if (db < V.noiseFloor) V.noiseFloor = db; else V.noiseFloor += 0.02;
  const th = VS.autoTh ? Math.min(-20, V.noiseFloor + 15) : VS.threshold;
  const now = performance.now();
  let open;
  if (VS.mode === 'ptt') open = V.pttDown || now - V.pttUp < VS.pttDelay;
  else { if (db > th) V.lastLoud = now; open = now - V.lastLoud < 350; }
  meter(db, th);
  if (V.testing && open) V.spk.port.postMessage(f);
  const send = open && V.joined && !V.muted && !V.deaf && V.ws && V.ws.readyState === 1;
  setSending(Boolean(send));
  if (!send) return;
  const pcm = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767)));
  V.ws.send(pcm.buffer);
}

function setSending(on) {
  if (V.sending === on) return;
  V.sending = on;
  $('ubAv').classList.toggle('talk', on);
  const me = S.me && document.querySelector('.vm[data-uid="' + S.me.id + '"]');
  if (me) me.classList.toggle('talk', on);
}

function meter(db, th) {
  if (!$('settings').classList.contains('on')) return;
  const pct = (x) => Math.max(0, Math.min(100, x + 100)) + '%';
  $('sTestLv').style.width = pct(db);
  $('sVadLv').style.width = pct(db);
  $('sVadLv').className = 'lv' + (db > th ? '' : ' quiet');
  $('sThMark').style.left = pct(th);
  $('sDb').textContent = Math.round(db);
  $('sThV').textContent = Math.round(th);
}

function connectWs() {
  if (V.ws && V.ws.readyState <= 1) return V.wsReady;
  const ws = new WebSocket('ws://' + location.host + '/voice' + K);
  ws.binaryType = 'arraybuffer';
  V.ws = ws;
  V.wsReady = new Promise((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error('봇과 음성 연결을 열지 못했습니다. 봇이 켜져 있는지 보세요.'));
  });
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') {
      if (V.deaf || !V.spk) return;
      const pcm = new Int16Array(e.data);
      const f = new Float32Array(pcm.length);
      for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
      V.spk.port.postMessage(f, [f.buffer]);
      return;
    }
    const msg = JSON.parse(e.data);
    if (msg.t === 'joined') {
      V.joined = msg; V.joining = false;
      toast('🔊 ' + msg.channel + ' 에 연결했습니다');
      drawVoice(); loadChannels(); drawRail();
    } else if (msg.t === 'ended') {
      if (V.joined && V.joined.guildId === msg.guildId) endLocal(msg.reason);
    } else if (msg.t === 'error') {
      V.joining = false;
      toast(msg.message, true);
      drawVoice();
      if (!V.joined && !V.testing) stopMic();
    } else if (msg.t === 'speaking') {
      if (msg.on) V.talking.add(msg.id); else V.talking.delete(msg.id);
      const el = document.querySelector('.vm[data-uid="' + msg.id + '"]');
      if (el) el.classList.toggle('talk', msg.on);
    }
  };
  ws.onclose = () => { if (V.joined || V.joining) endLocal('봇과의 연결이 끊겼습니다'); V.ws = null; };
  return V.wsReady;
}

function endLocal(reason) {
  V.joined = null; V.joining = false; V.talking.clear();
  if (!V.testing) stopMic();
  if (reason) toast(reason);
  drawVoice(); loadChannels(); drawRail();
}

async function voiceClick(channelId) {
  const c = S.g && S.g.channels.find((x) => x.id === channelId);
  if (!c) return;
  if (V.joined && V.joined.channelId === channelId) return openChannel(channelId);
  if (!c.canJoin) return toast('이 음성 채널에 들어갈 권한이 없습니다.', true);
  await joinVoice(S.gid, channelId, c.name);
}

async function joinVoice(guildId, channelId, name) {
  if (V.joining) return;
  V.joining = true;
  V.joiningName = name;
  drawVoice();
  try {
    await ensureAudio();
    try { await startMic(); }
    catch (e) { toast(e.message + ' — 듣기만 합니다.', true); V.muted = true; drawVoice(); }
    await connectWs();
    V.ws.send(JSON.stringify({ t: 'join', guildId, channelId, muted: V.muted, deafened: V.deaf }));
  } catch (e) {
    V.joining = false;
    toast(e.message, true);
    drawVoice();
  }
}

function leaveVoice() {
  if (V.ws && V.ws.readyState === 1) V.ws.send(JSON.stringify({ t: 'leave' }));
  endLocal(null);
}

function sendFlags() {
  store('muted', V.muted); store('deaf', V.deaf);
  if (V.joined && V.ws && V.ws.readyState === 1) V.ws.send(JSON.stringify({ t: 'flags', muted: V.muted, deafened: V.deaf }));
  drawVoice();
}

function toggleMute() {
  // 디스코드처럼: 헤드셋이 꺼진 채 마이크를 켜면 헤드셋도 같이 켠다
  if (V.deaf) { V.deaf = false; V.muted = false; }
  else V.muted = !V.muted;
  if (!V.muted && V.joined && !V.mic) startMic().catch((e) => { toast(e.message, true); V.muted = true; drawVoice(); });
  sendFlags();
}

function toggleDeaf() {
  V.deaf = !V.deaf;
  sendFlags();
}

function drawVoice() {
  $('btnMute').classList.toggle('off', V.muted || V.deaf);
  $('btnMute').title = V.muted || V.deaf ? '마이크 켜기' : '마이크 끄기';
  $('btnDeaf').classList.toggle('off', V.deaf);
  $('btnDeaf').title = V.deaf ? '헤드셋 켜기' : '헤드셋 끄기';
  const on = V.joined || V.joining;
  $('voiceBar').className = on ? 'on' : '';
  if (V.joined) {
    $('vbState').className = 'g';
    $('vbState').textContent = '음성 연결됨';
    $('vbWhere').textContent = V.joined.channel + ' / ' + V.joined.guild;
  } else if (V.joining) {
    $('vbState').className = 'g wait';
    $('vbState').textContent = '연결 중...';
    $('vbWhere').textContent = V.joiningName || '';
  }
  $('ubSub').textContent = V.joined ? (V.deaf ? '헤드셋 꺼짐' : V.muted ? '마이크 꺼짐' : '통화 중') : '봇 계정';
}

// 눌러서 말하기 (이 화면을 보고 있을 때만)
window.addEventListener('keydown', (e) => {
  if (V.capturing) {
    e.preventDefault();
    V.capturing = false;
    setVS('pttKey', e.code);
    return;
  }
  if (VS.mode !== 'ptt' || e.code !== VS.pttKey || e.repeat) return;
  if (e.target.closest && e.target.closest('textarea,input')) return;
  V.pttDown = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === VS.pttKey && V.pttDown) { V.pttDown = false; V.pttUp = performance.now(); }
});
window.addEventListener('blur', () => { if (V.pttDown) { V.pttDown = false; V.pttUp = performance.now(); } });

// ── 설정 창 ─────────────────────────────────────────────
function openSettings() {
  $('settings').classList.add('on');
  drawSettings();
  refreshDevices();
}

function closeSettings() {
  $('settings').classList.remove('on');
  if (V.testing) toggleTest();
}

function keyName(code) {
  return String(code).replace(/^Key/, '').replace(/^Digit/, '').replace('Backquote', '\x60 (숫자 1 왼쪽 키)').replace('ControlLeft', '왼쪽 Ctrl')
    .replace('ControlRight', '오른쪽 Ctrl').replace('ShiftLeft', '왼쪽 Shift').replace('AltLeft', '왼쪽 Alt').replace('Space', '스페이스');
}

function drawSettings() {
  $('sInVol').value = VS.inVol; $('sInV').textContent = VS.inVol + '%';
  $('sOutVol').value = VS.outVol; $('sOutV').textContent = VS.outVol + '%';
  $('rVad').classList.toggle('on', VS.mode === 'vad'); $('rVad').querySelector('input').checked = VS.mode === 'vad';
  $('rPtt').classList.toggle('on', VS.mode === 'ptt'); $('rPtt').querySelector('input').checked = VS.mode === 'ptt';
  $('vadBox').style.display = VS.mode === 'vad' ? '' : 'none';
  $('pttBox').style.display = VS.mode === 'ptt' ? '' : 'none';
  $('sAuto').checked = VS.autoTh;
  $('sTh').value = VS.threshold; $('sTh').disabled = VS.autoTh;
  $('sKey').textContent = V.capturing ? '키를 누르세요...' : keyName(VS.pttKey);
  $('sPttDelay').value = VS.pttDelay; $('sPttDelayV').textContent = (VS.pttDelay / 1000).toFixed(2) + '초';
  $('sEcho').checked = VS.echo; $('sNoise').checked = VS.noise; $('sAgc').checked = VS.agc;
  $('sTest').textContent = V.testing ? '테스트 멈추기' : '확인해 볼까요?';
  $('sTest').className = 'btn' + (V.testing ? ' red' : '');
}

async function refreshDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const list = await navigator.mediaDevices.enumerateDevices();
  const ins = list.filter((d) => d.kind === 'audioinput');
  const outs = list.filter((d) => d.kind === 'audiooutput');
  const opt = (d, cur, i, kind) => '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === cur ? ' selected' : '') + '>' +
    esc(d.label || (kind + ' ' + (i + 1))) + '</option>';
  const def = (cur) => '<option value="default"' + (cur === 'default' ? ' selected' : '') + '>기본값</option>';
  $('sIn').innerHTML = def(VS.input) + ins.filter((d) => d.deviceId !== 'default' && d.deviceId).map((d, i) => opt(d, VS.input, i, '마이크')).join('');
  const canOut = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
  $('sOut').innerHTML = def(VS.output) + outs.filter((d) => d.deviceId !== 'default' && d.deviceId).map((d, i) => opt(d, VS.output, i, '스피커')).join('');
  $('sOut').disabled = !canOut;
  const noLabels = ins.length && !ins.some((d) => d.label);
  $('sPerm').innerHTML =
    (noLabels ? '<div class="warnbox">장치 이름이 안 보이면 마이크 권한을 먼저 허용해야 합니다. <button class="btn" style="margin-left:8px" onclick="askMic()">마이크 허용</button></div>' : '') +
    (!ins.length ? '<div class="warnbox">마이크를 찾지 못했습니다. 꽂혀 있는지 확인하세요.</div>' : '') +
    (canOut ? '' : '<div class="warnbox">이 브라우저는 스피커 고르기를 지원하지 않습니다 (크롬·엣지는 됩니다). 윈도우 기본 스피커로 나옵니다.</div>');
}

async function askMic() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    refreshDevices();
  } catch (e) { toast('마이크 권한이 막혔습니다. 주소창 왼쪽 자물쇠에서 허용하세요.', true); }
}

if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', () => refreshDevices());

async function setVS(key, val) {
  VS[key] = val;
  store('voiceSettings', VS);
  if (key === 'inVol' && V.inGain) V.inGain.gain.value = val / 100;
  if (key === 'outVol' && V.outGain) V.outGain.gain.value = val / 100;
  if (key === 'output') await applyOutput();
  if (['input', 'echo', 'noise', 'agc'].includes(key) && (V.mic || V.testing)) {
    try { await startMic(); } catch (e) { toast(e.message, true); }
  }
  drawSettings();
}

function captureKey() {
  V.capturing = true;
  drawSettings();
}

async function toggleTest() {
  if (V.testing) {
    V.testing = false;
    if (!V.joined) stopMic();
  } else {
    try {
      await ensureAudio();
      if (!V.mic) await startMic();
      V.testing = true;
    } catch (e) { toast(e.message, true); }
  }
  drawSettings();
}

// ── 시작 ─────────────────────────────────────────────────
if (store('nomem')) $('app').classList.add('nomem');
drawVoice();
clearChat();
loadGuilds().then(() => {
  if (S.gid !== '@me' && !S.guilds.some((g) => g.id === S.gid)) S.gid = '@me';
  pickGuild(S.gid);
});

// 보고 있을 때만 새로 읽는다
setInterval(() => { if (document.visibilityState === 'visible' && !S.editing) poll(false); }, 3000);
setInterval(() => { if (document.visibilityState === 'visible') loadChannels(); }, 10000);
setInterval(() => { if (document.visibilityState === 'visible') { loadMembers(); loadGuilds(); } }, 60000);
</script>
</body></html>`;

module.exports = { DISCORD_PAGE };
