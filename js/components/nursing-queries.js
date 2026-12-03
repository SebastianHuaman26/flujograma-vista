import { esc } from '../utils/helpers.js';
import { amount, chart, distribution, format, mountExplorer, percent, percentage, sum, table } from './project-explorer.js';

const decimal = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const collator = new Intl.Collator('es', { numeric: true });
const measure = key => row => row[key] ?? 0;
const total = (rows, key) => sum(rows, measure(key));
const fraction = value => percent(value * 100);
const available = value => value == null ? 'No informado' : format(value);
const join = items => items.join(' · ');
const count = (value, singular, plural = `${singular}s`) => `${format(value)} ${value === 1 ? singular : plural}`;

function metricCards(items) {
  return `<dl class="dashboard-metrics">${items.map(([label, value]) => `<div class="dashboard-metric"><dt>${esc(label)}</dt><dd>${esc(typeof value === 'number' ? format(value) : value)}</dd></div>`).join('')}</dl>`;
}

function badge(state, tone) {
  return `<span class="nursing-state nursing-state--${tone}">${esc(state)}</span>`;
}

function segments(items, label) {
  const count = sum(items, item => item[1]);
  return `<div class="nursing-segments" role="img" aria-label="${esc(`${label}: ${items.map(([name, value]) => `${name} ${format(value)}`).join(', ')}`)}">
    ${items.map(([, value, tone]) => `<span class="nursing-fill--${tone}" style="width:${percentage(value, count)}%"></span>`).join('')}
  </div><ul class="nursing-legend" aria-hidden="true">${items.map(([name, value, tone]) => `<li><i class="nursing-fill--${tone}"></i>${esc(name)} <strong>${format(value)}</strong></li>`).join('')}</ul>`;
}

const fileSegments = (digital, pending, name) => segments([['Digitalizados', digital, 'complete'], ['Pendientes', pending, 'pending']], name);
const boxSegments = (complete, partial, idle, name) => segments([['Completas', complete, 'complete'], ['Parciales', partial, 'pending'], ['Sin iniciar', idle, 'idle']], name);

function fileSummary(rows) {
  const files = total(rows, 'Expedientes');
  const digital = total(rows, 'Digitalizados');
  return join([count(rows.length, 'fila'), count(files, 'expediente'), count(digital, 'digitalizado'), count(total(rows, 'Pendientes'), 'pendiente'), `${percent(percentage(digital, files))} de avance`]);
}

function rowColumns(example, byKey = {}) {
  return Object.keys(example).map(key => ({ ...(typeof example[key] === 'number' ? amount(key, key) : { key, label: key }), ...byKey[key] }));
}

function orders(key, name = key, numeric = true) {
  const compare = numeric ? (a, b) => measure(key)(a) - measure(key)(b) : (a, b) => collator.compare(a[key], b[key]);
  return [
    { id: `${key}-asc`, label: `${name} · ${numeric ? 'menor a mayor' : 'ascendente'}`, compare },
    { id: `${key}-desc`, label: `${name} · ${numeric ? 'mayor a menor' : 'descendente'}`, compare: (a, b) => compare(b, a) }
  ];
}

const sourceOrder = { id: 'fuente', label: 'Orden de la fuente', compare: () => 0 };
const progressColumn = { cell: value => esc(fraction(value)) };
const specialtyState = value => value === 1 ? 'Completada' : value ? 'En ejecución' : 'Sin iniciar';
const specialtyBadge = value => badge(value, value === 'Completada' ? 'complete' : value === 'En ejecución' ? 'pending' : 'idle');
const boxTones = { Completa: 'complete', Parcial: 'pending', 'Sin digitalizar': 'idle', 'Sin caja': 'unassigned' };

function inventoryCard(row, key, graduation) {
  const name = row[key];
  const rowStatus = graduation ? specialtyBadge(row.estadoVisual) : badge(row['Estado declarado'], row.Avance === 1 ? 'complete' : 'pending');
  return `<details class="dashboard-panel nursing-inventory"><summary><span>${esc(name)}</span><b>${fraction(row.Avance)}</b>
    <progress class="nursing-card-track" max="1" value="${row.Avance}" aria-label="Avance de ${esc(name)}"></progress></summary>
    <div class="nursing-inventory-body"><p>${rowStatus}</p>${fileSegments(row.Digitalizados, row.Pendientes, name)}
    <p>${format(row.Expedientes)} expedientes · ${graduation
      ? `${format(row['Cajas con digitalizados'])} cajas con digitalizados · ${format(row['Cajas con pendientes'])} cajas con pendientes`
      : `${format(row['Cajas IM'])} cajas · ${format(row['Cajas completas'])} completas · ${format(row['Cajas parciales'])} parciales · ${format(row['Cajas sin iniciar'])} sin iniciar · Fila fuente ${format(row['Fila fuente'])}`}</p></div></details>`;
}

function inventoryVisuals(rows, key, graduation) {
  const digital = total(rows, 'Digitalizados');
  const pending = total(rows, 'Pendientes');
  return `<div class="dashboard-charts nursing-charts">${chart(`Digitalizados por ${graduation ? 'especialidad' : 'inventario'}`, distribution(rows, key, measure('Digitalizados')), digital)}
    ${chart(`Pendientes por ${graduation ? 'especialidad' : 'inventario'}`, distribution(rows, key, measure('Pendientes')), pending, { pending: true })}</div>
    ${fileSegments(digital, pending, 'Distribución de expedientes filtrados')}
    <div class="nursing-card-grid">${rows.map(row => inventoryCard(row, key, graduation)).join('')}</div>`;
}

function mountPregrado(root, data) {
  const rows = data.detalle;
  const key = 'Inventario';
  mountExplorer(root, {
    rows, columns: rowColumns(rows[0], { Avance: progressColumn }), value: measure('Expedientes'), yearFilters: false,
    title: 'Inventarios de pregrado', file: 'enfermeria-pregrado', dimensions: [{ key, label: key }, { key: 'Estado declarado', label: 'Estado declarado' }],
    orderings: [sourceOrder, ...orders(key, 'Nombre', false), ...orders('Expedientes'), ...orders('Avance')],
    summarize: matches => join([fileSummary(matches), `${format(total(matches, 'Cajas IM'))} cajas declaradas`, `${format(total(matches, 'Cajas completas'))} completas`, `${format(total(matches, 'Cajas sin iniciar'))} sin iniciar`]),
    extraVisuals: matches => inventoryVisuals(matches, key, false)
  });
}

function mountPosgrado(root, data) {
  const rows = data.especialidades.map(row => ({ ...row, estadoVisual: specialtyState(row.Avance) }));
  const key = 'Especialidad';
  const columns = rowColumns(data.especialidades[0], { Avance: progressColumn });
  columns.push({ key: 'estadoVisual', label: 'Estado', cell: specialtyBadge });
  mountExplorer(root, {
    rows, columns, value: measure('Expedientes'), yearFilters: false, progressKey: 'Avance',
    title: 'Especialidades de posgrado', file: 'enfermeria-posgrado', dimensions: [{ key: 'estadoVisual', label: 'Estado' }],
    orderings: [...orders(key, 'Nombre', false), ...['Expedientes', 'Digitalizados', 'Pendientes', 'Avance'].flatMap(name => orders(name))],
    summarize: matches => join([fileSummary(matches), ...[['Completada', 'completadas'], ['En ejecución', 'en ejecución'], ['Sin iniciar', 'sin iniciar']].map(([state, label]) => `${format(matches.filter(row => row.estadoVisual === state).length)} ${label}`)]),
    extraVisuals: matches => inventoryVisuals(matches, key, true)
  });
}

function boxStats(rows, missing) {
  const boxes = rows.filter(box => box !== missing);
  const byState = new Map(distribution(boxes, 'Estado', () => 1));
  return { count: boxes.length, complete: byState.get('Completa') ?? 0, partial: byState.get('Parcial') ?? 0, idle: byState.get('Sin digitalizar') ?? 0 };
}

function mountBoxes(root, data) {
  const key = 'N.º caja Iron Mountain';
  const rows = [...data.cajas, data.expedientesSinCaja];
  mountExplorer(root, {
    rows, columns: rowColumns(rows[0], { Avance: progressColumn, Estado: { cell: name => badge(name, boxTones[name]) } }), value: measure('Expedientes'), yearFilters: false, progressKey: 'Avance',
    title: 'Cajas de posgrado y expediente sin caja', file: 'enfermeria-cajas-im', dimensions: [{ key: 'Estado', label: 'Estado' }],
    orderings: [...orders(key, 'Número de caja', false), ...['Expedientes', 'Digitalizados', 'Pendientes', 'Avance'].flatMap(name => orders(name))],
    summarize: matches => {
      const stats = boxStats(matches, data.expedientesSinCaja);
      return join([`${format(stats.count)} cajas identificadas`, `${format(stats.complete)} completas`, `${format(stats.partial)} parciales`, `${format(stats.idle)} sin digitalizar`, `${format(stats.partial + stats.idle)} pendientes de completar`,
        `${format(matches.includes(data.expedientesSinCaja) ? data.expedientesSinCaja.Expedientes : 0)} sin caja registrada`, fileSummary(matches)]);
    },
    extraVisuals: matches => {
      const { complete, partial, idle } = boxStats(matches, data.expedientesSinCaja);
      return `${boxSegments(complete, partial, idle, 'Estado de las cajas filtradas')}
        <details class="dashboard-disclosure"><summary>Detalle expandible de las cajas filtradas</summary><div class="nursing-card-grid nursing-boxes">
        ${matches.map(row => `<details class="dashboard-panel nursing-inventory"><summary><span>${esc(row[key])}</span><b>${fraction(row.Avance)}</b></summary>
          <div class="nursing-inventory-body"><p>${badge(row.Estado, boxTones[row.Estado])}</p>${fileSegments(row.Digitalizados, row.Pendientes, row[key])}</div></details>`).join('')}</div></details>`;
    }
  });
}

const months = { files: 'Expedientes escaneados', sheets: 'Hojas escaneadas', boxes: 'Cajas procesadas reportadas', average: 'Hojas por expediente', share: '% de producción acumulada', coverage: '% del inventario Posgrado' };

function monthlyMetrics(rows) {
  const files = total(rows, months.files);
  const sheets = total(rows, months.sheets);
  const hasBoxes = rows.some(row => row[months.boxes] !== null);
  return [[months.files, files], [months.sheets, sheets], [months.boxes, available(hasBoxes ? total(rows, months.boxes) : null)],
    [months.average, files ? decimal.format(sheets / files) : '—']];
}

function monthlyCharts(rows) {
  const series = (key, label, display, scale = 1) => chart(label, rows.map(row => [row.Mes, row[key] * scale]), total(rows, key), { sourceOrder: true, share: false, display });
  return `<div class="dashboard-charts nursing-charts">${series(months.files, months.files, format)}${series(months.sheets, months.sheets, format)}
    ${series(months.coverage, 'Avance acumulado de posgrado', percent, 100)}${series(months.average, months.average, decimal.format)}</div>`;
}

function mountMonthly(root, data) {
  const columns = rowColumns(data.detalle[0], {
    [months.boxes]: { numeric: true, cell: value => esc(available(value)) },
    [months.average]: { cell: value => esc(decimal.format(value)) }, [months.share]: progressColumn, [months.coverage]: progressColumn
  });
  const monthIndex = new Map(data.detalle.map((row, index) => [row.Mes, index]));
  const byMonth = (a, b) => monthIndex.get(a.Mes) - monthIndex.get(b.Mes);
  mountExplorer(root, {
    rows: data.detalle, columns, value: measure(months.files), yearFilters: false,
    title: 'Producción mensual de posgrado', file: 'enfermeria-avance-mensual', dimensions: [{ key: 'Mes', label: 'Mes', options: [...monthIndex.keys()] }],
    orderings: [{ id: 'cronologico', label: 'Orden cronológico', compare: byMonth }, { id: 'reciente', label: 'Mes más reciente primero', compare: (a, b) => byMonth(b, a) }, ...orders(months.files), ...orders(months.sheets)],
    summarize: rows => monthlyMetrics(rows).map(([label, value]) => `${label}: ${typeof value === 'number' ? format(value) : value}`).join(' · '),
    extraVisuals: matches => {
      const chronological = [...matches].sort(byMonth);
      const compare = data.conciliacionYVariacion.map(({ Indicador, Resultado, Interpretación }) => ({ Indicador, Resultado: Indicador.startsWith('Variación') ? fraction(Resultado) : format(Resultado), Interpretación }));
      return `${monthlyCharts(chronological)}<div class="nursing-card-grid">${chronological.map(row => `<article class="dashboard-panel nursing-month"><h4>${esc(row.Mes)}</h4>
        ${metricCards([...monthlyMetrics([row]), ['Participación en la producción acumulada', fraction(row[months.share])], ['Avance acumulado de posgrado', fraction(row[months.coverage])]])}<p>${esc(row.Observación)}</p></article>`).join('')}</div>
        ${matches.length === data.detalle.length ? `<details class="dashboard-disclosure"><summary>Conciliación y variación mensual</summary>${table('Comparación de la producción reportada', rowColumns(compare[0]), compare)}</details>` : ''}`;
    }
  });
}

function mountPending(root, data) {
  const key = 'Inventario / situación';
  const rows = data.detalle;
  const columns = rowColumns(rows[0], { '% carga pendiente': progressColumn, estado: { label: 'Estado', cell: value => badge(value, 'pending') } });
  mountExplorer(root, {
    rows, columns, value: measure('Expedientes pendientes'), yearFilters: false, pending: true,
    title: 'Plan de expedientes pendientes', file: 'enfermeria-plan-pendientes', dimensions: [{ key: 'Nivel', label: 'Nivel' }, { key, label: key }],
    orderings: [sourceOrder, ...orders('Expedientes pendientes'), ...orders('Cajas pendientes')],
    summarize: matches => {
      const files = total(matches, 'Expedientes pendientes');
      return join([count(matches.length, 'fila'), count(files, 'expediente pendiente', 'expedientes pendientes'), count(total(matches, 'Cajas pendientes'), 'caja pendiente', 'cajas pendientes'), `${percent(percentage(files, data.total['Expedientes pendientes']))} de la carga pendiente del plan`]);
    },
    visuals: [{ key: 'Nivel', label: 'Carga pendiente por nivel' }, { key, label: 'Carga pendiente por inventario o situación' }]
  });
}

function mountSource(root, data) {
  const key = 'Nombre del archivo / inventario';
  const rows = data.detalle;
  mountExplorer(root, {
    rows, columns: rowColumns(rows[0]), value: measure('Total expedientes'), yearFilters: false,
    title: 'Inventario de origen 2024', file: 'enfermeria-inventario-origen-2024', dimensions: [{ key, label: 'Inventario' }],
    orderings: [sourceOrder, ...orders(key, 'Nombre', false), ...orders('Total expedientes'), ...orders('Cajas únicas (IM)')],
    summarize: matches => join([`${count(matches.length, 'fila')} del inventario de origen`, `${count(total(matches, 'Total expedientes'), 'expediente')} de origen`])
  });
}

export { badge, boxSegments, fileSegments, fraction, metricCards, monthlyCharts, monthlyMetrics, mountBoxes, mountMonthly, mountPending, mountPosgrado, mountPregrado, mountSource, rowColumns };
