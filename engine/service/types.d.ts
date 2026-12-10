// The data contract shared by the experience engine, UI and saved records.
// These are types only; no change to the browser's persisted JSON format.
export type ExperienceId = "memory" | "cpu" | "gpu" | "storage";
export type EvidenceClass = "Illustrative" | "Measured" | "Modeled" | "Unknown";
export type EvidenceValue<T> = { value: T | null; class: EvidenceClass; evidence: string[]; reason?: string };
export type Complexity = "simple" | "normal" | "detailed";
export type Pacing = "steady" | "irregular";
export interface GpuLane { fps: number; latencyMs: number; pacing: Pacing }
export type GpuPair = "fps" | "latency" | "pacing" | "custom";
export type LaneView = "side" | "sequential";
export interface FrameCondition {
  id: string; label: string; targetFps: number; jitter: number; spikeMs: number;
  spikeEverySec: number; latencyMs: number; pacing?: number;
}
export interface MemoryPresetSelection { ids: string[]; addedOpen: string[]; addedData: string[] }
export interface Workspace {
  open: string[]; data: string[]; overrides?: Record<string, number>;
  presetSelection?: MemoryPresetSelection;
}
export interface CpuChoice { complexity: Complexity; multiplier: number; compared: number[] }
export interface GpuChoice { lane: GpuLane; compared?: GpuLane[] }
export interface MemoryChoice { capacityGb: number; workspace: Workspace }
export interface CopyChoice { sizeGb: number; speedMBps: number; compared: number[] }
export interface StorageChoice { capacityGb: number; lib?: string[]; copy?: CopyChoice }
export interface ExperienceChoices {
  cpu?: CpuChoice; gpu?: GpuChoice; memory?: MemoryChoice; storage?: StorageChoice;
}
export interface SelectionProfile { apps: string[]; filesGb: number | null; otherApp: string }
export interface PreferenceInput {
  purpose?: string; reason?: string; memoryHeadroomGb?: number; storageHeadroomGb?: number;
  storage?: { reserveGb?: number | null; includeLibrary?: boolean; customGb?: Record<string, number> };
  scenarios?: { label: string; workspace: Workspace }[];
}
export interface ServiceState {
  cpu: { complexity: Complexity; multipliers: number[]; runs: number };
  gpu: { lanes: GpuLane[]; pair: GpuPair; view: LaneView };
  memory: { workspace: Workspace; focusCap: number | null };
  storage: { lib: string[]; copy: string; capacityGb: number; extraCap: number | null };
  choices: ExperienceChoices;
  selectionProfile: SelectionProfile;
  mac: {
    picks: Record<string,string>; modelId?: string; modelPicks?: Record<string,Record<string,string>>;
    compared?: {modelId:string;picks:Record<string,string>}[];
  };
  visited: ExperienceId[];
  configuration?: {
    preferences?: PreferenceInput;
    records?: unknown[];
    archive?: { id:string;kind:"research-spec"|"service-choices";snapshot:unknown;archivedAt?:string }[];
    parentId?: string | null;
  };
}
export interface ServiceConfig {
  schema: string; notice: string;
  records: { id: string; kind: string; class: EvidenceClass; description: string; scope: string }[];
  registry?: ReturnType<typeof import("../evidence.mjs").createRegistry>;
  cpu: {
    evidence: string[]; baseline: { cores:number; speedPerCore:number }; tiles:number;
    multipliers:number[]; multiplierRange?: [number,number];
    complexity: { id:Complexity; label:string; tileWork:number; note:string }[]; defaultComplexity:Complexity;
  };
  gpu: {
    evidence:string[]; fps:number[]; latencyMs:number[];
    pacing: Record<Pacing, { label:string; jitter:number; spikeMs:number; spikeEverySec:number }>;
    defaultLanes:GpuLane[];
    pairs: Record<Exclude<GpuPair,"custom">,{label:string;lanes:GpuLane[]}>;
  };
  memory: {
    evidence:string[]; capacities:number[]; systemGb:number; systemLabel:string;
    programs: {id:string;label:string;gb:number;program?:never}[];
    data: {id:string;label:string;gb:number;program:string}[];
    demandRange?:[number,number];
  };
  storage: {
    evidence:string[]; capacitiesGb:number[]; extraCapacitiesGb?:number[];
    systemReserveGb:number; speedsMBps:number[]; playbackSpeed:number;
    files: {id:string;label:string;gb:number}[]; copySizes:{id:string;label:string;gb:number}[];
  };
}
export type MemoryComparison = ReturnType<typeof import("./memory.mjs").memoryComparison>;
export type CpuComparison = ReturnType<typeof import("./cpu.mjs").cpuComparison>;
export type GpuComparison = ReturnType<typeof import("./gpu.mjs").gpuComparison>;
export type CopyComparison = ReturnType<typeof import("./storage.mjs").copyComparison>;
export type StorageUsage = ReturnType<typeof import("./storage.mjs").storageUsage>;
export type CopyJob = ReturnType<typeof import("./storage.mjs").copyJob>;
export interface SummaryItem {
  id: ExperienceId; class: EvidenceClass; condition: string; value: number; text: string;
}

export interface ServiceContext {
  svc: ServiceConfig;
  state: { service: ServiceState; lastFrame?: {conditions:FrameCondition[];stats:FrameStatsSnapshot;view:LaneView} | null };
  validation: Record<string,{status:string}>;
}

// Research payloads are retained at the storage boundary without interpreting their content.
export interface PersistedState {
  simulation: string | null;
  packSel: Record<string,string[]>;
  conditions: Record<string,Record<string,string|number>>;
  frameConditions: string[];
  frameView: LaneView;
  sessions: Record<string,unknown>;
  expert: boolean;
  lastRender: unknown;
  lastDev: unknown;
  lastFrame: ServiceContext["state"]["lastFrame"];
  liveDev: unknown[];
  specs: unknown[];
  experienced: string[];
  goals: Record<string,unknown>;
  service: ServiceState;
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
export interface FramePresentation { changed:boolean;k:number;state:FrameState|null;skipped?:number }
export interface FrameStatsSnapshot {
  t:number; display:ReturnType<typeof import("../frame-engine.mjs").estimateDisplay>;
  browser:ReturnType<typeof import("../frame-engine.mjs").assessBrowser>;
  selfLoad:{lanes:number;drawMsP50:number;drawMsP95:number;fractionOfInterval:number}|null;
  selfLoadWarning:string|null; replaying:boolean;inputEvents:number;rafSamples:number;inputFingerprint:string;
  lanes:{id:string;condition:FrameCondition;representability:ReturnType<typeof import("../frame-engine.mjs").representability>|null;
    stats:ReturnType<ReturnType<typeof import("../frame-engine.mjs").createLaneStats>["summary"]>;inputFingerprint:string}[];
}
