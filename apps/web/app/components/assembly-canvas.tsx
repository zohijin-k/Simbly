"use client";
import { useEffect, useRef, useState } from "react";
export type DisplayModel = {
  id: string;
  category: string;
  name: string;
  size: [number, number, number];
  position: [number, number, number];
  fullDimensions: boolean;
  color: string;
};
export default function AssemblyCanvas({
  models,
  hidden,
  selected,
  exploded,
  onSelect,
  onFallback,
}: {
  models: DisplayModel[];
  hidden: string[];
  selected: string;
  exploded: number;
  onSelect: (id: string) => void;
  onFallback: (value: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    [failed, setFailed] = useState(""),
    [retry, setRetry] = useState(0);
  const update = useRef<(() => void) | null>(null),
    reset = useRef<(() => void) | null>(null);
  const state = useRef({ hidden, selected, exploded });
  state.current = { hidden, selected, exploded };
  useEffect(() => onFallback(Boolean(failed)), [failed, onFallback]);
  useEffect(() => {
    update.current?.();
  }, [hidden, selected, exploded]);
  useEffect(() => {
    if (failed) return;
    let disposed = false,
      cleanup = () => {};
    const node = host.current!;
    node.dataset.ready = "false";
    const start = performance.now();
    void (async () => {
      const T = await import("three"),
        { OrbitControls } =
          await import("three/addons/controls/OrbitControls.js");
      if (disposed) return;
      let renderer: InstanceType<typeof T.WebGLRenderer>;
      try {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("webgl2", {
          antialias: true,
          alpha: true,
        });
        if (!context) {
          setFailed("WebGL을 사용할 수 없어 2D 규격표로 전환했습니다.");
          return;
        }
        renderer = new T.WebGLRenderer({
          canvas,
          context,
          antialias: true,
          alpha: true,
        });
      } catch {
        setFailed("WebGL을 사용할 수 없어 2D 규격표로 전환했습니다.");
        return;
      }
      const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(42, 1, 1, 5000);
      camera.position.set(800, 650, 850);
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setClearColor(0x101c26, 1);
      renderer.domElement.setAttribute("aria-label", "3D 조립 개략도");
      renderer.domElement.setAttribute("role", "img");
      node.replaceChildren(renderer.domElement);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(200, 200, 100);
      controls.minDistance = 120;
      controls.maxDistance = 2400;
      controls.update();
      controls.saveState();
      controls.listenToKeyEvents(renderer.domElement);
      renderer.domElement.tabIndex = 0;
      scene.add(new T.HemisphereLight(0xffffff, 0x2f4056, 3));
      const light = new T.DirectionalLight(0xffffff, 3);
      light.position.set(400, 600, 800);
      scene.add(light);
      const grid = new T.GridHelper(900, 18, 0x395261, 0x233642);
      grid.position.set(200, -3, 100);
      scene.add(grid);
      const groups = new Map<string, InstanceType<typeof T.Group>>(),
        pickable: InstanceType<typeof T.Mesh>[] = [];
      for (const model of models) {
        const group = new T.Group(),
          geo = new T.BoxGeometry(...model.size);
        const mat = new T.MeshStandardMaterial({
          color: model.color,
          transparent: true,
          opacity:
            model.category === "Case"
              ? 0.08
              : model.fullDimensions
                ? 0.85
                : 0.35,
          depthWrite: model.category !== "Case",
          roughness: 0.6,
        });
        const mesh = new T.Mesh(geo, mat);
        mesh.userData.id = model.id;
        const edges = new T.LineSegments(
          new T.EdgesGeometry(geo),
          model.fullDimensions
            ? new T.LineBasicMaterial({ color: model.color })
            : new T.LineDashedMaterial({
                color: model.color,
                dashSize: 6,
                gapSize: 4,
              }),
        );
        if (!model.fullDimensions) edges.computeLineDistances();
        group.add(mesh, edges);
        scene.add(group);
        groups.set(model.id, group);
        if (model.category !== "Case") pickable.push(mesh);
      }
      let frames = 0;
      const draw = () => {
        if (disposed) return;
        renderer.render(scene, camera);
        node.dataset.frames = String(++frames);
      };
      update.current = () => {
        for (const [index, m] of models.entries()) {
          const group = groups.get(m.id)!;
          const spread = state.current.exploded;
          group.position.set(
            m.position[0],
            m.position[1] +
              (m.category === "Case" ? 0 : spread * (index + 1) * 0.35),
            m.position[2] +
              (m.category === "Case" ? 0 : spread * (index + 1) * 0.5),
          );
          group.visible = !state.current.hidden.includes(m.id);
          const mesh = group.children[0] as InstanceType<typeof T.Mesh>,
            mat = mesh.material as InstanceType<typeof T.MeshStandardMaterial>;
          mat.emissive.set(
            m.id === state.current.selected ? 0x32705a : 0x000000,
          );
          const line = group.children[1] as InstanceType<typeof T.LineSegments>;
          (line.material as InstanceType<typeof T.LineBasicMaterial>).color.set(
            m.id === state.current.selected ? 0xffffff : m.color,
          );
        }
        draw();
      };
      reset.current = () => {
        controls.reset();
        draw();
      };
      const resize = () => {
        const w = node.clientWidth,
          h = Math.max(node.clientHeight, 320);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        draw();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(node);
      controls.addEventListener("change", draw);
      const ray = new T.Raycaster(),
        pointer = new T.Vector2();
      let down = [0, 0];
      const pointerDown = (e: PointerEvent) => {
        down = [e.clientX, e.clientY];
      };
      const pointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          (-(e.clientY - r.top) / r.height) * 2 + 1,
        );
        ray.setFromCamera(pointer, camera);
        const hit = ray
          .intersectObjects(pickable)
          .find((x) => x.object.parent?.visible);
        if (hit) onSelect(hit.object.userData.id);
      };
      const lost = (e: Event) => {
        e.preventDefault();
        setFailed("WebGL context가 중단되어 2D 규격표로 전환했습니다.");
      };
      renderer.domElement.addEventListener("webglcontextlost", lost);
      renderer.domElement.addEventListener("pointerdown", pointerDown);
      renderer.domElement.addEventListener("pointerup", pointerUp);
      update.current();
      resize();
      node.dataset.ready = "true";
      node.dataset.firstFrameMs = String(performance.now() - start);
      cleanup = () => {
        const allocated = { ...renderer.info.memory };
        observer.disconnect();
        controls.removeEventListener("change", draw);
        controls.dispose();
        renderer.domElement.removeEventListener("webglcontextlost", lost);
        renderer.domElement.removeEventListener("pointerdown", pointerDown);
        renderer.domElement.removeEventListener("pointerup", pointerUp);
        scene.traverse((object) => {
          const resource = object as InstanceType<typeof T.Mesh>;
          resource.geometry?.dispose();
          const materials = Array.isArray(resource.material)
            ? resource.material
            : [resource.material];
          for (const mat of materials) mat?.dispose();
        });
        renderer.dispose();
        const remaining = { ...renderer.info.memory };
        renderer.forceContextLoss();
        // React may reuse the host div for its fallback; remove only our canvas.
        renderer.domElement.remove();
        update.current = null;
        reset.current = null;
        window.dispatchEvent(
          new CustomEvent("simbly:assembly-disposed", {
            detail: { allocated, remaining },
          }),
        );
      };
    })().catch(() => {
      if (!disposed)
        setFailed("3D 모듈을 불러오지 못했습니다. 2D 규격표를 이용하세요.");
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [models, onSelect, retry, failed]);
  return (
    <div className="assembly-renderer">
      {failed ? (
        <div className="assembly-fallback" role="status">
          <strong>2D 규격표 사용 중</strong>
          <p>{failed}</p>
          <button
            onClick={() => {
              setFailed("");
              setRetry((x) => x + 1);
            }}
          >
            3D 다시 시도
          </button>
        </div>
      ) : (
        <>
          <div
            ref={host}
            className="assembly-canvas"
            data-testid="assembly-canvas"
          />
          <button
            className="assembly-camera-reset"
            onClick={() => reset.current?.()}
          >
            시점 초기화
          </button>
          <small className="assembly-gestures">
            드래그 회전 · 휠 확대 · 우클릭 이동 · 부품 클릭 선택
          </small>
        </>
      )}
    </div>
  );
}
