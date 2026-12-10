import test from "node:test";
import assert from "node:assert/strict";
import { checkLinks, extractLinks } from "../../tools/check-doc-links.mjs";

test("문서 링크 읽기: 중첩 괄호·이미지·참조 정의·HTML과 코드 예시를 구분한다",()=>{
  const source='[자료](a(b).md)\n![그림](<images/a b.png> "사진")\n[참조]: other.md\n<img src="picture.png">\n```md\n[예시](no.md)\n```';
  assert.deepEqual(extractLinks(source).map(x=>x.target),["a(b).md","images/a b.png","other.md","picture.png"]);
});
test("저장소의 Markdown·HTML 상대 링크와 이미지 경로가 모두 존재한다",()=>{
  const result=checkLinks();
  assert.ok(result.documents>0&&result.checked>0);
  assert.deepEqual(result.broken,[],JSON.stringify(result.broken,null,2));
});
