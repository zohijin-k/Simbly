// Fictional records for previewing the record-driven screens (MacBook page, 작업과 기준) without touching the
// user's own records. Opened with ?preview=<id>; nothing is written to storage while previewing.
// Every value is an experience choice the service itself offers (virtual conditions), not a measurement.
export const PREVIEW_RECORDS = {
  creator: {
    label: "영상·사진 작업자",
    service: {
      memory: {
        workspace: {
          open: ["browser", "messenger", "photo", "video"],
          data: ["tabs10", "photos50", "clip4k"],
          overrides: {},
        },
        focusCap: 16,
      },
      storage: {
        lib: ["apps", "photos", "photos", "video", "video", "video", "video", "video", "video"],
        capacityGb: 512,
      },
      choices: {
        memory: {
          workspace: {
            open: ["browser", "messenger", "photo", "video"],
            data: ["tabs10", "photos50", "clip4k"],
            overrides: {},
          },
          capacityGb: 16,
        },
        storage: {
          capacityGb: 512,
          lib: ["apps", "photos", "photos", "video", "video", "video", "video", "video", "video"],
        },
        cpu: { complexity: "detailed", multiplier: 2, compared: [1, 2] },
        gpu: {
          fps: {
            lane: { fps: 60, latencyMs: 0, pacing: "steady" },
            compared: [
              { fps: 30, latencyMs: 0, pacing: "steady" },
              { fps: 60, latencyMs: 0, pacing: "steady" },
            ],
          },
        },
      },
      visited: ["memory", "storage", "cpu", "gpu"],
    },
  },
  office: {
    label: "문서·웹 작업자",
    service: {
      memory: {
        workspace: { open: ["browser", "messenger", "docs", "music"], data: [], overrides: {} },
        focusCap: 16,
      },
      storage: { lib: ["apps", "photos", "photos", "photos", "photos"], capacityGb: 512 },
      choices: {
        memory: {
          workspace: { open: ["browser", "messenger", "docs", "music"], data: [], overrides: {} },
          capacityGb: 16,
        },
        storage: { capacityGb: 512, lib: ["apps", "photos", "photos", "photos", "photos"] },
        cpu: { complexity: "simple", multiplier: 1, compared: [1, 1.5] },
        gpu: {
          fps: {
            lane: { fps: 60, latencyMs: 0, pacing: "steady" },
            compared: [
              { fps: 30, latencyMs: 0, pacing: "steady" },
              { fps: 60, latencyMs: 0, pacing: "steady" },
            ],
          },
        },
      },
      visited: ["memory", "storage", "cpu", "gpu"],
    },
  },
};
