"use client";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
const Assembly = lazy(() =>
  import("./components/assembly").then((m) => ({ default: m.Assembly })),
);
import { api } from "./api";
import { AccountPanel } from "./components/account";
import { workspaceStorage } from "./storage";
import {
  CATEGORIES,
  labels,
  ruleNames,
  summary,
  money,
  date,
  shortId,
  selections,
  signature,
  isDirty,
  emptyDraft,
  defaultPreferences,
  download,
  type Draft,
  type BranchDraft,
  type BuildData,
  type BuildSummary,
  type CatalogItem,
  type ComponentCategory,
  type Evaluation,
  type BuildRevision,
  type BuildBranch,
  type BuildDiff,
  type Preferences,
} from "./model";
import {
  Icon,
  Status,
  Modal,
  Empty,
  ErrorBox,
  Skeleton,
} from "./components/ui";
import { PartsBrowser, PartDetail } from "./components/parts";
import { Inspector } from "./components/inspector";
import { Comparison } from "./components/comparison";
import { Optimizer } from "./components/optimizer";
import {
  PerformancePanel,
  PriceEditor,
  UserCooler,
} from "./components/performance";
import type {
  SearchCandidate,
  ConstraintReport,
} from "../../../packages/engine-reference/src/domain";
type Screen = "home" | "studio" | "explore" | "builds" | "guide";
type Workspace = {
  version: 2;
  updatedAt: number;
  active: Draft;
  shelves: Record<string, Draft>;
};
type Confirm = {
  title: string;
  text: string;
  action: () => void;
  danger?: boolean;
};
const branchDraft = (d: Draft): BranchDraft => ({
  components: d.components,
  baseline: d.baseline,
  expectedHead: d.expectedHead,
  preferences: d.preferences,
  savedPreferences: d.savedPreferences,
});
function migrate(value: Partial<Draft>): Draft {
  return {
    ...emptyDraft(),
    ...value,
    baseline: value.baseline || [],
    preferences: value.preferences || defaultPreferences(),
    savedPreferences: value.savedPreferences || defaultPreferences(),
    drafts: Object.fromEntries(
      Object.entries(value.drafts || {}).map(([key, branch]) => [
        key,
        {
          ...branch,
          baseline: branch.baseline || branch.components,
          preferences: branch.preferences || defaultPreferences(),
          savedPreferences: branch.savedPreferences || defaultPreferences(),
        },
      ]),
    ),
  };
}
export default function Simbly() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState("builder");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<BuildData | null>(null);
  const [catalogVersion, setCatalogVersion] = useState("fixture-1.0.0");
  const [fixtureAvailable, setFixtureAvailable] = useState(true);
  const [realVersion, setRealVersion] = useState("");
  const [performanceHardwareIds, setPerformanceHardwareIds] = useState<
    string[]
  >([]);
  const realCatalog = catalogVersion.startsWith("real-pc-");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [builds, setBuilds] = useState<BuildSummary[]>([]);
  const [loadingBuilds, setLoadingBuilds] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [evaluationError, setEvaluationError] = useState("");
  const [constraintReport, setConstraintReport] =
    useState<ConstraintReport | null>(null);
  const [constraintError, setConstraintError] = useState("");
  const [evaluationRetry, setEvaluationRetry] = useState(0);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState("작업 공간을 준비하고 있습니다…");
  const [busy, setBusy] = useState(false);
  const [selector, setSelector] = useState<ComponentCategory | null>(null);
  const [exploreCategory, setExploreCategory] =
    useState<ComponentCategory>("CPU");
  const [detail, setDetail] = useState<CatalogItem | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [rename, setRename] = useState<{
    kind: "build" | "branch";
    id: string;
    name: string;
  } | null>(null);
  const [settings, setSettings] = useState(false);
  const [command, setCommand] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [theme, setTheme] = useState("light");
  const [online, setOnline] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [branchName, setBranchName] = useState("GPU 대안");
  const [forkBase, setForkBase] = useState("");
  const [base, setBase] = useState("");
  const [alternative, setAlternative] = useState("");
  const [comparison, setComparison] = useState<{
    diff: BuildDiff;
    before: BuildRevision;
    after: BuildRevision;
  } | null>(null);
  const [viewRevision, setViewRevision] = useState<BuildRevision | null>(null);
  const compareBuild = "";
  const shelves = useRef<Record<string, Draft>>({});
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const busyRef = useRef(false);
  const requestKey = useRef("");
  const focusMain = useRef<HTMLElement>(null);
  const navigate = useCallback((s: Screen) => {
    setScreen(s);
    window.history.pushState(null, "", s === "home" ? "#home" : `#${s}`);
    setNavOpen(false);
  }, []);
  const task = useCallback(async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "요청 실패");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);
  const loadCatalog = useCallback(() => {
    setCatalogError("");
    (async () => {
      const items: CatalogItem[] = [];
      let cursor = "";
      do {
        const page: { items: CatalogItem[]; nextCursor: string | null } =
          await api(
            `/catalog?limit=100${catalogVersion === "fixture-1.0.0" ? "" : `&version=${encodeURIComponent(catalogVersion)}`}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          );
        items.push(...page.items);
        cursor = page.nextCursor ?? "";
      } while (cursor);
      return items;
    })()
      .then((items) => setCatalog(items))
      .catch((e) => setCatalogError(e.message));
  }, [catalogVersion]);
  useEffect(() => {
    void api<{
      catalog: { version: string };
      performanceHardwareIds: string[];
      fixtureAvailable: boolean;
    }>("/data/metadata")
      .then((x) => {
        setRealVersion(x.catalog.version);
        setFixtureAvailable(x.fixtureAvailable);
        if (!x.fixtureAvailable) setCatalogVersion(x.catalog.version);
        setPerformanceHardwareIds(x.performanceHardwareIds);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const id = draft.components[0]?.componentVersionId;
    if (id)
      setCatalogVersion(
        id.includes("@real-pc-") ? id.split("@")[1] : "fixture-1.0.0",
      );
  }, [draft.components]);
  const loadBuilds = useCallback(async () => {
    setLoadingBuilds(true);
    try {
      setBuilds((await api<{ items: BuildSummary[] }>("/studio/builds")).items);
    } finally {
      setLoadingBuilds(false);
    }
  }, []);
  const refresh = useCallback(async (id: string) => {
    const r = await api<BuildData>(`/builds/${id}`);
    setData(r);
    return r;
  }, []);
  useEffect(() => {
    const route = () => {
      const value = window.location.hash.slice(1);
      setScreen(
        (["home", "studio", "explore", "builds", "guide"] as string[]).includes(
          value,
        )
          ? (value as Screen)
          : "home",
      );
    };
    route();
    window.addEventListener("popstate", route);
    window.addEventListener("hashchange", route);
    let alive = true;
    void (async () => {
      try {
        const stored = await workspaceStorage<Workspace | Draft>();
        let backup: Workspace | undefined;
        try {
          backup =
            JSON.parse(localStorage.getItem("simbly-workspace-v2") || "null") ||
            undefined;
        } catch {
          /* IndexedDB remains the primary recovery path. */
        }
        const newer =
          backup &&
          (!stored ||
            !("updatedAt" in stored) ||
            backup.updatedAt > stored.updatedAt)
            ? backup
            : stored;
        if (newer && alive) {
          if ("active" in newer) {
            setDraft(migrate(newer.active));
            shelves.current = newer.shelves || {};
          } else if (Array.isArray(newer.components)) setDraft(migrate(newer));
        }
      } catch {
        setStorageError(
          "초안 복원에 실패했습니다. JSON 내보내기를 사용하세요.",
        );
      } finally {
        if (alive) {
          setReady(true);
          setNotice("구성 준비 완료 · 변경 사항은 이 기기에 자동 보관됩니다");
        }
      }
    })();
    try {
      const t = localStorage.getItem("simbly-theme") || "light";
      setTheme(t);
      document.documentElement.dataset.theme = t;
    } catch {
      /* Theme works for the session when storage is unavailable. */
    }
    const connection = () => setOnline(navigator.onLine);
    connection();
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      alive = false;
      window.removeEventListener("popstate", route);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);
  useEffect(() => {
    if (!ready) return;
    const value: Workspace = {
      version: 2,
      updatedAt: Date.now(),
      active: draft,
      shelves: shelves.current,
    };
    let backupFailed = false;
    try {
      localStorage.setItem("simbly-workspace-v2", JSON.stringify(value));
    } catch {
      backupFailed = true;
    }
    void workspaceStorage(value).catch(() =>
      setStorageError(
        backupFailed
          ? "자동 보관에 실패했습니다. JSON 내보내기로 현재 초안을 보관하세요."
          : "IndexedDB 저장 실패 · 브라우저 백업을 사용 중입니다. JSON 내보내기도 가능합니다.",
      ),
    );
  }, [draft, ready]);
  useEffect(() => {
    const protect = (e: BeforeUnloadEvent) => {
      if (isDirty(draftRef.current) && draftRef.current.components.length) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, []);
  useEffect(() => {
    if (!ready || !draft.buildId) {
      setData(null);
      return;
    }
    const c = new AbortController();
    setData(null);
    api<BuildData>(`/builds/${draft.buildId}`, undefined, undefined, c.signal)
      .then((r) => {
        if (!c.signal.aborted) setData(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [draft.buildId, ready]);
  useEffect(() => {
    if (!ready) return;
    setEvaluation(null);
    setEvaluationError("");
    const c = new AbortController();
    const input = signature(draft.components);
    const timer = setTimeout(
      () =>
        api<Evaluation>(
          "/evaluations",
          { schemaVersion: "1.0.0", components: draft.components },
          undefined,
          c.signal,
        )
          .then((r) => {
            if (
              !c.signal.aborted &&
              signature(draftRef.current.components) === input
            )
              setEvaluation(r);
          })
          .catch((e) => {
            if (!c.signal.aborted) setEvaluationError(e.message);
          }),
      80,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft.components, ready, evaluationRetry]);
  useEffect(() => {
    if (!ready) return;
    const c = new AbortController();
    setConstraintReport(null);
    setConstraintError("");
    const timer = setTimeout(() => {
      void api<ConstraintReport>(
        "/constraint-evaluations",
        { components: draft.components, budget: draft.preferences.budget },
        undefined,
        c.signal,
      )
        .then((report) => {
          if (!c.signal.aborted) setConstraintReport(report);
        })
        .catch((e) => {
          if (!c.signal.aborted) setConstraintError(e.message);
        });
    }, 100);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft.components, draft.preferences.budget, ready, evaluationRetry]);
  useEffect(() => {
    if (screen === "builds" && ready)
      void loadBuilds().catch((e) => setError(e.message));
    focusMain.current?.focus({ preventScroll: true });
  }, [screen, ready, loadBuilds]);
  useEffect(() => {
    setComparison(null);
  }, [base, alternative, compareBuild]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand((v) => !v);
        setCommandQuery("");
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.getElementById("save-build")?.click();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function setPreference(
    key: keyof Preferences,
    value: string | ComponentCategory[],
  ) {
    setDraft((d) => ({
      ...d,
      preferences: { ...d.preferences, [key]: value },
    }));
  }
  function choose(item: CatalogItem) {
    if (
      busyRef.current ||
      draftRef.current.preferences.locked.includes(item.sku.category)
    )
      return;
    setDraft((d) => ({
      ...d,
      components: [
        ...d.components.filter((x) => x.slotKey !== item.sku.category),
        {
          slotKey: item.sku.category,
          componentVersionId: item.id,
          quantity: 1,
        },
      ],
    }));
    setNotice(`${item.sku.category} 변경 · 저장되지 않은 변경 사항`);
    setSelector(null);
    if (screen === "explore")
      setNotice(`${item.sku.displayName} · 현재 견적에 추가했습니다`);
  }
  function shelfCurrent() {
    const d = draftRef.current;
    shelves.current[d.buildId || d.localId] = d;
  }
  async function openBuild(id: string) {
    await task(async () => {
      shelfCurrent();
      const cached = shelves.current[id];
      if (cached) {
        setDraft(cached);
        setMode("builder");
        navigate("studio");
        setNotice("보관한 초안으로 돌아왔습니다");
        return;
      }
      const r = await refresh(id);
      const branch = r.branches[0];
      const revision = await api<BuildRevision>(
        `/builds/${id}/revisions/${branch.headRevisionId}`,
      );
      const prefs = r.workspaces?.[revision.id] || defaultPreferences();
      setDraft({
        ...emptyDraft(),
        name: r.build.name,
        buildId: id,
        branchId: branch.id,
        expectedHead: revision.id,
        components: selections(revision),
        baseline: selections(revision),
        preferences: prefs,
        savedPreferences: prefs,
      });
      setForkBase(revision.id);
      setMode("builder");
      navigate("studio");
      setNotice("저장한 견적을 불러왔습니다");
    });
  }
  function newBuild() {
    shelfCurrent();
    setDraft(emptyDraft());
    setData(null);
    setMode("builder");
    setError("");
    navigate("studio");
    setNotice("새 구성 · 부품을 선택하세요");
  }
  async function save(asCopy = false) {
    await task(async () => {
      const d = draftRef.current;
      if (!d.name.trim()) throw new Error("견적 이름을 입력하세요.");
      const workspace = d.preferences;
      if (!d.buildId || asCopy) {
        const payload = {
          schemaVersion: "1.0.0",
          name: asCopy ? `${d.name.slice(0, 70)} 사본` : d.name,
          components: d.components,
          workspace,
        };
        const sig = JSON.stringify(payload);
        if (!requestKey.current.startsWith(sig + "|"))
          requestKey.current = sig + "|" + crypto.randomUUID();
        const r = await api<BuildData>(
          "/builds",
          payload,
          requestKey.current.slice(sig.length + 1),
        );
        const branch = r.branches[0];
        setDraft({
          ...d,
          name: r.build.name,
          buildId: r.build.id,
          branchId: branch.id,
          expectedHead: branch.headRevisionId,
          baseline: d.components,
          savedPreferences: workspace,
          drafts: {},
        });
        setData(r);
        setForkBase(branch.headRevisionId);
        setNotice("견적 저장 완료 · 새 Revision을 생성했습니다");
      } else {
        const r = await api<BuildRevision>(`/builds/${d.buildId}/revisions`, {
          schemaVersion: "1.0.0",
          name: d.name,
          branchId: d.branchId,
          expectedHead: d.expectedHead,
          components: d.components,
          message: `${data?.branches.find((x) => x.id === d.branchId)?.name || "Studio"} · 구성 저장`,
          workspace,
        });
        setDraft((v) => ({
          ...v,
          expectedHead: r.id,
          baseline: d.components,
          savedPreferences: workspace,
        }));
        await refresh(d.buildId);
        setForkBase(r.id);
        setNotice("Revision 저장 완료 · 이전 구성 보존");
      }
    });
  }
  async function saveOptimized(candidate: SearchCandidate, asBranch: boolean) {
    await task(async () => {
      const d = draftRef.current;
      for (const cat of d.preferences.locked) {
        if (
          signature(d.components.filter((x) => x.slotKey === cat)) !==
          signature(candidate.selections.filter((x) => x.slotKey === cat))
        )
          throw new Error(`${cat} 잠금이 변경되었습니다. 다시 탐색하세요.`);
      }
      shelfCurrent();
      if (asBranch) {
        const revision = await api<BuildRevision>(
          `/builds/${d.buildId}/optimizer-branches`,
          {
            baseRevisionId: d.expectedHead,
            name: `Optimize ${new Date().toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul" })}`,
            components: candidate.selections,
            workspace: d.preferences,
          },
        );
        await refresh(d.buildId);
        setDraft({
          ...d,
          components: selections(revision),
          baseline: selections(revision),
          expectedHead: revision.id,
          branchId: revision.branchId,
          savedPreferences: d.preferences,
          drafts: { ...d.drafts, [d.branchId]: branchDraft(d) },
        });
        setForkBase(revision.id);
        setNotice(
          "최적화 후보를 새 Branch로 저장했습니다 · 원본 Revision 보존",
        );
      } else {
        const r = await api<BuildData>(
          "/builds",
          {
            schemaVersion: "1.0.0",
            name: `${d.name.slice(0, 60)} Optimize`,
            components: candidate.selections,
            workspace: d.preferences,
          },
          crypto.randomUUID(),
        );
        const branch = r.branches[0];
        setData(r);
        setDraft({
          ...emptyDraft(),
          name: r.build.name,
          buildId: r.build.id,
          branchId: branch.id,
          expectedHead: branch.headRevisionId,
          components: candidate.selections,
          baseline: candidate.selections,
          preferences: d.preferences,
          savedPreferences: d.preferences,
        });
        setForkBase(branch.headRevisionId);
        setNotice("최적화 후보를 새 견적으로 저장했습니다 · 원본 보존");
      }
      setMode("builder");
    });
  }
  async function switchBranch(id: string) {
    if (id === draft.branchId) return;
    await task(async () => {
      const d = draftRef.current;
      const branch = data!.branches.find((x) => x.id === id)!;
      const cached = d.drafts[id];
      let next: BranchDraft;
      if (cached) next = cached;
      else {
        const r = await api<BuildRevision>(
          `/builds/${d.buildId}/revisions/${branch.headRevisionId}`,
        );
        const prefs = data!.workspaces?.[r.id] || defaultPreferences();
        next = {
          components: selections(r),
          baseline: selections(r),
          expectedHead: r.id,
          preferences: prefs,
          savedPreferences: prefs,
        };
      }
      setDraft({
        ...d,
        ...next,
        branchId: id,
        drafts: { ...d.drafts, [d.branchId]: branchDraft(d) },
      });
      setForkBase(branch.headRevisionId);
      setNotice("분기 전환 · 각 Branch의 초안을 보존했습니다");
    });
  }
  async function fork() {
    await task(async () => {
      const d = draftRef.current;
      const revisionId = forkBase || d.expectedHead;
      const branch = await api<BuildBranch>(`/builds/${d.buildId}/branches`, {
        baseRevisionId: revisionId,
        name: branchName,
      });
      const r = await api<BuildRevision>(
        `/builds/${d.buildId}/revisions/${revisionId}`,
      );
      const prefs = data?.workspaces?.[revisionId] || defaultPreferences();
      await refresh(d.buildId);
      setDraft({
        ...d,
        components: selections(r),
        baseline: selections(r),
        preferences: prefs,
        savedPreferences: prefs,
        branchId: branch.id,
        expectedHead: branch.headRevisionId,
        drafts: { ...d.drafts, [d.branchId]: branchDraft(d) },
      });
      setBase(revisionId);
      setAlternative("");
      setNotice("Branch 생성 완료 · 저장된 원본에서 분기했습니다");
      setMode("builder");
    });
  }
  async function compareRevisions() {
    await task(async () => {
      const alternativeBuild = compareBuild || draft.buildId;
      const [diff, before, after] = await Promise.all([
        api<BuildDiff>(
          `/comparisons?${new URLSearchParams({ baseBuild: draft.buildId, base, alternativeBuild, alternative })}`,
        ),
        api<BuildRevision>(`/builds/${draft.buildId}/revisions/${base}`),
        api<BuildRevision>(
          `/builds/${alternativeBuild}/revisions/${alternative}`,
        ),
      ]);
      setComparison({ diff, before, after });
    });
  }
  async function restore(r: BuildRevision) {
    await task(async () => {
      const d = draftRef.current;
      const next = selections(r);
      for (const slot of d.preferences.locked) {
        if (
          JSON.stringify(d.components.find((x) => x.slotKey === slot)) !==
          JSON.stringify(next.find((x) => x.slotKey === slot))
        )
          throw new Error(
            `${slot} 잠금을 해제한 뒤 복원하세요. 현재 초안은 보존했습니다.`,
          );
      }
      const saved = await api<BuildRevision>(`/builds/${d.buildId}/revisions`, {
        schemaVersion: "1.0.0",
        branchId: d.branchId,
        expectedHead: d.expectedHead,
        components: next,
        message: `Restore ${r.id}`,
        workspace: d.preferences,
      });
      setDraft((v) => ({
        ...v,
        components: next,
        baseline: next,
        expectedHead: saved.id,
        savedPreferences: d.preferences,
      }));
      await refresh(d.buildId);
      setViewRevision(null);
      setNotice(
        "복원 완료 · 과거 Revision을 보존하고 새 Revision을 생성했습니다",
      );
    });
  }
  function resetDraft() {
    setConfirm({
      title: "Draft를 초기화할까요?",
      text: "현재 Branch의 저장되지 않은 부품·잠금·예산·용도 변경을 취소합니다. 저장된 Revision은 보존됩니다.",
      danger: true,
      action: () => {
        setDraft((d) => ({
          ...d,
          components: d.baseline,
          preferences: d.savedPreferences,
        }));
        setNotice("Draft 초기화 · 마지막 저장 상태로 돌아왔습니다");
      },
    });
  }
  function exportDraft() {
    download(
      {
        schemaVersion: "1.0.0",
        dataClass: realCatalog ? "real" : "fixture",
        exportType: "workspace-draft",
        draft,
      },
      `simbly-${realCatalog ? "real" : "fixture"}-draft.json`,
    );
    setNotice("현재 초안을 JSON으로 내보냈습니다");
  }
  async function duplicate(summary: BuildSummary) {
    await task(async () => {
      await api(
        "/builds",
        {
          schemaVersion: "1.0.0",
          name: `${summary.build.name.slice(0, 70)} 사본`,
          components: selections(summary.latest),
        },
        crypto.randomUUID(),
      );
      await loadBuilds();
      setNotice("견적 복제 완료 · 원본 이력은 보존했습니다");
    });
  }
  function archiveBuild(b: BuildSummary) {
    setConfirm({
      title: `“${b.build.name}” 삭제`,
      text: "목록에서 보관 처리합니다. 불변 Revision은 데이터베이스에 유지되며 이 작업으로 물리 삭제하지 않습니다.",
      danger: true,
      action: () =>
        void task(async () => {
          await api(
            `/builds/${b.build.id}`,
            undefined,
            undefined,
            undefined,
            "DELETE",
          );
          delete shelves.current[b.build.id];
          if (draft.buildId === b.build.id) {
            setDraft(emptyDraft());
            setData(null);
          }
          await loadBuilds();
          setNotice("견적을 보관했습니다 · 이력 보존");
        }),
    });
  }
  async function applyRename() {
    if (!rename) return;
    await task(async () => {
      const path =
        rename.kind === "build"
          ? `/builds/${rename.id}`
          : `/builds/${draft.buildId}/branches/${rename.id}`;
      const r = await api<BuildData>(
        path,
        { name: rename.name },
        undefined,
        undefined,
        "PATCH",
      );
      if (rename.kind === "build") {
        const cached = shelves.current[rename.id];
        if (cached)
          shelves.current[rename.id] = { ...cached, name: rename.name };
        if (draft.buildId === rename.id) {
          setDraft((d) => ({ ...d, name: rename.name }));
          setData(r);
        }
        if (screen === "builds") await loadBuilds();
      } else setData(r);
      setRename(null);
      setNotice("이름을 변경했습니다");
    });
  }
  const activeBranch = data?.branches.find((x) => x.id === draft.branchId);
  const dirty = isDirty(draft) || !!(data && draft.name !== data.build.name);
  const selectedCount = draft.components.length;
  function resolveSlot(c: ComponentCategory) {
    setInspectorOpen(false);
    setMode("builder");
    navigate("studio");
    setTimeout(() => {
      const row = document.getElementById(`row-${c}`);
      row?.scrollIntoView({ behavior: "instant", block: "center" });
      row?.focus();
    }, 0);
  }
  const commands = [
    { label: "Studio 열기", run: () => navigate("studio") },
    { label: "Explore Parts 열기", run: () => navigate("explore") },
    { label: "My Builds 열기", run: () => navigate("builds") },
    { label: "Guide 열기", run: () => navigate("guide") },
    { label: "새 견적 만들기", run: newBuild },
    { label: "현재 초안 JSON 내보내기", run: exportDraft },
    { label: "설정 열기", run: () => setSettings(true) },
  ];
  return (
    <>
      <a
        className="skip"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault();
          focusMain.current?.focus();
        }}
      >
        작업 공간으로 이동
      </a>
      <header className="global-header">
        <button
          className="brand"
          onClick={() => navigate("home")}
          aria-label="Simbly 홈"
        >
          <span className="brand-symbol">
            <i />
            <i />
            <i />
          </span>
          Simbly<span className="brand-period">.</span>
        </button>
        <nav aria-label="주 메뉴">
          {(
            [
              ["studio", "Studio"],
              ["explore", "Explore"],
              ["builds", "My Builds"],
              ["guide", "Guide"],
            ] as const
          ).map(([s, label]) => (
            <button
              key={s}
              disabled={busy}
              className={screen === s ? "active" : ""}
              aria-current={screen === s ? "page" : undefined}
              onClick={() => navigate(s)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="header-tools">
          <span className="local-label">LOCAL WORKSPACE</span>
          <button
            className="command-trigger"
            title="명령 메뉴 · ⌘/Ctrl K"
            aria-label="명령 메뉴"
            onClick={() => setCommand(true)}
          >
            <Icon name="search" />
            <kbd>⌘ K</kbd>
          </button>
          <button
            className="icon-button"
            aria-label="설정"
            onClick={() => setSettings(true)}
          >
            <Icon name="sliders" />
          </button>
          <button
            className="icon-button"
            aria-label={theme === "light" ? "다크 모드" : "라이트 모드"}
            onClick={() => {
              const t = theme === "light" ? "dark" : "light";
              setTheme(t);
              document.documentElement.dataset.theme = t;
              try {
                localStorage.setItem("simbly-theme", t);
              } catch {
                /* Session theme is still applied. */
              }
            }}
          >
            <Icon name={theme === "light" ? "moon" : "sun"} />
          </button>
          <button
            className="avatar"
            aria-label="계정과 공유"
            onClick={() => setAccountOpen(true)}
          >
            G
          </button>
        </div>
      </header>
      <div className="dataset">
        <span>
          <b>{realCatalog ? "REAL DATA · UNVERIFIED" : "FIXTURE DATA"}</b>{" "}
          {realCatalog
            ? "출처가 있는 실제 부품 · 사양 미검증 · 가격 직접 입력"
            : "자체 제작한 가상 부품·가격 · 실제 구매 정보 아님"}
        </span>
        <span>
          <label>
            카탈로그{" "}
            <select
              aria-label="카탈로그 선택"
              value={catalogVersion}
              disabled={busy}
              onChange={(e) => {
                const version = e.target.value;
                newBuild();
                setCatalogVersion(version);
              }}
            >
              {fixtureAvailable && (
                <option value="fixture-1.0.0">개발 Fixture</option>
              )}
              {realVersion && (
                <option value={realVersion}>
                  실제 부품 · 출처 검토됨 / 사양 미검증
                </option>
              )}
            </select>
          </label>{" "}
          <span className="dataset-divider">/</span> 개발 환경
        </span>
      </div>
      {!online && (
        <div className="offline-banner" role="alert">
          네트워크 연결이 끊겼습니다. 현재 초안은 이 기기에 보관됩니다. 서버
          저장은 연결 후 다시 시도하세요.
        </div>
      )}
      <div className={`app-shell ${screen === "studio" ? "studio-shell" : ""}`}>
        {screen === "studio" && (
          <aside className={`workspace-nav ${navOpen ? "mobile-open" : ""}`}>
            <div className="eyebrow">WORKSPACE</div>
            {[
              { id: "builder", label: "Builder", icon: "grid" },
              {
                id: "simulation",
                label: "Simulation",
                icon: "chip",
              },
              { id: "compare", label: "What-if · 비교", icon: "branch" },
              {
                id: "optimize",
                label: "Optimize",
                icon: "sliders",
              },
              {
                id: "assembly",
                label: "Assembly",
                icon: "chip",
              },
            ].map((m) => (
              <button
                key={m.id}
                disabled={busy}
                aria-current={mode === m.id ? "page" : undefined}
                className={mode === m.id ? "active" : ""}
                onClick={() => {
                  setMode(m.id);
                  setNavOpen(false);
                }}
              >
                <Icon name={m.icon} />
                <span>{m.label}</span>
              </button>
            ))}
            <div className="nav-divider" />
            <div className="eyebrow">VERSION CONTROL</div>
            <button
              disabled={busy}
              className={mode === "history" ? "active" : ""}
              onClick={() => {
                setMode("history");
                setNavOpen(false);
              }}
            >
              <Icon name="clock" />
              Revision 이력
            </button>
            <div className="nav-bottom">
              <div className="workspace-emblem">
                <Icon name="branch" />
                <span>{activeBranch?.name || "새 Draft"}</span>
              </div>
              <p>
                원본을 보존하며
                <br />
                다른 구성을 실험하세요.
              </p>
              <button
                className="full"
                disabled={!ready || busy}
                onClick={newBuild}
              >
                <Icon name="plus" />새 견적
              </button>
              <small>브라우저 초안 · 계정과 공유는 상단에서</small>
            </div>
          </aside>
        )}
        <main
          id="workspace"
          tabIndex={-1}
          ref={focusMain}
          className={
            screen === "home"
              ? "landing"
              : screen === "studio"
                ? "studio-main"
                : "full-main"
          }
        >
          {screen === "home" && (
            <>
              <section className="landing-hero">
                <div className="eyebrow">
                  <span className="tiny-line" /> DIY PC DESIGN WORKSPACE
                </div>
                <h1>
                  Build your PC.
                  <br />
                  <span>Before you buy it.</span>
                </h1>
                <p>
                  부품을 고르고, 제약을 확인하고, 대안을 실험하세요.
                  <br />
                  구매 전 PC 구성을 설계하는 하나의 작업 공간.
                </p>
                <div className="hero-actions">
                  <button
                    className="primary"
                    disabled={!ready}
                    onClick={() => navigate("studio")}
                  >
                    <Icon name="plus" />
                    Start Building
                  </button>
                  <button onClick={() => navigate("explore")}>
                    Explore Parts
                  </button>
                </div>
                <small>
                  개발 환경 · 실제 데이터는 출처와 지원 범위를 확인하세요.
                </small>
              </section>
              <section
                className="studio-preview"
                aria-label="제품 인터페이스 프리뷰"
              >
                <div className="preview-bar">
                  <div>
                    <span className="mini-brand">Simbly.</span>
                    <span>Build Studio</span>
                  </div>
                  <span className="tag">
                    카탈로그 프리뷰 · 데이터 구분 확인
                  </span>
                </div>
                <div className="preview-body">
                  <div className="preview-side">
                    <Icon name="grid" />
                    <b>Builder</b>
                    <Icon name="branch" />
                    <span>What-if</span>
                    <Icon name="clock" />
                    <span>History</span>
                  </div>
                  <div className="preview-table">
                    <div className="section-heading">
                      <div>
                        <div className="eyebrow">YOUR NEXT BUILD</div>
                        <h2>{draft.name}</h2>
                      </div>
                      <span className="mono">{selectedCount}/8 selected</span>
                    </div>
                    {catalogError ? (
                      <ErrorBox retry={loadCatalog}>{catalogError}</ErrorBox>
                    ) : (
                      CATEGORIES.slice(0, 4).map((c) => {
                        const current = draft.components.find(
                          (x) => x.slotKey === c,
                        );
                        const item = catalog.find(
                          (x) => x.id === current?.componentVersionId,
                        );
                        return (
                          <div className="preview-row" key={c}>
                            <span>{c}</span>
                            <span>
                              {item?.sku.displayName ||
                                `${labels[c]}를 선택하세요`}
                            </span>
                            <button
                              aria-label={`${c} 구성 시작`}
                              onClick={() => {
                                navigate("studio");
                                setSelector(c);
                              }}
                            >
                              <Icon name="plus" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="preview-inspector">
                    <div className="eyebrow">BUILD INSPECTOR</div>
                    <h2>
                      {evaluation ? money(evaluation.price.knownSubtotal) : "—"}
                    </h2>
                    <small>
                      {realCatalog
                        ? "현재 구성의 입력 가격 부분합"
                        : "현재 구성의 가상 부분합"}
                    </small>
                    <div className="nav-divider" />
                    <p>Compatibility</p>
                    {evaluation ? (
                      <Status
                        status={evaluation.compatibility.aggregateStatus}
                      />
                    ) : (
                      <span>검사 준비 중</span>
                    )}
                    <p className="hint">
                      검사 근거와 미확인 사양을
                      <br />
                      함께 확인하세요.
                    </p>
                  </div>
                </div>
              </section>
              <section className="workflow-section">
                <div>
                  <div className="eyebrow">A WORKSPACE FOR DECISIONS</div>
                  <h2>
                    하나의 구성에서,
                    <br />더 나은 선택까지.
                  </h2>
                  <p>선택한 부품과 변경 이력을 같은 흐름에서 관리하세요.</p>
                </div>
                <div className="workflow-list">
                  <article>
                    <Icon name="grid" />
                    <div>
                      <h3>구성하고 검증하기</h3>
                      <p>
                        사양과 예산을 확인하며 PC를 구성합니다. 소켓부터 물리적
                        크기까지, 규칙별 근거를 살펴보세요.
                      </p>
                    </div>
                  </article>
                  <article>
                    <Icon name="branch" />
                    <div>
                      <h3>원본을 남기고 실험하기</h3>
                      <p>
                        저장된 Revision에서 Branch를 만드세요. 다른 부품을
                        선택해도 원본은 그대로 보존됩니다.
                      </p>
                    </div>
                  </article>
                  <article>
                    <Icon name="compare" />
                    <div>
                      <h3>변경의 차이 확인하기</h3>
                      <p>
                        어떤 부품이 바뀌었는지, 비용과 호환성 상태가 어떻게
                        달라졌는지 나란히 비교합니다.
                      </p>
                    </div>
                  </article>
                </div>
              </section>
              <section className="method-note">
                <Icon name="info" />
                <div>
                  <h3>분석의 범위를 분명하게.</h3>
                  <p>
                    호환 검사는 표시된 초기 규칙 범위에 한정합니다. 자료가
                    없으면 미확인으로 남기고, 지원하지 않는 성능 예측은 표시하지
                    않습니다.
                  </p>
                  <button
                    className="text-button"
                    onClick={() => navigate("guide")}
                  >
                    분석 방법과 데이터 출처
                  </button>
                </div>
              </section>
              <footer>
                <span className="brand-text">Simbly.</span>
                <span>Build virtually. Buy confidently.</span>
                <button
                  className="text-button"
                  onClick={() => navigate("guide")}
                >
                  지원 범위 · 데이터 안내
                </button>
              </footer>
            </>
          )}
          {(error || storageError) && screen !== "home" && (
            <ErrorBox>
              {error || storageError}
              {error && (
                <p>
                  현재 초안을 유지했습니다. 작업을 다시 시도하거나 JSON으로
                  보관하세요.
                </p>
              )}
              {error.includes("HEAD_CONFLICT") && (
                <div className="button-row">
                  <button onClick={() => void save(true)}>
                    초안을 별도 견적으로 저장
                  </button>
                  <button
                    onClick={() =>
                      void task(async () => {
                        await refresh(draft.buildId);
                        setMode("history");
                        setNotice(
                          "최신 이력을 확인했습니다. 충돌한 초안은 유지됩니다.",
                        );
                      })
                    }
                  >
                    최신 이력 확인
                  </button>
                </div>
              )}
              <button
                className="text-button"
                onClick={() => {
                  setError("");
                  setStorageError("");
                }}
              >
                알림 닫기
              </button>
            </ErrorBox>
          )}
          {screen === "studio" && (
            <>
              <div className="mobile-workspace-tools">
                <button
                  onClick={() => setNavOpen((v) => !v)}
                  aria-expanded={navOpen}
                >
                  <Icon name="menu" />
                  작업 모드
                </button>
                <button onClick={() => setInspectorOpen(true)}>
                  <Icon name="sliders" />
                  Inspector
                </button>
              </div>
              <div className="workspace-topline">
                <span>
                  Workspace <span className="muted">/</span>{" "}
                  {mode === "builder"
                    ? "Component Builder"
                    : mode === "optimize"
                      ? "Constraint Optimizer"
                      : mode === "compare"
                        ? "What-if Lab"
                        : mode === "simulation"
                          ? "Performance Simulation"
                          : mode === "assembly"
                            ? "Virtual Assembly"
                            : "Revision History"}
                </span>
                <span className={`save-indicator ${dirty ? "unsaved" : ""}`}>
                  {dirty ? "○ 저장되지 않은 변경" : "✓ 모든 변경 저장됨"}
                </span>
              </div>
              <div className="build-heading">
                <div>
                  <div className="eyebrow">BUILD STUDIO</div>
                  <input
                    className="build-name"
                    aria-label="견적 이름"
                    maxLength={80}
                    value={draft.name}
                    disabled={busy || !ready}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, name: e.target.value }))
                    }
                  />
                  <div className="build-context">
                    <span className="mono">
                      {draft.buildId
                        ? `Revision ${shortId(draft.expectedHead)}`
                        : "NEW DRAFT"}
                    </span>
                    <span>·</span>
                    <Icon name="branch" />
                    <span>{activeBranch?.name || "main · 저장 전"}</span>
                  </div>
                </div>
                <div className="build-actions">
                  <button
                    title="현재 초안 JSON 내보내기"
                    aria-label="JSON 내보내기"
                    onClick={exportDraft}
                  >
                    <Icon name="download" />
                  </button>
                  <button
                    id="save-build"
                    className="primary"
                    disabled={busy || !ready || !draft.name.trim()}
                    onClick={() => void save()}
                  >
                    <Icon name="save" />
                    {busy
                      ? "처리 중…"
                      : draft.buildId
                        ? "Revision 저장"
                        : "견적 저장"}
                  </button>
                </div>
              </div>
              <div className="build-controls">
                <label>
                  Use case
                  <select
                    aria-label="용도"
                    value={draft.preferences.useCase}
                    disabled={busy}
                    onChange={(e) => setPreference("useCase", e.target.value)}
                  >
                    <option value="General">일반 작업</option>
                    <option value="Gaming">게임</option>
                    <option value="Creative">콘텐츠 제작</option>
                    <option value="Development">개발</option>
                  </select>
                </label>
                <label>
                  Budget · KRW
                  <input
                    aria-label="예산"
                    placeholder="미설정"
                    inputMode="numeric"
                    value={draft.preferences.budget}
                    disabled={busy}
                    onChange={(e) => {
                      if (/^$|^[1-9]\d{0,29}$/.test(e.target.value))
                        setPreference("budget", e.target.value);
                    }}
                  />
                </label>
                {data && (
                  <label>
                    Active branch
                    <select
                      aria-label="작업 Branch"
                      value={draft.branchId}
                      disabled={busy}
                      onChange={(e) => void switchBranch(e.target.value)}
                    >
                      {data.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  className="text-button reset-button"
                  disabled={busy}
                  onClick={resetDraft}
                >
                  Draft 초기화
                </button>
              </div>
              {catalogError && (
                <ErrorBox retry={loadCatalog}>{catalogError}</ErrorBox>
              )}
              {mode === "assembly" && (
                <Suspense fallback={<p>조립 환경 준비 중…</p>}>
                  <Assembly draft={draft} catalog={catalog} />
                </Suspense>
              )}
              {mode === "simulation" && (
                <PerformancePanel evaluation={evaluation} />
              )}
              {mode === "optimize" && (
                <Optimizer
                  draft={draft}
                  catalog={catalog}
                  performanceAvailable={draft.components.some(
                    (x) =>
                      x.slotKey === "CPU" &&
                      performanceHardwareIds.includes(x.componentVersionId),
                  )}
                  busy={busy}
                  onBudget={(v) => setPreference("budget", v)}
                  onSave={saveOptimized}
                />
              )}
              {mode === "builder" && (
                <>
                  {realCatalog && (
                    <UserCooler
                      onAdd={(id, category) => {
                        loadCatalog();
                        setDraft((d) => ({
                          ...d,
                          components: [
                            ...d.components.filter(
                              (x) => x.slotKey !== category,
                            ),
                            {
                              slotKey: category,
                              componentVersionId: id,
                              quantity: 1,
                            },
                          ],
                        }));
                      }}
                    />
                  )}
                  <div className="section-heading component-heading">
                    <h2>
                      Components <span>{selectedCount} / 8</span>
                    </h2>
                    <span className="hint">8개 필수 카테고리</span>
                  </div>
                  <div className="component-table" aria-label="구성 부품 목록">
                    <div className="component-table-head">
                      <span>COMPONENT</span>
                      <span>SELECTED PART / SPECIFICATIONS</span>
                      <span>EST. PRICE</span>
                      <span>ACTIONS</span>
                    </div>
                    {CATEGORIES.map((c) => {
                      const selection = draft.components.find(
                        (x) => x.slotKey === c,
                      );
                      const item = catalog.find(
                        (x) => x.id === selection?.componentVersionId,
                      );
                      const locked = draft.preferences.locked.includes(c);
                      const results = evaluation?.compatibility.results.filter(
                        (r) =>
                          r.ruleId !== "COMP-REQUIRED" &&
                          r.relatedInstallationIds.includes(`slot-${c}`),
                      );
                      const status =
                        [
                          "Incompatible",
                          "Warning",
                          "Unknown",
                          "Compatible",
                        ].find((s) => results?.some((r) => r.status === s)) ||
                        "Unknown";
                      return (
                        <article
                          className={`component-row ${selection ? "has-part" : ""} ${locked ? "locked" : ""}`}
                          data-testid={`row-${c}`}
                          id={`row-${c}`}
                          tabIndex={-1}
                          key={c}
                        >
                          <div className="component-category">
                            <span className="component-icon">
                              <Icon name="chip" />
                            </span>
                            <div>
                              <b>{c}</b>
                              <small>{labels[c]}</small>
                            </div>
                          </div>
                          <div className="component-selection">
                            {selection ? (
                              <>
                                <button
                                  className="product-name"
                                  disabled={!item}
                                  onClick={() => setDetail(item!)}
                                >
                                  {item?.sku.displayName ||
                                    selection.componentVersionId}
                                </button>
                                <small>{item?.sku.manufacturer}</small>
                                <p>
                                  {item
                                    ? summary(item)
                                    : "카탈로그를 불러오는 중…"}
                                </p>
                                <div className="row-status">
                                  {evaluation ? (
                                    <Status status={status} compact />
                                  ) : (
                                    <span className="muted">검사 중…</span>
                                  )}
                                  {locked && (
                                    <span className="locked-label">
                                      <Icon name="lock" size={13} />
                                      잠김
                                    </span>
                                  )}
                                </div>
                                {(c === "Memory" || c === "Storage") && (
                                  <label className="quantity">
                                    수량
                                    <input
                                      aria-label={`${c} 수량`}
                                      type="number"
                                      min={1}
                                      max={1000}
                                      value={selection.quantity}
                                      disabled={locked || busy}
                                      onChange={(e) => {
                                        const n = Number(e.target.value);
                                        if (
                                          Number.isInteger(n) &&
                                          n >= 1 &&
                                          n <= 1000
                                        )
                                          setDraft((d) => ({
                                            ...d,
                                            components: d.components.map((x) =>
                                              x.slotKey === c
                                                ? { ...x, quantity: n }
                                                : x,
                                            ),
                                          }));
                                      }}
                                    />
                                  </label>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="empty-part">미선택</span>
                                <p>{labels[c]}를 추가해 구성을 시작하세요.</p>
                              </>
                            )}
                          </div>
                          <div className="component-price">
                            {realCatalog && selection ? (
                              <PriceEditor
                                selection={selection}
                                disabled={busy || locked}
                                onChange={(updated) =>
                                  setDraft((d) => ({
                                    ...d,
                                    priceBook: [
                                      ...(d.priceBook ?? []).filter(
                                        (x) =>
                                          x.componentVersionId !==
                                          updated.componentVersionId,
                                      ),
                                      updated,
                                    ],
                                    components: d.components.map((x) =>
                                      x.slotKey === c ? updated : x,
                                    ),
                                  }))
                                }
                              />
                            ) : selection ? (
                              item?.price ? (
                                money(
                                  (
                                    BigInt(item.price.amountMinor) *
                                    BigInt(selection.quantity)
                                  ).toString(),
                                )
                              ) : (
                                "미확인"
                              )
                            ) : (
                              "—"
                            )}
                          </div>
                          <div className="row-actions">
                            <button
                              aria-label={`${c} ${selection ? "교체" : "추가"}`}
                              disabled={busy || !ready || locked}
                              onClick={() => setSelector(c)}
                            >
                              {selection ? (
                                "교체"
                              ) : (
                                <>
                                  <Icon name="plus" size={14} />
                                  추가
                                </>
                              )}
                            </button>
                            {selection && (
                              <>
                                <button
                                  className="icon-button"
                                  title={locked ? "잠금 해제" : "부품 잠금"}
                                  aria-label={`${c} ${locked ? "잠금 해제" : "잠금"}`}
                                  aria-pressed={locked}
                                  disabled={busy}
                                  onClick={() =>
                                    setPreference(
                                      "locked",
                                      locked
                                        ? draft.preferences.locked.filter(
                                            (x) => x !== c,
                                          )
                                        : [...draft.preferences.locked, c],
                                    )
                                  }
                                >
                                  <Icon
                                    name={locked ? "lock" : "unlock"}
                                    size={16}
                                  />
                                </button>
                                <button
                                  className="icon-button"
                                  title="부품 제거"
                                  aria-label={`${c} 제거`}
                                  disabled={locked || busy}
                                  onClick={() => {
                                    setDraft((d) => ({
                                      ...d,
                                      components: d.components.filter(
                                        (x) => x.slotKey !== c,
                                      ),
                                    }));
                                    setNotice(
                                      `${c} 제거 · 저장되지 않은 변경 사항`,
                                    );
                                  }}
                                >
                                  <Icon name="close" size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <div className="optional-note">
                    <Icon name="plus" />
                    <span>Optional components</span>
                    <span className="hint">팬 · 액세서리 카탈로그 미지원</span>
                  </div>
                  <div className="workspace-bottom">
                    <span>
                      <Icon name="info" />
                      {realCatalog
                        ? "실제 부품의 원본 사양입니다. 누락·미검증 상태를 확인하세요."
                        : "규격은 가상 Fixture 사양입니다."}
                    </span>
                    <button
                      disabled={!draft.buildId}
                      onClick={() => setMode("compare")}
                    >
                      <Icon name="branch" />
                      실험 Branch 만들기
                    </button>
                  </div>
                </>
              )}
              {mode === "compare" && (
                <section className="version-panel">
                  <div className="section-heading">
                    <div>
                      <div className="eyebrow">
                        EXPERIMENT WITHOUT LOSING THE ORIGINAL
                      </div>
                      <h2>What-if Lab</h2>
                    </div>
                    <Icon name="branch" size={26} />
                  </div>
                  {!data ? (
                    <Empty
                      title="먼저 원본 구성을 저장하세요."
                      action={
                        <button className="primary" onClick={() => void save()}>
                          견적 저장
                        </button>
                      }
                    >
                      저장된 Revision을 기준으로 원본과 독립적인 Branch를
                      만듭니다.
                    </Empty>
                  ) : (
                    <>
                      <div className="branch-create">
                        <h3>새 실험 Branch</h3>
                        <p>
                          선택한 저장 Revision의 부품을 이어받습니다. 현재
                          초안은 원래 Branch에 보관됩니다.
                        </p>
                        <div className="form-row">
                          <label>
                            기준 Revision
                            <select
                              aria-label="분기 기준 Revision"
                              value={forkBase || draft.expectedHead}
                              onChange={(e) => setForkBase(e.target.value)}
                            >
                              {data.revisions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {shortId(r.id)} · {r.message}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Branch 이름
                            <input
                              aria-label="Branch 이름"
                              value={branchName}
                              maxLength={80}
                              onChange={(e) => setBranchName(e.target.value)}
                            />
                          </label>
                          <button
                            className="primary"
                            disabled={busy || !branchName.trim()}
                            onClick={() => void fork()}
                          >
                            <Icon name="branch" />
                            Branch 생성
                          </button>
                        </div>
                      </div>
                      <div className="branch-list">
                        <h3>Branches</h3>
                        {data.branches.map((b) => (
                          <div className="branch-row" key={b.id}>
                            <Icon name="branch" />
                            <div>
                              <b>{b.name}</b>
                              <small>
                                base {shortId(b.baseRevisionId)} · head{" "}
                                {shortId(b.headRevisionId)}
                              </small>
                            </div>
                            <button
                              disabled={busy || b.id === draft.branchId}
                              onClick={() => void switchBranch(b.id)}
                            >
                              {b.id === draft.branchId ? "현재 Branch" : "전환"}
                            </button>
                            {b.name !== "main" && (
                              <>
                                <button
                                  aria-label={`${b.name} 이름 변경`}
                                  disabled={busy}
                                  onClick={() =>
                                    setRename({
                                      kind: "branch",
                                      id: b.id,
                                      name: b.name,
                                    })
                                  }
                                >
                                  이름
                                </button>
                                <button
                                  disabled={busy || b.id === draft.branchId}
                                  title={
                                    b.id === draft.branchId
                                      ? "다른 Branch로 전환한 뒤 삭제하세요"
                                      : "이력 보존 삭제"
                                  }
                                  aria-label={`${b.name} 삭제`}
                                  onClick={() =>
                                    setConfirm({
                                      title: `“${b.name}” Branch 삭제`,
                                      text: "Branch를 보관 처리합니다. 해당 Branch의 불변 Revision과 다른 Branch는 보존합니다.",
                                      danger: true,
                                      action: () =>
                                        void task(async () => {
                                          await api(
                                            `/builds/${draft.buildId}/branches/${b.id}`,
                                            undefined,
                                            undefined,
                                            undefined,
                                            "DELETE",
                                          );
                                          setDraft((d) => {
                                            const drafts = { ...d.drafts };
                                            delete drafts[b.id];
                                            return { ...d, drafts };
                                          });
                                          await refresh(draft.buildId);
                                          setNotice(
                                            "Branch 보관 완료 · Revision 보존",
                                          );
                                        }),
                                    })
                                  }
                                >
                                  <Icon name="trash" size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="compare-form">
                        <h3>Compare revisions</h3>
                        <div className="form-row">
                          <label>
                            원본 Revision
                            <select
                              aria-label="원본 Revision"
                              value={base}
                              onChange={(e) => setBase(e.target.value)}
                            >
                              <option value="">선택하세요</option>
                              {data.revisions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {shortId(r.id)} ·{" "}
                                  {data.branches.find(
                                    (b) => b.id === r.branchId,
                                  )?.name || "보관 Branch"}{" "}
                                  · {r.message}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            대안 Revision
                            <select
                              aria-label="대안 Revision"
                              value={alternative}
                              onChange={(e) => setAlternative(e.target.value)}
                            >
                              <option value="">선택하세요</option>
                              {data.revisions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {shortId(r.id)} ·{" "}
                                  {data.branches.find(
                                    (b) => b.id === r.branchId,
                                  )?.name || "보관 Branch"}{" "}
                                  · {r.message}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            disabled={
                              !base ||
                              !alternative ||
                              base === alternative ||
                              busy
                            }
                            onClick={() => void compareRevisions()}
                          >
                            변경 사항 비교
                          </button>
                        </div>
                      </div>
                      {comparison && <Comparison {...comparison} />}
                    </>
                  )}
                </section>
              )}
              {mode === "history" && (
                <section className="version-panel">
                  <div className="section-heading">
                    <h2>Revision history</h2>
                    <button
                      disabled={!draft.buildId || busy}
                      onClick={() =>
                        void task(async () => {
                          await refresh(draft.buildId);
                          setNotice(
                            "최신 이력을 확인했습니다. 초안은 보존됩니다.",
                          );
                        })
                      }
                    >
                      이력 새로고침
                    </button>
                  </div>
                  <p className="muted">
                    저장된 Revision은 변경되지 않습니다. 복원은 현재 Branch에
                    새로운 Revision을 만듭니다.
                  </p>
                  {data ? (
                    <ol className="revision-timeline">
                      {[...data.revisions].reverse().map((r) => (
                        <li key={r.id}>
                          <span className="timeline-node" />
                          <div>
                            <div className="eyebrow">
                              {data.branches.find((b) => b.id === r.branchId)
                                ?.name || "보관된 Branch"}{" "}
                              · {shortId(r.id)}
                              {r.id === draft.expectedHead
                                ? " · CURRENT HEAD"
                                : ""}
                            </div>
                            <h3>{r.message}</h3>
                            <small>{date(r.createdAt)} KST</small>
                          </div>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void task(async () => {
                                setViewRevision(
                                  await api<BuildRevision>(
                                    `/builds/${draft.buildId}/revisions/${r.id}`,
                                  ),
                                );
                              })
                            }
                          >
                            Revision 보기
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <Empty title="아직 저장된 Revision이 없습니다.">
                      견적을 저장하면 실제 변경 이력이 여기에 표시됩니다.
                    </Empty>
                  )}
                </section>
              )}
            </>
          )}
          {screen === "explore" && (
            <>
              {catalogError && (
                <ErrorBox retry={loadCatalog}>{catalogError}</ErrorBox>
              )}
              <PartsBrowser
                category={exploreCategory}
                onCategory={setExploreCategory}
                catalog={catalog}
                components={draft.components}
                locked={draft.preferences.locked}
                onSelect={choose}
                explore
              />
            </>
          )}
          {screen === "builds" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">LOCAL WORKSPACE · DATABASE</div>
                  <h1>My Builds</h1>
                  <p>저장한 구성과 모든 실험 이력을 관리하세요.</p>
                </div>
                <div className="button-row">
                  <button disabled={busy} onClick={() => void task(loadBuilds)}>
                    새로고침
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !ready}
                    onClick={newBuild}
                  >
                    <Icon name="plus" />
                    Create Build
                  </button>
                </div>
              </div>
              {Object.entries(shelves.current)
                .filter(
                  ([, d]) =>
                    !d.buildId &&
                    d.components.length > 0 &&
                    d.localId !== draft.localId,
                )
                .map(([key, d]) => (
                  <div className="source-note" key={key}>
                    <strong>이 기기의 저장 전 초안 · {d.name}</strong>
                    <p>{d.components.length}개 부품 · 서버에 저장되지 않음</p>
                    <button
                      disabled={busy}
                      onClick={() => {
                        shelfCurrent();
                        setDraft(d);
                        navigate("studio");
                        setMode("builder");
                      }}
                    >
                      초안 이어하기
                    </button>
                  </div>
                ))}
              {loadingBuilds ? (
                <Skeleton />
              ) : !builds.length ? (
                <Empty
                  title="첫 번째 구성을 만들어보세요."
                  action={
                    <button className="primary" onClick={newBuild}>
                      새 견적 만들기
                    </button>
                  }
                >
                  저장된 견적이 없습니다. Studio에서 부품을 선택하고 저장하세요.
                </Empty>
              ) : (
                <div className="build-list">
                  {builds.map((b) => (
                    <article className="build-card" key={b.build.id}>
                      <div className="build-card-top">
                        <div className="build-list-icon">
                          <Icon name="chip" size={28} />
                        </div>
                        <div>
                          <button
                            className="build-list-name"
                            onClick={() => void openBuild(b.build.id)}
                            disabled={busy}
                          >
                            {b.build.name}
                          </button>
                          <p>
                            {b.latest.snapshot.installations
                              .map((x) =>
                                x.componentSnapshot.sku.displayName.replace(
                                  " · Fixture",
                                  "",
                                ),
                              )
                              .slice(0, 3)
                              .join(" · ") || "빈 구성"}
                          </p>
                        </div>
                        <strong>
                          {money(b.latest.evaluation.price.knownSubtotal)}
                        </strong>
                      </div>
                      <div className="build-card-meta">
                        <Status
                          status={
                            b.latest.evaluation.compatibility.aggregateStatus
                          }
                        />
                        <span>{b.revisionCount} revisions</span>
                        <span>{b.branchCount} branches</span>
                        <span>{date(b.updatedAt)} KST</span>
                      </div>
                      <div className="build-card-actions">
                        <button
                          disabled={busy}
                          onClick={() => void openBuild(b.build.id)}
                        >
                          열기
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            setRename({
                              kind: "build",
                              id: b.build.id,
                              name: b.build.name,
                            })
                          }
                        >
                          이름 변경
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void duplicate(b)}
                        >
                          복제
                        </button>
                        <button
                          onClick={() =>
                            download(
                              {
                                schemaVersion: "1.0.0",
                                dataClass: realCatalog ? "real" : "fixture",
                                build: b.build,
                                revision: b.latest,
                              },
                              `simbly-${b.build.id}.json`,
                            )
                          }
                        >
                          Export Build
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void task(async () => {
                              const full = await api<BuildData>(
                                `/builds/${b.build.id}`,
                              );
                              download(
                                {
                                  schemaVersion: "1.0.0",
                                  dataClass: realCatalog ? "real" : "fixture",
                                  ...full,
                                  revisions: await Promise.all(
                                    full.revisions.map((r) =>
                                      api<BuildRevision>(
                                        `/builds/${b.build.id}/revisions/${r.id}`,
                                      ),
                                    ),
                                  ),
                                },
                                `simbly-${b.build.id}-history.json`,
                              );
                              setNotice(
                                "전체 Branch·Revision 이력을 내보냈습니다",
                              );
                            })
                          }
                        >
                          전체 이력 내보내기
                        </button>
                        <button
                          className="danger-text"
                          disabled={busy}
                          onClick={() => archiveBuild(b)}
                        >
                          삭제
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {builds.length >= 2 && (
                <section className="version-panel">
                  <h2>Compare builds</h2>
                  <p>
                    각 견적의 마지막 저장 Revision을 비교합니다. 저장되지 않은
                    초안은 포함하지 않습니다.
                  </p>
                  <div className="form-row">
                    <label>
                      원본 견적
                      <select
                        aria-label="원본 견적"
                        value={base}
                        onChange={(e) => setBase(e.target.value)}
                      >
                        <option value="">선택하세요</option>
                        {builds.map((b) => (
                          <option key={b.build.id} value={b.latest.id}>
                            {b.build.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      대안 견적
                      <select
                        aria-label="대안 견적"
                        value={alternative}
                        onChange={(e) => setAlternative(e.target.value)}
                      >
                        <option value="">선택하세요</option>
                        {builds.map((b) => (
                          <option key={b.build.id} value={b.latest.id}>
                            {b.build.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      disabled={
                        !base || !alternative || base === alternative || busy
                      }
                      onClick={() =>
                        void task(async () => {
                          const a = builds.find((b) => b.latest.id === base)!;
                          const b = builds.find(
                            (b) => b.latest.id === alternative,
                          )!;
                          const diff = await api<BuildDiff>(
                            `/comparisons?${new URLSearchParams({ baseBuild: a.build.id, base, alternativeBuild: b.build.id, alternative })}`,
                          );
                          setComparison({
                            diff,
                            before: a.latest,
                            after: b.latest,
                          });
                        })
                      }
                    >
                      견적 비교
                    </button>
                  </div>
                  {comparison && <Comparison {...comparison} />}
                </section>
              )}
            </>
          )}
          {screen === "guide" && <Guide />}
        </main>
        {screen === "studio" && (
          <div className="inspector-container">
            <Inspector
              evaluation={evaluation}
              extended={constraintReport}
              extendedError={constraintError}
              error={evaluationError}
              count={selectedCount}
              preferences={draft.preferences}
              onResolve={resolveSlot}
              onRetry={() => setEvaluationRetry((x) => x + 1)}
            />
          </div>
        )}
      </div>
      <div role="status" className="notification" aria-live="polite">
        <span>{busy ? "처리 중…" : notice}</span>
        <span className="notification-context">
          {screen !== "home"
            ? `${draft.name} · ${activeBranch?.name || "Draft"}`
            : "Build virtually. Buy confidently."}
        </span>
      </div>
      {inspectorOpen && (
        <Modal title="구성 Inspector" onClose={() => setInspectorOpen(false)}>
          <Inspector
            evaluation={evaluation}
            extended={constraintReport}
            extendedError={constraintError}
            error={evaluationError}
            count={selectedCount}
            preferences={draft.preferences}
            onResolve={resolveSlot}
            onRetry={() => setEvaluationRetry((x) => x + 1)}
          />
        </Modal>
      )}
      {selector && (
        <Modal
          title={`${selector} 선택`}
          onClose={() => setSelector(null)}
          wide
        >
          <PartsBrowser
            category={selector}
            onCategory={setSelector}
            catalog={catalog}
            components={draft.components}
            locked={draft.preferences.locked}
            onSelect={choose}
          />
        </Modal>
      )}
      {detail && (
        <Modal title="부품 상세" onClose={() => setDetail(null)} wide>
          <PartDetail
            item={detail}
            onClose={() => setDetail(null)}
            onSelect={() => {
              choose(detail);
              setDetail(null);
            }}
            disabled={
              busy || draft.preferences.locked.includes(detail.sku.category)
            }
          />
        </Modal>
      )}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <p>{confirm.text}</p>
          <div className="dialog-actions">
            <button onClick={() => setConfirm(null)}>취소</button>
            <button
              className={confirm.danger ? "danger" : "primary"}
              onClick={() => {
                const action = confirm.action;
                setConfirm(null);
                action();
              }}
            >
              확인
            </button>
          </div>
        </Modal>
      )}
      {rename && (
        <Modal
          title={
            rename.kind === "build" ? "견적 이름 변경" : "Branch 이름 변경"
          }
          onClose={() => setRename(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void applyRename();
            }}
          >
            <label>
              새 이름
              <input
                autoFocus
                aria-label="새 이름"
                maxLength={80}
                value={rename.name}
                onChange={(e) => setRename({ ...rename, name: e.target.value })}
              />
            </label>
            <div className="dialog-actions">
              <button type="button" onClick={() => setRename(null)}>
                취소
              </button>
              <button
                className="primary"
                disabled={busy || !rename.name.trim()}
              >
                이름 변경 저장
              </button>
            </div>
          </form>
        </Modal>
      )}
      {viewRevision && (
        <Modal
          title={`Revision ${shortId(viewRevision.id)}`}
          onClose={() => setViewRevision(null)}
          wide
        >
          <p>
            {viewRevision.message} · {date(viewRevision.createdAt)} KST
          </p>
          <p>
            Parent:{" "}
            {viewRevision.parentRevisionId ? (
              <button
                disabled={busy}
                onClick={() =>
                  void task(async () =>
                    setViewRevision(
                      await api<BuildRevision>(
                        `/builds/${draft.buildId}/revisions/${viewRevision.parentRevisionId}`,
                      ),
                    ),
                  )
                }
              >
                {shortId(viewRevision.parentRevisionId)} 보기
              </button>
            ) : (
              "최초 Revision"
            )}
          </p>
          <p>
            Branch origin: {shortId(activeBranch?.baseRevisionId || "")}{" "}
            <button
              disabled={!activeBranch || busy}
              onClick={() =>
                void task(async () =>
                  setViewRevision(
                    await api<BuildRevision>(
                      `/builds/${draft.buildId}/revisions/${activeBranch!.baseRevisionId}`,
                    ),
                  ),
                )
              }
            >
              분기 원본 보기
            </button>
          </p>
          <Status
            status={viewRevision.evaluation.compatibility.aggregateStatus}
          />
          <div className="table-wrap">
            <table>
              <caption>저장된 불변 부품 구성</caption>
              <tbody>
                {viewRevision.snapshot.installations.map((i) => (
                  <tr key={i.slotKey}>
                    <th scope="row">{i.slotKey}</th>
                    <td>
                      {i.componentSnapshot.sku.displayName} × {i.quantity}
                    </td>
                    <td>
                      {i.priceSnapshot
                        ? money(
                            (
                              BigInt(i.priceSnapshot.amountMinor) *
                              BigInt(i.quantity)
                            ).toString(),
                          )
                        : "미확인"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dialog-actions">
            <button
              onClick={() =>
                download(
                  viewRevision,
                  `simbly-revision-${viewRevision.id}.json`,
                )
              }
            >
              Revision 내보내기
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                const r = viewRevision;
                setViewRevision(null);
                setConfirm({
                  title: "새 Revision으로 복원",
                  text: `${shortId(r.id)}의 부품 구성을 현재 Branch에 새 Revision으로 저장합니다. 현재의 저장되지 않은 부품 변경은 대체되며, 잠긴 부품과 충돌하면 중단합니다.`,
                  action: () => void restore(r),
                });
              }}
            >
              새 Revision으로 복원
            </button>
          </div>
        </Modal>
      )}
      {accountOpen && (
        <AccountPanel
          onClose={() => setAccountOpen(false)}
          buildId={draft.buildId}
          revisionId={draft.expectedHead}
          onChanged={() => {
            void loadBuilds();
          }}
        />
      )}
      {settings && (
        <Modal title="Workspace settings" onClose={() => setSettings(false)}>
          <fieldset>
            <legend>화면 모드</legend>
            {["light", "dark"].map((t) => (
              <label className="check-label" key={t}>
                <input
                  type="radio"
                  name="theme"
                  checked={theme === t}
                  onChange={() => {
                    setTheme(t);
                    document.documentElement.dataset.theme = t;
                    try {
                      localStorage.setItem("simbly-theme", t);
                    } catch {
                      /* Session preference. */
                    }
                  }}
                />
                {t === "light" ? "라이트" : "다크"}
              </label>
            ))}
          </fieldset>
          <h3>계정과 데이터</h3>
          <p>
            초안은 이 브라우저에 보관됩니다. 계정과 공유에서 로그인 상태, 비회원
            견적 가져오기와 선택한 Revision의 공유를 관리합니다.
          </p>
          <button
            onClick={() => {
              setSettings(false);
              setAccountOpen(true);
            }}
          >
            계정과 공유 열기
          </button>
          <button onClick={exportDraft}>현재 초안 JSON 내보내기</button>
        </Modal>
      )}
      {command && (
        <Modal title="Command menu" onClose={() => setCommand(false)}>
          <div className="search-field">
            <Icon name="search" />
            <input
              autoFocus
              aria-label="명령 검색"
              placeholder="작업 검색…"
              value={commandQuery}
              onChange={(e) => setCommandQuery(e.target.value)}
            />
          </div>
          <div className="command-list">
            {commands
              .filter((c) =>
                c.label.toLowerCase().includes(commandQuery.toLowerCase()),
              )
              .map((c) => (
                <button
                  key={c.label}
                  disabled={busy}
                  onClick={() => {
                    setCommand(false);
                    c.run();
                  }}
                >
                  {c.label}
                </button>
              ))}
          </div>
          <small>Tab으로 선택 · Enter로 실행 · Escape로 닫기</small>
        </Modal>
      )}
    </>
  );
}
function Guide() {
  return (
    <article className="guide">
      <div className="eyebrow">METHODS & DATA</div>
      <h1>구성을 이해하는 가이드.</h1>
      <p className="lead">무엇을 검사했는지, 무엇을 아직 알 수 없는지.</p>
      <section>
        <h2>시작하기</h2>
        <ol>
          <li>
            Studio에서 부품을 검색하고 선택합니다. 예산은 가상 가격을 기준으로
            확인합니다.
          </li>
          <li>
            Inspector의 오류·주의·미확인 항목을 펼쳐 실제 규격과 근거를
            확인합니다.
          </li>
          <li>
            견적을 저장하면 불변 Revision이 생성됩니다. 변경할 때마다 새
            Revision을 저장하세요.
          </li>
          <li>
            What-if에서 저장된 Revision을 기준으로 Branch를 만들고, 대안 부품을
            선택해 원본과 비교합니다.
          </li>
        </ol>
      </section>
      <section>
        <h2>검사 상태 읽기</h2>
        {[
          "Compatible",
          "Incompatible",
          "Warning",
          "Unknown",
          "NotApplicable",
          "Incomplete",
        ].map((s) => (
          <p key={s}>
            <Status status={s} />{" "}
            {
              (
                {
                  Compatible:
                    "표시된 초기 규칙을 충족합니다. 실제 PC 전체 호환 보장은 아닙니다.",
                  Incompatible:
                    "현재 규격이 검사 조건을 위반합니다. 관련 부품을 확인하세요.",
                  Warning:
                    "추가 검토가 필요합니다. PSU 권고 비교는 실제 소비전력 예측이 아닙니다.",
                  Unknown:
                    "부품 또는 사양이 없어 결론을 내릴 수 없습니다. 통과로 해석하지 마세요.",
                  NotApplicable: "해당 규칙의 적용 대상이 아닙니다.",
                  Incomplete: "필수 카테고리 선택이 끝나지 않았습니다.",
                } as Record<string, string>
              )[s]
            }
          </p>
        ))}
      </section>
      <section>
        <h2>지원하는 검사</h2>
        <ul>
          {Object.entries(ruleNames).map(([id, name]) => (
            <li key={id}>
              <code>{id}</code> {name}
            </li>
          ))}
        </ul>
        <p>
          초기 규칙은 외장 GPU와 CPU 쿨러를 포함한 8개 카테고리를 요구합니다.
          확장 엔진은 BIOS·전원 커넥터·슬롯 공유·라디에이터·PSU 폼팩터의 명시적
          사양을 검사합니다. 현재 제품 Fixture에는 자료가 부족해 미확인입니다.
          정밀 메모리 간섭·케이블 배치는 지원하지 않습니다.
        </p>
      </section>
      <section>
        <h2>Fixture와 출처</h2>
        <p>
          개발 Fixture는 가상 자료이고, 실제 부품 카탈로그는 출처가 있는 미검증
          사양입니다. 부품 상세에서 출처·버전·원본 확인일·누락 사양을
          확인하세요. 직접 입력 가격은 사용자의 구매 계획이며 시장 가격 관측으로
          검증되지 않았습니다.
        </p>
        <p>
          가격 표시는 KRW 정수, 배송 제외입니다. 누락된 가격은 0원으로 대체하지
          않고 확인된 부분합으로 표시합니다. 표시 날짜는 KST입니다.
        </p>
      </section>
      <section>
        <h2>이력과 작업 보관</h2>
        <p>
          초안은 페이지를 이동해도 유지됩니다. 새 견적 또는 다른 견적을 열어도
          해당 견적의 초안은 이 기기에 보관합니다. Branch마다 별도의 초안을
          유지합니다. 잠금은 UI의 교체·제거·수량 변경을 보호하고 저장된 작업
          설정에 포함됩니다.
        </p>
        <p>
          삭제는 보관 처리입니다. 불변 Revision을 지우지 않으며 main 또는 현재
          작업 중인 Branch는 삭제할 수 없습니다. 복원은 현재 Branch의 새
          Revision으로 기록됩니다. 저장 충돌 시 초안을 별도 견적으로 저장할 수
          있습니다.
        </p>
        <p>
          여러 탭의 로컬 초안 동기화는 지원하지 않습니다. 서버 Revision 동시
          저장은 head 검사로 보호합니다.
        </p>
      </section>
      <section>
        <h2>아직 제공하지 않는 분석</h2>
        <p>
          Optimize는 선택한 카탈로그와 입력 가격의 범위에서 탐색합니다. 미확인
          조건을 포함한 후보는 잠정 결과입니다. Simulation과 What-if는 지원
          CPU의 Blender 장면 실측만 분석합니다. 게임 FPS·전체 시스템 성능
          예측·총전력·정밀 3D 조립·실시간 가격은 제공하지 않습니다.
        </p>
      </section>
    </article>
  );
}
