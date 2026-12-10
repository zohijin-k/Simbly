// Compile only: these checks keep real engine signatures, record shapes and
// result types from silently becoming any. No fixture is executed or emitted.
import { cpuComparison, gpuComparison, memoryComparison, copyComparison } from "../../engine/experience.mjs";
import { cpuStudio } from "../../web/views/studio-cpu.js";
import type { ServiceContext, ExperienceChoices, GpuLane, Workspace } from "../../engine/service/types.d.ts";

declare const ctx: ServiceContext;
declare const page: HTMLElement;
const ws: Workspace = { open: ["browser"], data: [], overrides: { browser: 3 } };
const lane: GpuLane = { fps: 60, latencyMs: 0, pacing: "steady" };
cpuStudio(page, ctx);
cpuComparison(ctx.svc, { complexity: "normal", multipliers: [1, 1.5] });
gpuComparison(ctx.svc, [lane, { ...lane, fps: 30 }]);
memoryComparison(ctx.svc, ws, [16, 32]);
const copy = copyComparison(ctx.svc, { sizeGb: 10, lib: ["photos"] });
const seconds: number | null = copy.rows[0].seconds;
const choices: ExperienceChoices = { memory: { workspace: ws, capacityGb: 16 } };
void seconds;
void choices;

// @ts-expect-error CPU correction level is a supported condition, not an arbitrary label
cpuComparison(ctx.svc, { complexity: "unknown" });
// @ts-expect-error GPU frame pacing is an enumerated condition
gpuComparison(ctx.svc, [{ ...lane, pacing: "fast" }, lane]);
// @ts-expect-error persisted workspace contains identifiers, not numeric array entries
const invalidWorkspace: Workspace = { open: [16], data: [] };
// @ts-expect-error a copy size is a number in GB, not a formatted string
copyComparison(ctx.svc, { sizeGb: "10GB" });
// @ts-expect-error measured or illustrated numeric results are not strings
const invalidSeconds: string = copy.rows[0].seconds;
// @ts-expect-error saved capacity is numeric, not a display label
const invalidChoices: ExperienceChoices = { memory: { workspace: ws, capacityGb: "16GB" } };
void invalidWorkspace;
void invalidSeconds;
void invalidChoices;
