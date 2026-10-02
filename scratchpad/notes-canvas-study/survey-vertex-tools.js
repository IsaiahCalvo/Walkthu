(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const toolKinds = new Set(['shape-polygon', 'shape-polyline']);
  let activeInstance = null;

  function installStyles() {
    if (document.getElementById('survey-vertex-tool-styles')) return;
    const style = document.createElement('style');
    style.id = 'survey-vertex-tool-styles';
    style.textContent = `
      .survey-vertex-preview{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:8}
      .survey-vertex-status{position:absolute;z-index:18;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100% - 24px);padding:6px 8px;background:#21252ef2;border:1px solid #404754;border-radius:10px;color:#dadfe8;box-shadow:0 5px 16px #0005;font:500 11px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .survey-vertex-status[hidden]{display:none}
      .survey-vertex-status .vertex-hint{min-width:0;white-space:nowrap}
      .survey-vertex-status button{flex:none;height:32px;min-width:44px;border:0;border-radius:6px;padding:0 8px;background:transparent;color:#dadfe8;font:inherit;cursor:pointer}
      .survey-vertex-status button:hover{background:#2b303b}
      .survey-vertex-status button:focus-visible{outline:2px solid #f08a6c;outline-offset:1px}
      .survey-vertex-status button[data-vertex-done]{background:#f08a6c;color:#171a21;font-weight:600}
      .survey-vertex-status button:disabled{opacity:.45;cursor:default}
      @media(max-width:360px){.survey-vertex-status{gap:4px;font-size:10px}.survey-vertex-status button{padding:0 6px}}
    `;
    document.head.append(style);
  }

  function install(frame, hooks) {
    if (frame._vertexTools) return frame._vertexTools;
    if (!hooks || typeof hooks.worldPoint !== 'function' || typeof hooks.addPlacedBlock !== 'function') {
      throw new Error('SurveyVertexTools requires worldPoint and addPlacedBlock hooks.');
    }
    installStyles();
    const world = frame.querySelector('.world');
    const view = frame.querySelector('.canvas-view');
    let draft = null, press = null, suppressClickUntil = 0, pinchUntil = 0, pinching = false;
    const touches = new Set();
    const cleanups = [];
    const on = (target, type, listener, options) => {
      target.addEventListener(type, listener, options);
      cleanups.push(() => target.removeEventListener(type, listener, options));
    };
    const consume = event => { event.preventDefault(); event.stopImmediatePropagation(); };
    const origin = () => ({ x: Number(frame.dataset.originX || 0), y: Number(frame.dataset.originY || 0) });
    const scale = () => Math.max(.01, Number(frame.dataset.zoomLevel || 100) / 100);
    const toLogical = event => {
      const p = hooks.worldPoint(event), o = origin();
      return { x: p.x - o.x, y: p.y - o.y };
    };
    const toWorld = p => { const o = origin(); return { x: p.x + o.x, y: p.y + o.y }; };
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const wantsPan = event => frame.dataset.pan === 'on' || frame.classList.contains('space-pan') || event.button === 1 || hooks.isPanning?.();
    const isTyping = target => target instanceof Element && !!target.closest('input,textarea,[contenteditable=true]');
    const status = document.createElement('div');
    status.className = 'survey-vertex-status';
    status.hidden = true;
    status.setAttribute('role', 'group');
    status.setAttribute('aria-label', 'Finish shape');
    status.innerHTML = '<span class="vertex-hint" role="status" aria-live="polite"></span><button type="button" data-vertex-cancel title="Cancel shape · Escape">Cancel</button><button type="button" data-vertex-done title="Finish shape · Enter" disabled>Done</button>';
    frame.append(status);
    const hint = status.querySelector('.vertex-hint');
    const done = status.querySelector('[data-vertex-done]');
    const minimum = () => draft?.kind === 'shape-polygon' ? 3 : 2;
    const isArmed = () => toolKinds.has(frame.dataset.activeTool) && frame.dataset.pan !== 'on';
    const closureRadius = pointerType => (pointerType === 'touch' ? 22 : 10) / scale();

    function syncStatus() {
      status.hidden = !draft && !isArmed();
      if (!draft) { done.disabled = true; hint.textContent = 'Tap canvas to start'; }
      positionStatus();
    }

    function positionStatus() {
      if (status.hidden) return;
      const f = frame.getBoundingClientRect(), v = view.getBoundingClientRect();
      status.style.top = Math.max(v.top - f.top + 12, v.bottom - f.top - status.offsetHeight - 12) + 'px';
    }

    function renderPreview() {
      if (!draft) return;
      const points = draft.points.map(toWorld);
      const closes = draft.kind === 'shape-polygon' && draft.points.length >= 3 && draft.hover && distance(draft.hover, draft.points[0]) <= closureRadius(draft.hoverType);
      const hover = draft.hover && toWorld(closes ? draft.points[0] : draft.hover);
      const z = scale();
      const style = hooks.getStyle?.() || {};
      const color = style.color || '#f08a6c', width = Number(style.width) || 1.5;
      const path = points.map((p, index) => `${index ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
      const future = hover ? ` L ${hover.x} ${hover.y}` : '';
      draft.svg.replaceChildren();
      const stroke = document.createElementNS(NS, 'path');
      stroke.setAttribute('d', path + future + (draft.kind === 'shape-polygon' && points.length >= 2 ? ' Z' : ''));
      stroke.setAttribute('fill', draft.kind === 'shape-polygon' && points.length >= 2 ? style.fillColor || '#f08a6c' : 'none');
      stroke.setAttribute('fill-opacity', String(Number(style.fillOpacity ?? 7) / 100));
      stroke.setAttribute('stroke', color);
      stroke.setAttribute('stroke-opacity', String(Number(style.opacity ?? 100) / 100));
      stroke.setAttribute('stroke-width', String(width));
      stroke.setAttribute('stroke-dasharray', style.lineStyle === 'dashed' ? `${width * 4} ${width * 3}` : style.lineStyle === 'dotted' ? `0.1 ${width * 3}` : 'none');
      stroke.setAttribute('stroke-linecap', 'round');
      stroke.setAttribute('stroke-linejoin', 'round');
      draft.svg.append(stroke);
      points.forEach((p, index) => {
        const node = document.createElementNS(NS, 'circle');
        node.setAttribute('cx', String(p.x)); node.setAttribute('cy', String(p.y));
        const closingNode = index === 0 && closes;
        node.setAttribute('r', String((index === 0 && draft.kind === 'shape-polygon' ? closingNode ? 6 : 4.5 : 3) / z));
        node.setAttribute('fill', closingNode ? '#f08a6c' : '#21252e'); node.setAttribute('stroke', '#f08a6c');
        node.setAttribute('stroke-width', String(1.5 / z)); draft.svg.append(node);
      });
      done.disabled = draft.points.length < minimum();
      hint.textContent = done.disabled ? `Add ${minimum() - draft.points.length} more point${minimum() - draft.points.length === 1 ? '' : 's'}` : draft.kind === 'shape-polygon' ? 'Tap first point to close' : 'Tap more points or Done';
      positionStatus();
    }

    function releasePress() {
      if (press && world.hasPointerCapture?.(press.id)) world.releasePointerCapture(press.id);
      press = null;
    }

    function cancel() {
      releasePress();
      draft?.svg.remove();
      draft = null;
      frame._vertexDraft = null;
      if (activeInstance === api) activeInstance = null;
      syncStatus();
      hooks.onDraftChange?.();
    }

    function cancelArmed() {
      cancel();
      if (hooks.onCancelArmed) hooks.onCancelArmed();
      else frame.dataset.activeTool = '';
      syncStatus();
    }

    function undoPoint() {
      if (!draft) return false;
      draft.points.pop(); draft.hover = null;
      if (!draft.points.length) cancel();
      else { renderPreview(); hooks.onDraftChange?.(); }
      return true;
    }

    function finish() {
      if (!draft || draft.points.length < minimum()) return false;
      const kind = draft.kind, points = draft.points.map(toWorld);
      const xs = points.map(p => p.x), ys = points.map(p => p.y);
      const inset = Number(hooks.getInset?.()) || 7;
      const left = Math.min(...xs) - inset, top = Math.min(...ys) - inset;
      const width = Math.max(70, Math.max(...xs) - left + inset);
      const height = Math.max(70, Math.max(...ys) - top + inset);
      // Store the inner contour so resizing keeps its vertex layout and a fixed edge inset.
      const normalized = points.map(p => ({ x: (p.x - left - inset) / (width - 2 * inset), y: (p.y - top - inset) / (height - 2 * inset) }));
      cancel();
      hooks.addPlacedBlock(kind, left, top, width, height, normalized);
      syncStatus();
      suppressClickUntil = performance.now() + 250;
      return true;
    }

    function addPoint(point, kind, pointerType) {
      if (!draft) {
        if (activeInstance && activeInstance !== api) activeInstance.cancel();
        const svg = document.createElementNS(NS, 'svg');
        svg.classList.add('survey-vertex-preview'); svg.setAttribute('aria-hidden', 'true');
        world.append(svg);
        draft = { kind, points: [], hover: null, svg };
        frame._vertexDraft = draft;
        activeInstance = api;
        status.hidden = false;
        hooks.onStart?.();
        hooks.onDraftChange?.();
      }
      if (draft.kind === 'shape-polygon' && draft.points.length >= 3 && distance(point, draft.points[0]) <= closureRadius(pointerType)) {
        finish(); return;
      }
      // A double-click produces two pointer releases at the same point.
      if (draft.points.length && distance(point, draft.points.at(-1)) < 3 / scale()) return;
      draft.points.push(point); draft.hover = null;
      renderPreview();
      hooks.onDraftChange?.();
    }

    on(world, 'pointerdown', event => {
      if (event.pointerType === 'touch') {
        touches.add(event.pointerId);
        if (touches.size > 1 || !event.isPrimary) {
          releasePress(); pinching = true; pinchUntil = performance.now() + 250;
          return;
        }
      }
      if (wantsPan(event) || performance.now() < pinchUntil || event.button !== 0 || event.isPrimary === false) return;
      const kind = frame.dataset.activeTool;
      if (!draft && !toolKinds.has(kind)) return;
      if (hooks.wasDismissPress?.(event)) { suppressClickUntil = performance.now() + 250; consume(event); return; }
      if (!toolKinds.has(kind)) return;
      if (!draft && event.target.closest('button,input,textarea,a,[data-object-move],[data-object-resize]')) return;
      if (press) return;
      hooks.onCanvasPress?.();
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, kind };
      world.setPointerCapture?.(event.pointerId);
      consume(event);
    }, true);

    on(world, 'pointermove', event => {
      if (!draft || wantsPan(event) || touches.size > 1 || performance.now() < pinchUntil) return;
      if (press && event.pointerId !== press.id) return;
      draft.hover = toLogical(event);
      draft.hoverType = event.pointerType;
      renderPreview();
      if (press) consume(event);
    }, true);

    function endPress(event) {
      const owned = press?.id === event.pointerId;
      if (event.pointerType === 'touch') {
        const wasPinching = pinching;
        touches.delete(event.pointerId);
        if (wasPinching) pinchUntil = performance.now() + 250;
      }
      if (!owned) return;
      const p = press;
      const click = event.type === 'pointerup' && distance({ x: event.clientX, y: event.clientY }, { x: p.x, y: p.y }) <= 8 && touches.size === 0 && performance.now() >= pinchUntil;
      releasePress();
      if (click) addPoint(toLogical(event), p.kind, event.pointerType);
      suppressClickUntil = performance.now() + 250;
      consume(event);
    }
    on(world, 'pointerup', endPress, true);
    on(world, 'pointercancel', endPress, true);
    on(world, 'lostpointercapture', event => { if (press?.id === event.pointerId) press = null; });
    on(world, 'dblclick', event => { if (draft) { consume(event); finish(); } }, true);
    on(world, 'click', event => { if (draft || performance.now() < suppressClickUntil || hooks.wasDismissPress?.(event)) consume(event); }, true);
    on(world, 'pointerleave', () => { if (draft) { draft.hover = null; renderPreview(); } });
    on(view, 'touchstart', event => { if (event.touches.length >= 2) { releasePress(); pinching = true; pinchUntil = performance.now() + 250; } }, { capture: true, passive: true });
    on(view, 'touchend', event => { if (pinching && event.touches.length < 2) { pinchUntil = performance.now() + 250; pinching = false; } }, { capture: true, passive: true });
    on(view, 'touchcancel', () => { releasePress(); touches.clear(); pinching = false; pinchUntil = performance.now() + 250; }, { capture: true, passive: true });
    const releaseTouch = event => {
      touches.delete(event.pointerId);
      if (pinching && touches.size < 2) { pinching = false; pinchUntil = performance.now() + 250; }
    };
    on(window, 'pointerup', releaseTouch);
    on(window, 'pointercancel', releaseTouch);
    on(window, 'blur', () => { releasePress(); touches.clear(); pinching = false; });
    on(status, 'pointerdown', event => { event.stopPropagation(); });
    on(status, 'click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      consume(event);
      if (button.hasAttribute('data-vertex-done')) finish(); else if (draft) cancel(); else cancelArmed();
    });
    on(frame, 'click', event => {
      if (!draft) return;
      if (event.target.closest('[data-gesture-undo]')) { consume(event); undoPoint(); }
      else if (event.target.closest('[data-gesture-redo]')) consume(event);
    }, true);
    on(document, 'keydown', event => {
      if ((!draft && !isArmed()) || event.defaultPrevented || isTyping(event.target) || frame._drawPopover) return;
      const otherFrame = event.target instanceof Element && event.target.closest('.frame');
      if (otherFrame && otherFrame !== frame || hooks.isCurrent && !hooks.isCurrent()) return;
      if (event.key === 'Escape') { consume(event); if (draft) cancel(); else cancelArmed(); }
      else if (event.key === 'Enter' && !event.target.closest?.('button,a,[role=button]')) { consume(event); finish(); }
      else if (draft && (event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === 'y' || event.key.toLowerCase() === 'z' && event.shiftKey)) consume(event);
      else if (draft && (event.key === 'Backspace' || (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z')) { consume(event); undoPoint(); }
    }, true);
    on(view, 'scroll', () => { if (draft) renderPreview(); }, { passive: true });
    const observer = new MutationObserver(() => {
      if (draft && frame.dataset.activeTool !== draft.kind && frame._pausedShapeTool !== draft.kind) cancel();
      else if (draft) renderPreview();
      syncStatus();
    });
    observer.observe(frame, { attributes: true, attributeFilter: ['data-active-tool', 'data-active-group', 'data-pan', 'data-origin-x', 'data-origin-y', 'data-zoom-level'] });
    const sizeObserver = new ResizeObserver(positionStatus);
    sizeObserver.observe(view);
    const api = { cancel, finish, undoPoint, get draft() { return draft; }, destroy() { cancel(); cleanups.forEach(fn => fn()); observer.disconnect(); sizeObserver.disconnect(); status.remove(); delete frame._vertexTools; } };
    frame._vertexTools = api;
    syncStatus();
    return api;
  }
  window.SurveyVertexTools = { install };
})();
