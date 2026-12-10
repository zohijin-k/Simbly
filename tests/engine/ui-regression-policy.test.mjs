import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isRasterOnly, sameSourceBytes } from "../../tools/ui-regression-policy.mjs";

test("동일 원본 재실행으로 확인한 래스터 차이만 허용한다", () => {
  const observed={pixels:1433,maxChannelDelta:2,styleNodes:0};
  const proof={sameSourceVerified:true,pixels:1433,maxChannelDelta:2,styleNodes:0,candidatePixels:0};
  assert.equal(isRasterOnly(observed,proof),true);
  assert.equal(isRasterOnly(observed),false);
  for(const change of [{sameSourceVerified:false},{pixels:0},{maxChannelDelta:3},{styleNodes:1},{candidatePixels:1}])assert.equal(isRasterOnly(observed,{...proof,...change}),false);
  assert.equal(isRasterOnly({...observed,styleNodes:1},proof),false);
  assert.equal(isRasterOnly({...observed,maxChannelDelta:3},proof),false);
});
test("같은 배포 소스 판정은 내용 변경과 새 파일을 모두 검출한다", () => {
  const root = mkdtempSync(join(tmpdir(), "simbly-raster-policy-"));
  try {
    const a = join(root, "a"), b = join(root, "b");
    for (const dir of [a, b]) {
      mkdirSync(join(dir, "web"), { recursive: true });
      writeFileSync(join(dir, "web/index.html"), "same");
    }
    assert.equal(sameSourceBytes(a, b, ["web"]), true);
    writeFileSync(join(b, "web/index.html"), "different");
    assert.equal(sameSourceBytes(a, b, ["web"]), false);
    writeFileSync(join(b, "web/index.html"), "same");
    writeFileSync(join(b, "web/extra.js"), "new");
    assert.equal(sameSourceBytes(a, b, ["web"]), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
