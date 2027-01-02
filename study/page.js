// In the page from its start: what it asks of the browser, and what it gets. `studyTell()` reads it all.
(() => {
  const at = () => Math.round(performance.now() * 10) / 10;
  const st = { kept: [], said: [], born: [], flat: [], draws: [], clears: [] };
  window.studyState = st;
  const { createElement } = Document.prototype;
  const { getContext } = HTMLCanvasElement.prototype;
  const names = ["webglcontextlost", "webglcontextrestored", "webglcontextcreationerror"];
  const contexts = [];
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (type !== "webgl") {
      const from = at();
      const context = getContext.call(this, type, ...rest);
      if (st.kept.includes(this) && !this.studied) {
        this.studied = context;
        st.flat.push(`${st.kept.indexOf(this)}: ${context ? "given" : "NULL"} ${from}-${at()}`);
      }
      return context;
    }
    if (window.studyNoWebgl) return null;
    const who = this === witness ? "mine" : "gwen";
    for (const name of names)
      this.addEventListener(name, (event) =>
        st.said.push(`${who} ${name} ${event.statusMessage ?? ""} ${at()}`),
      );
    const from = at();
    const context = getContext.call(this, type, ...rest);
    const got = context ? (context.isContextLost() ? "BORN LOST" : "given") : "NULL";
    st.born.push(`${who} ${got} ${from}-${at()}`);
    contexts.push([who, context]);
    return context;
  };
  // WebKit says nothing on a 2D canvas: this one tells.
  const witness = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  witness.width = witness.height = 1;
  witness.addEventListener("webglcontextlost", (event) => event.preventDefault());
  witness.getContext("webgl");
  Document.prototype.createElement = function (...given) {
    const element = createElement.apply(this, given);
    if (element instanceof HTMLCanvasElement) {
      element.made = at();
      st.kept.push(element);
    }
    return element;
  };
  const proto = CanvasRenderingContext2D.prototype;
  const { drawImage, clearRect } = proto;
  const kind = (source) =>
    source instanceof HTMLImageElement
      ? `img ${source.complete ? "complete" : "NOT COMPLETE"} ${source.naturalWidth}x${source.naturalHeight}`
      : `${source.constructor.name} ${source.width}x${source.height}`;
  proto.drawImage = function (source, ...rest) {
    const log = (this.canvas.log ??= { times: 0, first: at(), from: kind(source) });
    log.times += 1;
    log.last = at();
    if (source instanceof HTMLImageElement) st.picture = source;
    return drawImage.call(this, source, ...rest);
  };
  proto.clearRect = function (...given) {
    if (this.canvas.isConnected && st.clears.length < 12) st.clears.push(at());
    return clearRect.apply(this, given);
  };
  const share = (data) => {
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) clear += data[i] === 0;
    return `${Math.round((1000 * clear) / (data.length / 4)) / 10}%`;
  };
  const copyOf = (source, width, height) => {
    const copy = new OffscreenCanvas(width, height).getContext("2d");
    if (!copy) return "no context";
    copy.drawImage(source, 0, 0);
    return share(copy.getImageData(0, 0, width, height).data);
  };
  const inNew = (draw) => {
    const canvas = createElement.call(document, "canvas");
    canvas.width = canvas.height = 64;
    const context = getContext.call(canvas, "2d");
    if (!context) return "no context";
    draw(context);
    return share(context.getImageData(0, 0, 64, 64).data);
  };
  const clearOf = () =>
    st.kept.slice(0, 14).map((c) => (c.width ? copyOf(c, c.width, c.height) : "given back"));
  /** The shares are of clear pixels. `deep`: it also draws, so the page is not the same after it. */
  window.studyTell = async (deep) => {
    const state = {
      now: at(),
      opened: new Date(performance.timeOrigin).toISOString(),
      visible: document.visibilityState,
      errors: window.backdropLab?.errors?.(),
      born: st.born,
      lostNow: contexts.map(([who, context]) => `${who} ${context?.isContextLost()}`),
      said: st.said,
      flat: st.flat,
      frames: st.clears,
      canvases: st.kept
        .slice(0, 14)
        .map((c) => ({ size: `${c.width}x${c.height}`, made: c.made, ...c.log })),
    };
    if (!deep) return state;
    state.clear = clearOf();
    state.direct = st.kept
      .slice(0, 14)
      .map((c) =>
        c.width && c.studied?.getImageData
          ? share(c.studied.getImageData(0, 0, c.width, c.height).data)
          : "-",
      );
    state.newCanvasFilled = inNew((context) => context.fillRect(0, 0, 64, 64));
    if (st.picture) {
      state.samePictureOnNew = inNew((context) => drawImage.call(context, st.picture, 0, 0));
      state.samePictureOffscreen = copyOf(st.picture, 64, 64);
      const again = Object.assign(new Image(), { src: st.picture.src });
      await again.decode().catch((error) => (state.decode = String(error)));
      state.newPictureOnNew = inNew((context) => drawImage.call(context, again, 0, 0));
    }
    const chunk = st.kept.find((c) => c.width === 256 && c.studied);
    if (chunk && st.picture) {
      drawImage.call(chunk.studied, st.picture, 0, 0);
      state.chunkDrawnAgain = share(chunk.studied.getImageData(0, 0, 64, 64).data);
    }
    await new Promise((done) => setTimeout(done, 300));
    state.clearAfterThat = clearOf();
    state.end = at();
    return state;
  };
})();
