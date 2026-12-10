import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../helpers.mjs";
import ts from "typescript";

test("배포 소스에는 테스트 전용 __simbly 연결 고리가 없다",()=>{
  const hits=[];
  function walk(dir){
    for(const e of readdirSync(dir,{withFileTypes:true})){
      const p=join(dir,e.name);
      if(e.isDirectory())walk(p);
      else if(/\.(?:m?js|html|css)$/.test(e.name)&&readFileSync(p,"utf8").includes("__simbly"))hits.push(p);
    }
  }
  for(const d of ["web","engine","research/web","research/engine"])walk(join(ROOT,d));
  assert.deepEqual(hits,[]);
});

test("첫 화면 modulepreload는 정적 모듈 그래프와 URL까지 일치한다", () => {
  const base = new URL("https://simbly.invalid/web/");
  const html = readFileSync(join(ROOT, "web/index.html"), "utf8");
  const entry = new URL(html.match(/<script type="module" src="([^"]+)"/)[1], base);
  const hints = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)]
    .map(match => new URL(match[1], base).href);
  const seen = new Set();
  function visit(url) {
    if (seen.has(url.href)) return;
    assert.equal(url.origin, base.origin);
    seen.add(url.href);
    const file = join(ROOT, url.pathname.slice(1));
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    for (const statement of source.statements) {
      if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
          statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
        visit(new URL(statement.moduleSpecifier.text, url));
      }
    }
  }
  visit(entry);
  seen.delete(entry.href);
  assert.equal(hints.length, new Set(hints).size);
  assert.deepEqual([...hints].sort(), [...seen].sort());
});
