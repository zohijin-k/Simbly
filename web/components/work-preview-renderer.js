import { h } from "../../ui.js";

/** One reusable texture renderer per workspace, with a visible 2D fallback and explicit cleanup. */
export function createWorkRenderer(label) {
  let canvas = h("canvas", { role: "img", "aria-label": label }),
    gl,
    program,
    buffer,
    texture,
    position,
    zoomLocation,
    disposed = false,
    lastSource;
  try {
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw Error("No WebGL context");
    const shader = (type, code) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        throw Error("Shader unavailable");
      }
      return s;
    };
    const vertex = shader(
        gl.VERTEX_SHADER,
        "attribute vec2 p;varying vec2 uv;void main(){uv=(p+1.0)*0.5;gl_Position=vec4(p,0.0,1.0);}",
      ),
      fragment = shader(
        gl.FRAGMENT_SHADER,
        "precision mediump float;varying vec2 uv;uniform sampler2D image;uniform float zoom;void main(){gl_FragColor=texture2D(image,(uv-0.5)/zoom+0.5);}",
      );
    program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error("Program unavailable");
    gl.useProgram(program);
    position = gl.getAttribLocation(program, "p");
    zoomLocation = gl.getUniformLocation(program, "zoom");
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  } catch {
    gl?.deleteTexture(texture);
    gl?.deleteBuffer(buffer);
    gl?.deleteProgram(program);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    gl = null;
    canvas = h("canvas", { role: "img", "aria-label": label });
  }
  canvas.dataset.renderer = gl ? "webgl" : "2d";
  function draw(source, zoom = 1) {
    if (disposed) return;
    lastSource = source;
    canvas.width = source.width;
    canvas.height = source.height;
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      gl.uniform1f(zoomLocation, zoom);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      const ctx = canvas.getContext("2d"),
        w = source.width / zoom,
        ht = source.height / zoom;
      ctx.drawImage(
        source,
        (source.width - w) / 2,
        (source.height - ht) / 2,
        w,
        ht,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    canvas.dataset.renderer = "unavailable";
    canvas.setAttribute(
      "aria-label",
      "미리보기 연결이 끊겼습니다. 작업을 다시 선택하세요.",
    );
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (lastSource && !disposed)
      canvas.setAttribute(
        "aria-label",
        "작업을 다시 선택하면 미리보기를 복원합니다.",
      );
  });
  return {
    canvas,
    draw,
    mode: gl ? "webgl" : "2d",
    destroy() {
      disposed = true;
      gl?.deleteTexture(texture);
      gl?.deleteBuffer(buffer);
      gl?.deleteProgram(program);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      lastSource = null;
    },
  };
}
