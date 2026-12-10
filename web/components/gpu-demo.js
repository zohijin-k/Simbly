// A common camera gesture, replayed by the existing frame engine in every condition.
export function createGpuDemoLog() {
  const events = [{ t: 0, kind: "manual" }];
  let previous = 0;
  for (let i = 1; i <= 48; i++) {
    const yaw = 0.65 * Math.sin((i / 48) * Math.PI * 2);
    events.push({ t: i * 60, kind: "look", dyaw: yaw - previous, dmove: 0 });
    previous = yaw;
  }
  return { events };
}
