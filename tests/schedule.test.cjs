const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function readEvents(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  let events;
  const hooks = {
    useState: value => [value, () => {}],
    useMemo: callback => (events = callback()),
    createElement: type => typeof type === 'function' ? type() : null,
  };
  const context = { React: hooks, ...hooks, ReactDOM: { render() {} }, document: { getElementById() {} } };
  const code = file === 'app.js' ? source : source.slice(source.indexOf('const App ='), source.indexOf('  // Navegação')) + '\n}; App();';
  vm.runInNewContext(code, context);
  return JSON.parse(JSON.stringify(events));
}

// Renderiza o app.js montando a árvore de elementos e devolve os nomes que aparecem na legenda
// (os itens da legenda usam o nome da pessoa como `key`).
function readLegendNames() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const keys = new Set();
  const React = {
    useState: value => [typeof value === 'function' ? value() : value, () => {}],
    useMemo: callback => callback(),
    createElement: (type, props, ...children) => {
      if (props && typeof props.key === 'string') keys.add(props.key);
      return typeof type === 'function' ? type(Object.assign({}, props, { children })) : { type, props, children };
    },
  };
  vm.runInNewContext(source, {
    React,
    ReactDOM: { render() {} },
    document: { getElementById() {} },
    localStorage: { getItem: () => null, setItem() {} },
    window: {},
  });
  return ['Arthur', 'Glauber', 'Leandro', 'Lucas'].filter(name => keys.has(name));
}

function namesOn(events, dates) {
  return Object.fromEntries(dates.map(date => [date, events[date]?.map(e => e.name)]));
}

for (const file of ['app.js', 'index.js']) {
  test(`${file}: até 18/10/2026 preserva escala base e preenche vagas com equilíbrio sem dias consecutivos`, () => {
    const events = readEvents(file);
    const pattern = ['Arthur', null, 'Glauber', 'Lucas'];
    const extras = { Arthur: 0, Glauber: 0, Lucas: 0 };
    let week = 0;
    for (let monday = new Date(2026, 1, 23); monday < new Date(2026, 9, 19); monday.setDate(monday.getDate() + 7), week++) {
      const names = [];
      for (let day = 0; day < 5; day++) {
        const date = new Date(monday);
        date.setDate(date.getDate() + day);
        const key = date.toISOString().slice(0, 10);
        const expected = day === 4 ? 'Leandro' : pattern[(week + day) % 4];
        const actual = events[key]?.[0]?.name;
        names.push(actual);
        if (key === '2026-10-13') {
          assert.equal(actual, undefined, key);
        } else if (expected || key < '2026-10-12') {
          assert.equal(actual, expected || undefined, key);
        } else {
          const eligible = Object.keys(extras).filter(name =>
            (day === 0 || pattern[(week + day - 1) % 4] !== name) &&
            (day === 3 || pattern[(week + day + 1) % 4] !== name));
          assert.ok(eligible.includes(actual), key);
          assert.equal(extras[actual], Math.min(...eligible.map(name => extras[name])), key);
          extras[actual]++;
        }
        if (actual) assert.equal(events[key].length, 1, key);
      }
      for (let day = 1; day < 5; day++) {
        if (names[day]) assert.notEqual(names[day], names[day - 1]);
      }
    }
  });

  test(`${file}: de 19/10 a 30/11/2026 mantém o rodízio contínuo Glauber, Lucas, Arthur`, () => {
    const events = readEvents(file);
    const expected = {
      '2026-10-19': ['Glauber'], '2026-10-20': ['Lucas'], '2026-10-21': ['Arthur'], '2026-10-22': ['Glauber'], '2026-10-23': ['Leandro'],
      '2026-10-26': ['Lucas'], '2026-10-27': ['Arthur'], '2026-10-28': ['Glauber'], '2026-10-29': ['Lucas'], '2026-10-30': ['Leandro'],
      '2026-11-23': ['Arthur'], '2026-11-24': ['Glauber'], '2026-11-25': ['Lucas'], '2026-11-26': ['Arthur'], '2026-11-27': ['Leandro'],
      '2026-11-30': ['Glauber'],
    };
    assert.deepEqual(namesOn(events, Object.keys(expected)), expected);
  });

  test(`${file}: a partir de 01/12/2026 um fica seg/qui, o outro ter/sex, quarta ninguém, e inverte toda semana`, () => {
    const events = readEvents(file);
    const expected = {
      '2026-11-30': ['Glauber'], '2026-12-01': ['Arthur'], '2026-12-02': undefined, '2026-12-03': ['Glauber'], '2026-12-04': ['Arthur', 'Leandro'],
      '2026-12-07': ['Arthur'], '2026-12-08': ['Glauber'], '2026-12-09': undefined, '2026-12-10': ['Arthur'], '2026-12-11': ['Glauber', 'Leandro'],
      '2026-12-14': ['Glauber'], '2026-12-15': ['Arthur'], '2026-12-16': undefined, '2026-12-17': ['Glauber'], '2026-12-18': ['Arthur', 'Leandro'],
      '2027-01-04': ['Arthur'], '2027-01-05': ['Glauber'], '2027-01-06': undefined, '2027-01-07': ['Arthur'], '2027-01-08': ['Glauber', 'Leandro'],
    };
    assert.deepEqual(namesOn(events, Object.keys(expected)), expected);
  });

  test(`${file}: desde a semana de 30/11/2026 até o fim do ano que vem, quarta todos no escritório e sexta com Leandro + 1`, () => {
    const events = readEvents(file);
    const end = new Date(new Date().getFullYear() + 1, 11, 31);
    let previousMonday;
    for (let monday = new Date(2026, 10, 30); monday <= end; monday.setDate(monday.getDate() + 7)) {
      const week = monday.toISOString().slice(0, 10);
      const [mon, tue, wed, thu, fri] = [0, 1, 2, 3, 4].map(day => {
        const date = new Date(monday);
        date.setDate(date.getDate() + day);
        return (events[date.toISOString().slice(0, 10)] || []).map(e => e.name);
      });
      assert.deepEqual(wed, [], week);
      assert.equal(mon.length, 1, week);
      assert.deepEqual(thu, mon, week);
      assert.equal(tue.length, 1, week);
      assert.deepEqual([...mon, ...tue].sort(), ['Arthur', 'Glauber'], week);
      assert.deepEqual(fri, [tue[0], 'Leandro'], week);
      if (previousMonday) assert.notEqual(mon[0], previousMonday, week);
      previousMonday = mon[0];
    }
  });
}

test('app.js: a legenda mostra só o time atual (Arthur, Glauber e Leandro)', () => {
  assert.deepEqual(readLegendNames(), ['Arthur', 'Glauber', 'Leandro']);
});

test('as duas versões geram a mesma escala', () => {
  assert.deepEqual(readEvents('app.js'), readEvents('index.js'));
});
