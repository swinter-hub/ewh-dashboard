/* Ersatz für die Dashboard-Laufzeit von Claude: liefert dash.loader/calc/draw/data für die Seite. */
(() => {
  const loaders = {}, calcs = {}, draws = [], onDatas = [];
  let raw = null;
  const cache = {};
  const compute = (id) => {
    if (id in cache) return cache[id];
    let res;
    try {
      if (loaders[id]) {
        if (!raw) res = {status: 'missing', data: []};
        else {
          const out = loaders[id].fn({answer: raw, items: [raw]});
          const rows = Array.isArray(out) ? out : (out.rows || out.data || []);
          res = {status: 'ok', data: rows, columns: out.columns || []};
        }
      } else if (calcs[id]) {
        const ins = calcs[id].inputs.map(compute);
        const bad = ins.find((x) => x.status !== 'ok');
        res = bad ? {status: bad.status, data: null} : {status: 'ok', data: calcs[id].fn(...ins.map((x) => x.data))};
      } else res = {status: 'missing', data: []};
    } catch (e) {
      console.error(id, e);
      res = {status: 'error', data: [], message: String((e && e.message) || e)};
    }
    cache[id] = res;
    return res;
  };
  let timer = null;
  const render = () => {
    onDatas.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    for (const {name, fn} of draws) {
      document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
        if (el.closest('[hidden]')) return;
        try { fn(el); } catch (e) { console.error(name, e); }
      });
    }
  };
  window.dash = {
    colors: ['var(--c1)', 'var(--c2)', 'var(--c3)'],
    loader: (id, o) => { loaders[id] = o; },
    calc: (id, o) => { calcs[id] = o; },
    data: compute,
    draw: (name, fn) => { draws.push({name, fn}); },
    onData: (fn) => { onDatas.push(fn); },
    setLink: (name) => { try { history.replaceState(null, '', '#' + name); } catch (e) { /* egal */ } },
    params: () => ({}), setParams: () => {}, resetParams: () => {}, refresh: () => {},
    _setRaw: (r) => { raw = r; for (const k of Object.keys(cache)) delete cache[k]; render(); },
    _render: () => { clearTimeout(timer); timer = setTimeout(render, 60); }
  };
})();
