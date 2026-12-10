// Independent frame calculation contracts (no service/UI imports).
export interface FrameCondition {
  id: string; label: string; targetFps: number; jitter: number; spikeMs: number;
  spikeEverySec: number; latencyMs: number; pacing?: number;
}
export type FrameConditionInput = Omit<FrameCondition,"id"|"label"> & Partial<Pick<FrameCondition,"id"|"label">>;
export type FrameAction =
  | {kind:"axes";forward:number;strafe:number;turn:number}
  | {kind:"look";dyaw:number;dmove:number}
  | {kind:"manual"|"reset"};
export type FrameInput = FrameAction & { t:number;inputTs?:number };
export interface InputLog { events: FrameInput[] }
export interface CameraState { x:number; z:number; yaw:number; t?:number }
export interface WorldState { beacon:number; sweep:number }
export interface FrameState { k?:number; sampleT:number; completeT?:number; cam:CameraState;world:WorldState }
export type FramePresentation = {changed:false;k:number;state:FrameState|null;skipped?:number} | {changed:true;k:number;state:FrameState;skipped?:number};
export interface FrameStatsSnapshot {
  t:number; display:ReturnType<typeof import("./frame-engine.mjs").estimateDisplay>;
  browser:ReturnType<typeof import("./frame-engine.mjs").assessBrowser>;
  selfLoad:{lanes:number;drawMsP50:number;drawMsP95:number;fractionOfInterval:number}|null;
  selfLoadWarning:string|null; replaying:boolean;inputEvents:number;rafSamples:number;inputFingerprint:string;
  lanes:{id:string;condition:FrameCondition;representability:ReturnType<typeof import("./frame-engine.mjs").representability>|null;
    stats:ReturnType<ReturnType<typeof import("./frame-engine.mjs").createLaneStats>["summary"]>;inputFingerprint:string}[];
}
