// Query suffixes remain part of the public browser cache URLs. TypeScript resolves
// each one to the actual same module's exported types rather than a wildcard any.
declare module "*my-specs.js?v=20261209-lazy" {
  export const renderMySpecs: typeof import("../views/my-specs.js").renderMySpecs;
}
declare module "*starter.js?v=20261209-lazy" {
  export const renderServiceStarter: typeof import("../views/starter.js").renderServiceStarter;
}
declare module "*studio.js?v=20261209-lazy" {
  export const renderServiceStudio: typeof import("../views/studio.js").renderServiceStudio;
}
declare module "*personal-specification.js?v=20261209-workload" {
  export const personalSpecificationBlock: typeof import("../components/personal-specification.js").personalSpecificationBlock;
}
declare module "*studio-memory.js?v=20261209-journey" {
  export const memoryStudio: typeof import("../views/studio-memory.js").memoryStudio;
}
declare module "*experience-layout.js?v=20261209-unify" {
  export const arrangeExperience: typeof import("../views/experience-layout.js").arrangeExperience;
}
