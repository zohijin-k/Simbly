/**
 * 화면 갱신 빈도를 정한다: requestAnimationFrame이 넘기는 시각을 정확히 일정한 간격으로 만든다.
 * 실행 환경이 느려 콜백이 늦게 불려도 시각의 간격은 그대로이므로, 화면 갱신 추정이 부하에 흔들리지 않는다.
 * frames를 주면 처음 그만큼의 프레임만 hz로 그리고, 그 뒤에는 thenHz로 그린다(페이지가 바쁜 동안 낮게 읽히는 추정).
 */
export const display = (page, hz, frames = null, thenHz = hz) =>
  page.addInitScript(
    ([hz, frames, thenHz]) => {
      let count = 0;
      const interval = () => 1000 / (frames === null || count < frames ? hz : thenHz);
      // 한 화면 갱신에 예약된 장면과 측정 콜백은 같은 타임스탬프를 받는다.
      const queue = new Map();
      let id = 0, timer, next = 0;
      window.requestAnimationFrame = (callback) => {
        queue.set(++id, callback);
        if (!timer) {
          const delta = interval();
          next = (next || performance.now()) + delta;
          timer = setTimeout(() => {
            timer = null;
            const at = next;
            count++;
            for (const key of [...queue.keys()]) {
              const cb = queue.get(key);
              queue.delete(key);
              cb?.(at);
            }
          }, delta);
        }
        return id;
      };
      window.cancelAnimationFrame = (id) => queue.delete(id);
    },
    [hz, frames, thenHz],
  );
