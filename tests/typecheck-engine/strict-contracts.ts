// Compile-only engine contracts. This file is intentionally not part of the
// progressively checked web project: nullability must fail under strict.
import { copyComparison, gpuLaneStats } from '../../engine/experience.mjs';
import { createLane, createInputLog } from '../../engine/frame-engine.mjs';
import { validSelectionProfile } from '../../engine/configuration/app-requirements.mjs';
import type { ServiceConfig } from '../../engine/service/types.d.ts';

declare const config: ServiceConfig;
declare const raw: unknown;
const rows = copyComparison(config, { sizeGb: 10 }).rows;
const seconds: number | null = rows[0].seconds;
// @ts-expect-error a refused file copy has no completion time
const unverifiedSeconds: number = rows[0].seconds;
const lane = createLane({ id: 'A', condition: { targetFps: 60, jitter: 0, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 }, log: createInputLog() });
const frame = lane.present(0);
if (frame.changed) frame.state.sampleT.toFixed();
// @ts-expect-error before the first frame completes, a presentation may have no state
frame.state.sampleT.toFixed();
if (validSelectionProfile(raw)) raw.apps.map(id => id.toUpperCase());
// @ts-expect-error unvalidated input remains unknown
raw.apps;
// @ts-expect-error engine settings must use numeric rates
const invalid = gpuLaneStats(config, { fps: '60', latencyMs: 0, pacing: 'steady' });
void seconds; void unverifiedSeconds; void invalid;
