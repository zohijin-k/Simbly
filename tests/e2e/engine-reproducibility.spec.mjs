// 같은 입력이면 브라우저 엔진(Chromium · Firefox · WebKit)이 달라도 Node와 같은 결과를 내는지 확인한다.
// 사칙연산 · Math.imul · 정렬로 나오는 값은 바이트 단위로 같아야 한다. 카메라 상태는 Math.sin · Math.cos ·
// Math.hypot을 써서 엔진마다 마지막 자리가 다를 수 있으므로(2026-12-13 실측 최대 3.6e-15) 허용 오차로 비교한다.
import { test, expect } from "@playwright/test";
import * as E from "../../engine/experience.mjs";
import { fingerprint } from "../../engine/core.mjs";
import { config } from "./support.mjs";
import { referenceDigest } from "../engine/reproducibility-fixture.mjs";

const CAMERA = { condition: { targetFps: 60, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 }, seed: 3, until: 30000, autopilot: true };

test("엔진 계산은 이 브라우저에서도 Node와 같은 결과를 낸다", async ({ page }) => {
  await page.goto("");
  const inPage = await page.evaluate(`(async () => {
    const E = await import("/engine/experience.mjs");
    const { fingerprint } = await import("/engine/core.mjs");
    const cfg = E.loadServiceConfig(await (await fetch("/data/service/demo1.json")).json());
    const digest = (${referenceDigest.toString()})(E, cfg, fingerprint);
    const c = ${JSON.stringify(CAMERA)};
    const cams = E.replayLane({ ...c, log: E.createInputLog() }).states.map((s) => [s.cam.x, s.cam.z, s.cam.yaw]);
    return { digest, cams };
  })()`);
  expect(JSON.stringify(inPage.digest)).toBe(JSON.stringify(referenceDigest(E, config, fingerprint)));
  const cams = E.replayLane({ ...CAMERA, log: E.createInputLog() }).states.map((s) => [s.cam.x, s.cam.z, s.cam.yaw]);
  expect(inPage.cams.length).toBe(cams.length);
  const worst = Math.max(...cams.flatMap((s, i) => s.map((v, k) => Math.abs(v - inPage.cams[i][k]))));
  expect(worst).toBeLessThan(1e-9);
});
