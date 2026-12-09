// Local-only review artifact; screenshots stay in the workspace.
import { writeFileSync, readFileSync } from "node:fs";
const dir = new URL("../results/design/", import.meta.url);
const review = JSON.parse(readFileSync(new URL("after/review.json", dir)));
const screens = {
  starter: "Starter",
  explore: "Explore",
  cpu: "CPU Studio",
  gpu: "GPU Studio",
  memory: "Memory Studio",
  storage: "Storage Studio",
  compare: "Compare · CPU",
  mac: "MacBook Guide",
  "my-specs": "My Specs",
  "compare-gpu": "Compare · GPU",
  "compare-memory": "Compare · Memory",
  "compare-storage": "Compare · Storage",
};
const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Simbly · Demo 1 디자인 검수</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f7fa;color:#20242e;font:16px/1.7 -apple-system,BlinkMacSystemFont,sans-serif}header,main{max-width:1600px;margin:auto;padding:32px}h1{font-size:36px;letter-spacing:-.05em;margin:8px 0}p{color:#596477}a{color:#3159cf}small{font-size:13px}.toolbar{display:flex;gap:16px;flex-wrap:wrap;padding:24px 0;border-block:1px solid #dfe3ea;margin:24px 0}label{display:grid;gap:6px;font-size:14px}select{font:inherit;min-height:44px;padding:8px 32px 8px 12px;border:1px solid #a5adbb;border-radius:6px;background:white;color:#20242e}button{font:inherit;cursor:pointer}button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #3159cf;outline-offset:4px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start}figure{margin:0;min-width:0}figcaption{font-size:18px;font-weight:650;padding:0 0 12px}.image-box{background:#fff;border:1px solid #dfe3ea;border-radius:8px;overflow:hidden}img{width:100%;height:auto;display:block}.meta{padding:20px 0;font-size:14px}.swatches{display:flex;gap:12px;flex-wrap:wrap}.swatch{display:flex;align-items:center;gap:8px}.swatch i{width:28px;height:28px;border:1px solid #dfe3ea;border-radius:4px}.section{border-top:1px solid #dfe3ea;padding:24px 0;margin-top:32px}ul{padding-left:24px}#new-only{font-size:14px;padding:24px;background:#edf1fc;display:none}@media(max-width:700px){header,main{padding:20px}.pair{grid-template-columns:1fr}h1{font-size:28px}}
</style>
<header><small>SIMBLY · DEMO 1 · 2026-11-30 KST</small><h1>체험이 먼저 보이는 서비스로.</h1><p>동일한 화면·테마·해상도의 변경 전후를 비교합니다. 캡처는 실제 Chromium ${review.chromium}에서 생성했습니다.</p><a href="http://127.0.0.1:4317/v3/web/" target="_blank" rel="noopener">로컬 서비스 열기</a> · <a href="../../../docs/service/DESIGN_REFACTOR_REPORT.md">검수 보고서</a> · <a href="../../../docs/service/DESIGN_SYSTEM_DEMO_1.md">디자인 시스템</a></header>
<main><div class="toolbar"><label>화면<select id="screen">${Object.entries(
  screens,
)
  .map(([v, l]) => `<option value="${v}">${l}</option>`)
  .join(
    "",
  )}</select></label><label>모드<select id="theme"><option value="light">라이트</option><option value="dark">다크</option></select></label><label>해상도<select id="size"><option value="1920">1920 × 1080</option><option value="1440" selected>1440 × 900</option><option value="1280">1280 × 800</option><option value="768">768 × 1024</option><option value="390">390 × 844</option></select></label><label>캡처 범위<select id="extent"><option value="full">전체 페이지</option><option value="viewport">첫 화면 (Starter)</option></select></label></div>
<p id="selected" class="meta" aria-live="polite"></p><div class="pair"><figure id="before"><figcaption>변경 전</figcaption><div class="image-box"><a id="before-link" target="_blank"><img id="before-image" alt="변경 전 화면"></a></div></figure><figure><figcaption>변경 후</figcaption><div class="image-box"><a id="after-link" target="_blank"><img id="after-image" alt="변경 후 화면"></a></div></figure></div><p id="new-only">이 비교 유형은 변경 후에 추가로 검수했습니다. 기존 Compare CPU 화면의 전후 비교는 화면 선택에서 확인할 수 있습니다.</p>
<div class="section"><h2>일관된 디자인의 기준</h2><div class="swatches">${[
  ["#3159cf", "Simbly Blue"],
  ["#20242e", "Text"],
  ["#5b6474", "Secondary"],
  ["#fafbfc", "Canvas"],
  ["#dfe3ea", "Border"],
]
  .map(
    ([c, t]) =>
      `<span class="swatch"><i style="background:${c}"></i>${t} <small>${c}</small></span>`,
  )
  .join(
    "",
  )}</div><p>단일 대표 체험 · 사용자 경험 중심 용어 · 단순한 전역 메뉴 · 결과가 먼저 보이는 Compare · 주요 구매 흐름으로서의 MacBook 가이드</p><p>실제 제품 성능 예측과 구매 추천 차단 조건은 유지합니다. 근거·연구 화면·기존 URL은 그대로 연결됩니다.</p></div>
<div class="section"><h2>검수 기록</h2><ul><li>변경 전 9개 화면 × 5개 해상도 × 2개 테마 = 90개 전체 페이지 캡처</li><li>변경 후 12개 화면 × 5개 해상도 × 2개 테마 = 120개 전체 페이지 캡처</li><li>Starter 첫 화면 별도 캡처: 변경 전후 각각 10개</li></ul><a href="before/review.json">변경 전 검사 JSON</a> · <a href="after/review.json">최종 화면 검사 JSON</a> · <a href="interactions.json">키보드·터치 검수 JSON</a></div></main>
<script>
const ids=['screen','theme','size','extent'];const el=Object.fromEntries(ids.map(id=>[id,document.getElementById(id)]));
function render(){const s=el.screen.value,t=el.theme.value,w=el.size.value,v=s==='starter'&&el.extent.value==='viewport'?' -viewport':'';el.extent.disabled=s!=='starter';const suffix=v?' -viewport'.trim():'';const name=s+'-'+t+'-'+w+(suffix?'-viewport':'')+'.png';const supplemental=s.startsWith('compare-');document.getElementById('before').hidden=supplemental;document.getElementById('new-only').style.display=supplemental?'block':'none';document.querySelector('.pair').style.gridTemplateColumns=supplemental?'1fr':'';for(const phase of ['before','after']){if(phase==='before'&&supplemental)continue;const src=phase+'/'+name;document.getElementById(phase+'-image').src=src;document.getElementById(phase+'-link').href=src;document.getElementById(phase+'-image').alt=(phase==='before'?'변경 전 ':'변경 후 ')+el.screen.selectedOptions[0].text+' · '+t+' · '+w+'px';}document.getElementById('selected').textContent=el.screen.selectedOptions[0].text+' · '+el.theme.selectedOptions[0].text+' · '+el.size.selectedOptions[0].text+' · '+(suffix?'첫 화면':'전체 페이지');}
ids.forEach(id=>el[id].addEventListener('change',render));render();
</script></html>`;
writeFileSync(new URL("index.html", dir), html);
console.log("Created v3/results/design/index.html");
