// 계산 엔진(engine/)이 화면·시계·난수·네트워크에 직접 기대지 않는지 소스에서 확인한다.
// 주석과 문자열에 걸리지 않도록 정규식 대신 TypeScript 파서로 식별자를 읽는다.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { ROOT } from "../helpers.mjs";

const ENGINE = join(ROOT, "engine");
/** @returns {string[]} */
const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sources(path) : /\.mjs$/.test(entry.name) ? [path] : [];
  });

// 브라우저 화면·저장소, 시계·타이머, 네트워크, Node 실행 환경의 전역 이름.
const FORBIDDEN = new Set([
  "document", "window", "navigator", "localStorage", "sessionStorage", "matchMedia", "getComputedStyle",
  "performance", "requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "setInterval", "setImmediate",
  "queueMicrotask", "fetch", "XMLHttpRequest", "WebSocket", "process", "globalThis", "self", "crypto",
  "console", "require", "Intl",
]);

/** 이름이 '값을 가리키는 식별자'로 쓰였는가(속성 이름·객체 키·선언 이름은 제외). */
function isReference(node) {
  const p = node.parent;
  if (ts.isPropertyAccessExpression(p) && p.name === node) return false;
  if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertySignature(p)) && p.name === node) return false;
  if (ts.isBindingElement(p) && p.propertyName === node) return false;
  if (ts.isImportSpecifier(p) || ts.isExportSpecifier(p)) return false;
  return true;
}

function audit(file) {
  const code = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = [];
  const where = (node) => `${relative(ROOT, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const visit = (node) => {
    if (ts.isIdentifier(node) && isReference(node)) {
      if (FORBIDDEN.has(node.text)) found.push(`${where(node)} ${node.text}`);
      // Date: 문자열을 날짜로 읽는 것(Date.parse, new Date(값))만 허용한다. 지금 시각을 읽는 형태는 금지.
      if (node.text === "Date") {
        const p = node.parent;
        const parse = ts.isPropertyAccessExpression(p) && p.expression === node && p.name.text === "parse";
        const fromValue = ts.isNewExpression(p) && p.expression === node && (p.arguments?.length ?? 0) >= 1;
        if (!parse && !fromValue) found.push(`${where(node)} Date (현재 시각)`);
      }
    }
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Math" && node.name.text === "random")
      found.push(`${where(node)} Math.random`);
    // 실행 환경의 언어 설정을 따르는 메서드: 언어를 인자로 고정하지 않은 호출만 금지한다.
    // (engine/decision/review.mjs의 견적 금액 표기는 "ko-KR"을 고정해 쓴다.)
    if (ts.isPropertyAccessExpression(node) && /^(localeCompare|toLocale\w*)$/.test(node.name.text)) {
      const call = ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent : null;
      const fixed = node.name.text !== "localeCompare" && call && call.arguments.length >= 1 && ts.isStringLiteral(call.arguments[0]);
      if (!fixed) found.push(`${where(node)} ${node.name.text} (언어 미고정)`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const imports = [];
  sf.forEachChild((node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
      imports.push(/** @type {ts.StringLiteral} */ (node.moduleSpecifier).text);
  });
  return { found, imports };
}

test("계산 엔진은 DOM · 시계 · 타이머 · 난수 · 네트워크 · Node 전역을 쓰지 않는다", () => {
  const files = sources(ENGINE);
  assert.ok(files.length >= 25, `엔진 모듈을 찾지 못함: ${files.length}개`);
  assert.deepEqual(files.flatMap((file) => audit(file).found), []);
});

test("계산 엔진은 engine/ 안의 모듈만 가져온다 (web · research · node: 모듈 없음)", () => {
  const outside = [];
  for (const file of sources(ENGINE))
    for (const spec of audit(file).imports) {
      const target = spec.startsWith(".") ? resolve(dirname(file), spec) : null;
      if (!target || !target.startsWith(ENGINE + "/")) outside.push(`${relative(ROOT, file)} → ${spec}`);
    }
  assert.deepEqual(outside, []);
});

test("이 검사는 금지된 사용을 실제로 잡아낸다 (검사 자체의 확인)", () => {
  const sample = (code) => {
    const sf = ts.createSourceFile("sample.mjs", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const hits = [];
    const visit = (node) => {
      if (ts.isIdentifier(node) && isReference(node) && FORBIDDEN.has(node.text)) hits.push(node.text);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return hits;
  };
  assert.deepEqual(sample("const t = performance.now(); document.title = String(t);"), ["performance", "document"]);
  // 주석 · 문자열 · 속성 이름은 사용이 아니다.
  assert.deepEqual(sample('// window\nconst a = { performance: null, kind: "document" }; a.performance;'), []);
});
