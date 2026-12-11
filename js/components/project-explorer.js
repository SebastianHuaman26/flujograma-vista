import { esc } from '../utils/helpers.js';

const number = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const format = value => number.format(value);
const percentage = (value, total) => total ? value * 100 / total : 0;
const percent = value => `${decimal.format(value)} %`;
const sum = (rows, value) => rows.reduce((total, row) => total + value(row), 0);
const collator = new Intl.Collator('es', { numeric: true });
const values = (rows, key) => [...new Set(rows.map(row => row[key]))].sort(collator.compare);
const normalize = value => String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const amount = (key, label) => ({ key, label, numeric: true });
const status = value => `<span class="dashboard-status">${esc(value)}</span>`;

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const label = row[key];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  return groups;
}

function chart(title, entries, total, { pending = false, chronological = false, sourceOrder = false, display = format, share = true, formatShare = percent, note } = {}) {
  const max = Math.max(1, ...entries.map(([, value]) => value));
  if (chronological) entries.sort(([a], [b]) => collator.compare(a, b));
  else if (!sourceOrder) entries.sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0]));
  return `<figure class="dashboard-chart${pending ? ' dashboard-chart--pending' : ''}">
    <figcaption>${esc(title)}</figcaption>
    ${entries.length ? `<ol${entries.length > 8 ? ` tabindex="0" aria-label="${esc(title)}"` : ''}>${entries.map(([label, value]) => `<li>
      <span>${esc(label)}</span><span class="dashboard-bar" aria-hidden="true"><span style="--bar:${100 * value / max}%"></span></span>
      <span class="dashboard-chart-value"><b>${esc(display(value))}</b>${share ? ` <small>${esc(formatShare(percentage(value, total)))}</small>` : ''}</span>
    </li>`).join('')}</ol>` : '<p>Sin datos para mostrar.</p>'}${note ? `
    <small class="dashboard-note">${esc(note)}</small>` : ''}
  </figure>`;
}

function table(caption, columns, rows, rowIndex, footer) {
  if (!rows.length) return '<p class="dashboard-empty">No hay filas para esta combinación de filtros.</p>';
  const renderRow = (row, detailIndex) => `<tr>${columns.map((col, index) => {
      const value = row[col.key];
      const content = col.cell ? col.cell(value) : col.numeric && typeof value === 'number' ? format(value) : esc(value);
      const cell = index === 0 && detailIndex
        ? `<button type="button" class="dashboard-row-link" data-dashboard-row="${detailIndex.get(row)}" aria-haspopup="dialog" aria-label="${esc(`Ver detalle de fila: ${value}`)}">${content}</button>`
        : content;
      return `<td${col.numeric ? ' class="dashboard-numeric"' : ''}>${cell}</td>`;
    }).join('')}</tr>`;
  return `<div class="dashboard-table-scroll" tabindex="0" role="region" aria-label="${esc(caption)}">
    <table><caption>${esc(caption)}</caption><thead><tr>${columns.map(col => `<th scope="col"${col.numeric ? ' class="dashboard-numeric"' : ''}>${esc(col.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => renderRow(row, rowIndex)).join('')}</tbody>${footer ? `<tfoot>${renderRow(footer)}</tfoot>` : ''}</table>
  </div>`;
}

function distribution(rows, key, value) {
  return [...group(rows, key)].map(([label, entries]) => [label, sum(entries, value)]);
}

function matrix(rows, dimension, value, title, calendar = false) {
  const labels = calendar ? [1, 2] : values(rows, dimension);
  const columns = [{ key: 'anio', label: 'Año' }, ...labels.map(label => calendar
    ? { key: label, label: label === 1 ? 'Periodo I' : 'Periodo II', cell: entry => entry ? status(entry.estado) : '—' }
    : amount(label, label))];
  const records = [...group(rows, 'anio')].sort(([a], [b]) => a - b).map(([anio, entries]) => {
    const cells = group(entries, dimension);
    return Object.assign({ anio }, Object.fromEntries(labels.map(label => {
      const matches = cells.get(label);
      return [label, calendar ? matches?.[0] : matches ? sum(matches, value) : '—'];
    })));
  });
  return `<details class="dashboard-disclosure"><summary>${esc(title)}</summary>${table(title, columns, records)}</details>`;
}

function dimensionSelect({ key, label, options, display = value => value }) {
  return `<label>${esc(label)}<select name="${esc(key)}"><option value="">Todos</option>${options.map(option => `<option value="${esc(option)}">${esc(display(option))}</option>`).join('')}</select></label>`;
}

function filterRows(rows, filters, dimensions, columns, value, progressKey, orderings) {
  const query = normalize(filters.buscar).trim();
  const result = rows.filter(row => (!filters.anio || String(row.anio) === filters.anio)
    && (!filters.desde || row.anio >= Number(filters.desde))
    && (!filters.hasta || row.anio <= Number(filters.hasta))
    && (!filters.avanceMin || row[progressKey] * 100 + 1e-9 >= Number(filters.avanceMin))
    && (!filters.avanceMax || row[progressKey] * 100 - 1e-9 <= Number(filters.avanceMax))
    && dimensions.every(({ key }) => !filters[key] || String(row[key]) === filters[key])
    && (!query || columns.some(({ key }) => normalize(row[key]).includes(query))));
  if (orderings) return result.sort(orderings.find(({ id }) => id === filters.orden).compare);
  if (filters.orden === 'desc') return result.sort((a, b) => b.anio - a.anio);
  if (filters.orden === 'mayor') return result.sort((a, b) => value(b) - value(a) || a.anio - b.anio);
  if (filters.orden === 'menor') return result.sort((a, b) => value(a) - value(b) || a.anio - b.anio);
  return result.sort((a, b) => a.anio - b.anio);
}

function yearExplorer(rows, columns, value, order, unit, pending, rowIndex) {
  const years = [...group(rows, 'anio')].map(([year, entries]) => ({ year, entries, total: sum(entries, value) }));
  const sorter = {
    asc: (a, b) => a.year - b.year,
    desc: (a, b) => b.year - a.year,
    mayor: (a, b) => b.total - a.total || a.year - b.year,
    menor: (a, b) => a.total - b.total || a.year - b.year
  };
  years.sort(sorter[order]);
  return `<details class="dashboard-disclosure" data-explorer-detail="anual"><summary>Explorador anual · ${format(years.length)} años</summary>
    <div class="dashboard-years">${years.map(({ year, entries, total }) => `<details class="dashboard-disclosure">
      <summary>${year} <small>${format(total)} ${esc(unit)}${pending ? ` · ${esc(entries[0].estado)}` : ''}</small></summary>
      ${table(`Detalle de ${year}`, columns, entries, rowIndex)}
    </details>`).join('')}</div></details>`;
}

function breakdown(rows, dimension, columns, value, unit, rowIndex) {
  const entries = [...group(rows, dimension.key)].sort(([a], [b]) => collator.compare(a, b));
  return `<details class="dashboard-disclosure"><summary>${esc(dimension.label)}</summary><div class="dashboard-years">
    ${entries.map(([label, matches]) => `<details class="dashboard-disclosure"><summary>${esc(label)} <small>${format(sum(matches, value))} ${esc(unit)}</small></summary>
      ${table(label, columns, matches, rowIndex)}</details>`).join('')}</div></details>`;
}

function csv(columns, rows) {
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  return '\uFEFF' + [columns.map(({ label }) => quote(label)).join(','),
    ...rows.map(row => columns.map(({ key }) => quote(row[key])).join(','))].join('\r\n');
}

function downloadCsv(file, columns, rows) {
  const url = URL.createObjectURL(new Blob([csv(columns, rows)], { type: 'text/csv;charset=utf-8' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = `${file}.csv`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mountExplorer(root, config) {
  const { rows, columns, dimensions = [], visuals = [], matrices = [], breakdowns = [], value, unit, singular, title, file, pending, annual, calendar,
    yearFilters = true, progressKey, orderings, summarize, extraVisuals } = config;
  const years = yearFilters ? values(rows, 'anio') : [];
  const rowIndex = new Map(rows.map((row, index) => [row, index]));
  root.innerHTML = `<form class="dashboard-filters" aria-label="Filtros de ${esc(title)}">
    <label>Buscar<input type="search" name="buscar" placeholder="Buscar en la tabla"></label>
    ${yearFilters ? `${dimensionSelect({ key: 'anio', label: 'Año', options: years })}
    ${dimensionSelect({ key: 'desde', label: 'Desde', options: years })}
    ${dimensionSelect({ key: 'hasta', label: 'Hasta', options: years })}` : ''}
    ${dimensions.map(dimension => dimensionSelect({ ...dimension, options: dimension.options ?? values(rows, dimension.key) })).join('')}
    ${progressKey ? '<label>Avance mínimo (%)<input type="number" name="avanceMin" min="0" max="100" step="0.01"></label><label>Avance máximo (%)<input type="number" name="avanceMax" min="0" max="100" step="0.01"></label>' : ''}
    <label>Orden<select name="orden">${orderings ? orderings.map(({ id, label }) => `<option value="${esc(id)}">${esc(label)}</option>`).join('')
      : '<option value="asc">Año ascendente</option><option value="desc">Año descendente</option><option value="mayor">Mayor cantidad</option><option value="menor">Menor cantidad</option>'}</select></label>
    <div class="dashboard-filter-actions"><button type="button" class="tool-btn" data-reset>Restablecer</button><button type="button" class="tool-btn" data-export><i class="fa-solid fa-download" aria-hidden="true"></i> Exportar CSV</button></div>
  </form>
  <p class="dashboard-totals" role="status"></p><div data-explorer-visuals></div><div data-explorer-table></div>
  <div class="dashboard-pagination" aria-label="Paginación de ${esc(title)}"><button type="button" class="tool-btn" data-page="-1">Anterior</button><span aria-live="polite"></span><button type="button" class="tool-btn" data-page="1">Siguiente</button></div>
  <dialog class="dashboard-row-dialog" aria-labelledby="detail-${esc(file)}"><h4 id="detail-${esc(file)}">${esc(title)}</h4><dl></dl><form method="dialog"><button class="tool-btn">Cerrar detalle</button></form></dialog>`;
  const form = root.querySelector('form');
  const output = root.querySelector('[data-explorer-table]');
  const visual = root.querySelector('[data-explorer-visuals]');
  const summary = root.querySelector('.dashboard-totals');
  const exportButton = root.querySelector('[data-export]');
  const [previous, next] = root.querySelectorAll('[data-page]');
  const pageLabel = root.querySelector('.dashboard-pagination span');
  const detail = root.querySelector('dialog');
  const pageSize = 15;
  let page = 1;
  let matches = [];

  function renderPage() {
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    const start = (page - 1) * pageSize;
    output.innerHTML = table(title, columns, matches.slice(start, start + pageSize), rowIndex);
    previous.disabled = page === 1;
    next.disabled = page === pages;
    pageLabel.textContent = `Página ${page} de ${pages}`;
  }

  function update() {
    const filters = Object.fromEntries(new FormData(form));
    const open = new Set([...visual.querySelectorAll(':scope > details[open]')].map(details => details.querySelector('summary').textContent.split(' · ')[0]));
    matches = filterRows(rows, filters, dimensions, columns, value, progressKey, orderings);
    const reversed = filters.desde && filters.hasta && Number(filters.desde) > Number(filters.hasta);
    const invalidProgress = progressKey && !form.checkValidity();
    const minAboveMax = filters.avanceMin && filters.avanceMax && Number(filters.avanceMin) > Number(filters.avanceMax);
    if (invalidProgress || minAboveMax) {
      matches = [];
      summary.textContent = 'Ingresa un rango de avance válido de 0 a 100 %.';
    } else if (reversed) {
      summary.textContent = 'El año inicial debe ser menor o igual al año final.';
    } else if (summarize) {
      summary.textContent = summarize(matches);
    } else {
      const total = sum(matches, value);
      const yearsWithMatches = values(matches, 'anio').length;
      let pendingDimensions = '';
      if (pending && !calendar) {
        const careers = values(matches, 'carrera').length;
        const lists = values(matches, 'listado').length;
        pendingDimensions = ` · ${careers} ${careers === 1 ? 'área académica' : 'áreas académicas'} · ${lists} ${lists === 1 ? 'tipo' : 'tipos'} de listado`;
      }
      summary.textContent = `${format(matches.length)} ${matches.length === 1 ? 'fila' : 'filas'} · ${format(yearsWithMatches)} ${yearsWithMatches === 1 ? 'año' : 'años'} · ${format(total)} ${total === 1 ? singular : unit}${pendingDimensions}`;
    }
    const total = sum(matches, value);
    const charts = visuals.map(({ key, label, present = chart }) =>
      present(label, distribution(matches, key, value), total, { pending, chronological: key === 'anio' }));
    visual.innerHTML = `<div class="dashboard-charts">${charts.join('')}</div>
      ${matrices.map(({ key, label }) => matrix(matches, key, value, label, calendar)).join('')}
      ${annual && matches.length ? yearExplorer(matches, columns, value, filters.orden, unit, pending, rowIndex) : ''}
      ${matches.length ? breakdowns.map(dimension => breakdown(matches, dimension, columns, value, unit, rowIndex)).join('') : ''}
      ${extraVisuals && matches.length ? extraVisuals(matches) : ''}`;
    for (const details of visual.querySelectorAll(':scope > details')) {
      details.open = open.has(details.querySelector('summary').textContent.split(' · ')[0]);
    }
    exportButton.disabled = matches.length === 0;
    page = 1;
    renderPage();
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  form.querySelector('[data-reset]').addEventListener('click', () => {
    form.reset();
    update();
  });
  for (const button of [previous, next]) button.addEventListener('click', () => {
    page += Number(button.dataset.page);
    renderPage();
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-dashboard-row]');
    if (!button) return;
    const row = rows[Number(button.dataset.dashboardRow)];
    detail.querySelector('dl').innerHTML = columns.map(col => {
      const entry = row[col.key];
      return `<div><dt>${esc(col.label)}</dt><dd>${col.cell ? col.cell(entry) : col.numeric ? format(entry) : esc(entry)}</dd></div>`;
    }).join('');
    detail.showModal();
  });
  exportButton.addEventListener('click', () => downloadCsv(file, columns, matches));
  update();
}

export { amount, chart, distribution, downloadCsv, format, mountExplorer, percent, percentage, status, sum, table, values };
