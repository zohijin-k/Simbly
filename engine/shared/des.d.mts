// Type boundary for the SHA256-pinned research DES source; do not change des.mjs.
export const SIM_ENGINE_VERSION: string;
export interface Hardware {
  id:string; label?:string; evidence:string; pCores:number; eCores:number;
  pSpeed:number[]; eSpeed:number; streamRatePerSpeed:number; memoryBandwidth:number|null;
}
export interface Job {
  id:string; label?:string; kind:"compute"|"stream"; tiles:number;
  tileWork:number; workers:number; arrival?:number;
}
export interface Background { id:string;label?:string;kind:"compute"|"stream";threads:number;arrival?:number }
export interface Scenario { jobs:Job[];background?:Background[];horizon?:number }
export type TraceEvent =
  | {t:number;type:"tile-start"|"tile-end";job:string;thread:string;tile:number}
  | {t:number;type:"job-arrival";job:string;tiles:number}
  | {t:number;type:"background-start";job:string;threads:number}
  | {t:number;type:"job-end"|"background-stop";job:string};
export interface Thread {
  id:string;owner:string;kind:string;background:boolean;tile:number|null;
  remaining0:number;total:number;rate:number;
}
export interface Segment { t0:number;t1:number;resources:Record<string,number|boolean>;threads:Thread[] }
export interface Trace {
  engine:string;policy:string;inputFingerprint:string;hardware:Hardware;scenario:Scenario;
  segments:Segment[];events:TraceEvent[];
  summary:{makespan:number;jobs:{id:string;label:string;start:number;end:number;duration:number}[]};
  traceFingerprint:string;
}
export interface Frame {
  t:number;end:number;resources:Segment["resources"]|null;
  threads:(Thread&{progress:number|null})[];
  jobs:{id:string;label:string;kind:string;tiles:number;done:number;running:number;queued:number;progress:number;finished:boolean}[];
  explanation:{code:string;text:string}[];
}
export function canonical(value:unknown):string;
export function fingerprint(value:unknown):string;
export function simulate(hardware:Hardware, scenario:Scenario, options?:{policy?:"fairShare"|"static";horizon?:number}):Trace;
export function frameAt(trace:Trace,time:number):Frame;
