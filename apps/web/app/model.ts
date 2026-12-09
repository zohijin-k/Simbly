import type {
  Build,
  BuildBranch,
  BuildRevision,
  Component,
  ComponentCategory,
  PriceObservation,
  Selection,
  SpecValue,
} from "../../../packages/contracts/src/generated";
export type {
  Build,
  BuildBranch,
  BuildRevision,
  ComponentCategory,
  Evaluation,
  BuildDiff,
  Selection,
  SpecValue,
  CompatibilityResult,
  DataSource,
} from "../../../packages/contracts/src/generated";
export type CatalogItem = Component & { price: PriceObservation | null };
export const CATEGORIES: ComponentCategory[] = [
  "CPU",
  "Motherboard",
  "GPU",
  "Memory",
  "Storage",
  "PSU",
  "Case",
  "Cooler",
];
export const labels: Record<ComponentCategory, string> = {
  CPU: "프로세서",
  Motherboard: "메인보드",
  GPU: "그래픽 카드",
  Memory: "메모리",
  Storage: "스토리지",
  PSU: "파워 서플라이",
  Case: "케이스",
  Cooler: "CPU 쿨러",
};
export const statuses: Record<string, string> = {
  Compatible: "검사 범위 내 통과",
  Incompatible: "호환 오류",
  Warning: "주의",
  Unknown: "미확인",
  NotApplicable: "해당 없음",
  Incomplete: "불완전한 구성",
};
export const ruleNames: Record<string, string> = {
  "COMP-01": "CPU · 보드 소켓",
  "COMP-04": "메모리 DDR 세대",
  "COMP-05": "메모리 슬롯 · 최대 용량",
  "COMP-07": "보드 · 케이스 폼팩터",
  "COMP-08": "GPU 길이 여유",
  "COMP-09": "쿨러 높이 여유",
  "COMP-10": "쿨러 장착 소켓",
  "COMP-PSU": "PSU 권고 용량",
  "COMP-REQUIRED": "필수 부품",
};
export const fieldNames: Record<string, string> = {
  socket: "소켓",
  supportedMemoryGenerations: "지원 메모리",
  memoryMaxBytes: "CPU 최대 메모리",
  powerLimitMw: "CPU 전력 한계",
  memoryGeneration: "메모리 규격",
  dimmSlots: "DIMM 슬롯",
  maxCapacityBytes: "최대 용량",
  formFactor: "폼팩터",
  generation: "DDR 규격",
  moduleCount: "모듈 수",
  capacityPerModuleBytes: "모듈당 용량",
  totalCapacityBytes: "키트 총 용량",
  lengthUm: "길이",
  recommendedPsuMw: "권고 PSU",
  capacityBytes: "저장 용량",
  bus: "버스",
  protocol: "프로토콜",
  ratedDcPowerMw: "정격 DC 출력",
  supportedBoardForms: "지원 보드",
  maxGpuLengthUm: "GPU 최대 길이",
  maxCoolerHeightUm: "쿨러 최대 높이",
  supportedSockets: "지원 소켓",
  heightUm: "높이",
};
export type Preferences = {
  budget: string;
  useCase: string;
  locked: ComponentCategory[];
};
export const defaultPreferences = (): Preferences => ({
  budget: "",
  useCase: "General",
  locked: [],
});
export type BranchDraft = {
  components: Selection[];
  expectedHead: string;
  baseline: Selection[];
  preferences: Preferences;
  savedPreferences: Preferences;
};
export type Draft = BranchDraft & {
  priceBook?: Selection[];
  localId: string;
  name: string;
  buildId: string;
  branchId: string;
  drafts: Record<string, BranchDraft>;
};
export const emptyDraft = (): Draft => ({
  localId: crypto.randomUUID(),
  name: "나의 첫 번째 PC",
  components: [],
  baseline: [],
  buildId: "",
  branchId: "",
  expectedHead: "",
  preferences: defaultPreferences(),
  savedPreferences: defaultPreferences(),
  drafts: {},
});
export type BuildData = {
  build: Build;
  branches: BuildBranch[];
  revisions: Pick<BuildRevision, "id" | "branchId" | "message" | "createdAt">[];
  workspaces: Record<string, Preferences>;
};
export type BuildSummary = {
  build: Build;
  revisionCount: number;
  branchCount: number;
  updatedAt: string;
  latest: BuildRevision;
};
export const money = (value: string) =>
  `${BigInt(value).toLocaleString("ko-KR")}원`;
export const signedMoney = (v: string) =>
  `${BigInt(v) > 0n ? "+" : ""}${money(v)}`;
export const date = (value: string) =>
  new Date(value).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short",
  });
export const shortId = (v: string) => (v ? v.slice(0, 7) : "저장 전");
export const selections = (r: BuildRevision): Selection[] =>
  r.snapshot.installations.map((x) => ({
    slotKey: x.slotKey,
    componentVersionId: x.componentVersionId,
    quantity: x.quantity,
    ...(x.owned !== undefined ? { owned: x.owned } : {}),
    ...(x.priceSnapshot?.priceType === "UserEntered"
      ? {
          userPrice: {
            amountMinor: x.priceSnapshot.amountMinor,
            observedAt: x.priceSnapshot.observedAt,
          },
        }
      : {}),
  }));
export const signature = (c: Selection[]) =>
  JSON.stringify(
    [...c]
      .sort((a, b) => a.slotKey.localeCompare(b.slotKey))
      .map((x) => ({
        slotKey: x.slotKey,
        componentVersionId: x.componentVersionId,
        quantity: x.quantity,
        owned: !!x.owned,
        ...(x.userPrice
          ? {
              userPrice: {
                amountMinor: x.userPrice.amountMinor,
                observedAt: x.userPrice.observedAt,
              },
            }
          : {}),
      })),
  );
export const isDirty = (d: Draft) =>
  !d.buildId ||
  signature(d.components) !== signature(d.baseline) ||
  JSON.stringify(d.preferences) !== JSON.stringify(d.savedPreferences);
export function describe(key: string, value: SpecValue | undefined): string {
  if (!value) return "미제공";
  if (value.state !== "Known") return `${value.state} · ${value.reason}`;
  const raw = value.value;
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const n = BigInt(raw);
    if (key.endsWith("Um")) return `${decimalUnit(n, 1000n)} mm`;
    if (key.endsWith("Mw")) return `${decimalUnit(n, 1000n)} W`;
    if (key.endsWith("Bytes"))
      return n % 1073741824n === 0n
        ? `${n / 1073741824n} GiB`
        : n % 1000000000n === 0n
          ? `${decimalUnit(n, 1000000000000n)} TB`
          : `${n.toLocaleString("ko-KR")} bytes`;
  }
  return Array.isArray(raw) ? raw.join(" · ") : String(raw);
}
export const summary = (item: CatalogItem) =>
  Object.entries(item.specs)
    .slice(0, 3)
    .map(([k, v]) => describe(k, v).split(" · Deliberately")[0])
    .join(" / ");
export function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function decimalUnit(n: bigint, divisor: bigint): string {
  const whole = (n / divisor).toLocaleString("ko-KR");
  const remainder = n % divisor;
  return (
    whole +
    (remainder
      ? "." +
        remainder
          .toString()
          .padStart(divisor.toString().length - 1, "0")
          .replace(/0+$/, " ")
          .trim()
      : "")
  );
}
