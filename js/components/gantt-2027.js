import { esc } from '../utils/helpers.js';
import { dateLabel, day, iso, limaDate } from './work-plan-data.js';
import { advanceLabel, historicalNote, markersFor, renderActivityDetail, renderTimeline, renderUndated, staffingLabel, stateLabel } from './gantt-view.js';
import { dates, duration } from './plan-2027.js';
import { downloadCsv, format } from './project-explorer.js';

const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const option = (value, label = value) => `<option value="${esc(value)}">${esc(label)}</option>`;
const select = (name, label, options) => `<label>${esc(label)}<select name="${name}">${options.join('')}</select></label>`;
const unique = values => [...new Set(values)];

function filters(schedule, range) {
  const any = option('', 'Todos');
  return `<form class="dashboard-filters gantt-filters" aria-label="Filtros del Gantt">
    <label>Buscar actividad<input type="search" name="buscar" placeholder="Nombre de la actividad"></label>
    ${select('proyecto', 'Proyecto', [any, ...unique(schedule.map(item => item.proyecto)).map(name => option(name))])}
    ${select('actividad', 'Actividad', [any, ...schedule.map(item => option(item.id, item.titulo))])}
    ${select('persona', 'Responsable', [any, ...unique(schedule.flatMap(item => item.responsables.map(person => person.nombre))).sort((a, b) => a.localeCompare(b, 'es')).map(name => option(name))])}
    ${select('estado', 'Estado', [any, ...unique(schedule.map(item => item.estado)).map(name => option(name)), option('grupo:propuesta', 'Todas las propuestas')])}
    ${select('anio', 'Año visualizado', [any, ...unique([range.desde.slice(0, 4), range.hasta.slice(0, 4)]).map(year => option(year))])}
    <label>Desde<input type="date" name="desde"></label><label>Hasta<input type="date" name="hasta"></label>
    ${select('personal', 'Asignación de personal', [any, option('asignado', 'Con personal asignado'), option('pendiente', 'Con personal por asignar'), option('definir', 'Por definir')])}
    ${select('vista', 'Vista', [option('general', 'Vista general'), option('proyecto', 'Agrupar por proyecto'), option('responsable', 'Agrupar por responsable')])}
    ${select('escala', 'Escala temporal', [option('mes', 'Meses'), option('semana', 'Semanas'), option('trimestre', 'Trimestres')])}
    <div class="dashboard-filter-actions">${[['restablecer', 'Restablecer filtros'], ['hoy', 'Ir a hoy'], ['completo', 'Ver periodo completo'], ['expandir', 'Expandir todo'], ['contraer', 'Contraer todo'], ['csv', 'Exportar CSV']].map(([action, label]) => `<button class="tool-btn" type="button" data-gantt-action="${action}">${label}</button>`).join('')}</div>
  </form>`;
}

function renderAlerts(alerts, records) {
  const titles = { solapamiento_potencial: 'Posible solapamiento de responsabilidades. Validar disponibilidad y distribución del tiempo', asignacion_pendiente: 'Personal pendiente de asignación', fecha_no_definida: 'Incorporación prevista sin fecha' };
  return `<aside class="dashboard-panel gantt-alerts"><h3>Alertas y criterios de planificación</h3><ul class="work-list">${alerts.map(alert => `<li>
    <strong>${esc(titles[alert.tipo] ?? 'Criterio de validación')}</strong>${alert.responsable ? ` · ${esc(alert.responsable)}` : ''}${alert.inicio ? ` · ${alert.fin ? dates(alert.inicio, alert.fin) : dateLabel(alert.inicio)}` : ''}
    ${alert.actividades ? `<ul>${alert.actividades.map(id => `<li><button class="gantt-title-button" type="button" data-gantt-detail="${id}">${esc(records.get(id).titulo)}</button></li>`).join('')}</ul>` : ''}<p>${esc(alert.detalle)}</p></li>`).join('')}</ul></aside>`;
}

function dateMatches(activity, filters, data) {
  const { anio, desde, hasta } = filters;
  if (!anio && !desde && !hasta) return true;
  const lower = Math.max(anio ? day(`${anio}-01-01`) : -Infinity, desde ? day(desde) : -Infinity);
  const upper = Math.min(anio ? day(`${anio}-12-31`) : Infinity, hasta ? day(hasta) : Infinity);
  if (lower > upper) return false;
  if (activity.inicioPlan && day(activity.inicioPlan) <= upper && day(activity.finEstimado) >= lower) return true;
  return markersFor(activity, data).some(marker => marker.from <= upper && (marker.to ? marker.to - 1 : marker.from) >= lower);
}

function matches(activity, values, data) {
  const staffing = activity.responsables.length ? 'asignado' : activity.personasRequeridas ? 'pendiente' : 'definir';
  return normalize(activity.titulo).includes(normalize(values.buscar.trim()))
    && (!values.proyecto || activity.proyecto === values.proyecto)
    && (!values.actividad || activity.id === values.actividad)
    && (!values.persona || activity.responsables.some(person => person.nombre === values.persona))
    && (!values.estado || activity.estado === values.estado || (values.estado === 'grupo:propuesta' && activity.tipo === 'propuesta'))
    && (!values.personal || staffing === values.personal)
    && dateMatches(activity, values, data);
}

function exportSchedule(rows) {
  const columns = [['titulo', 'Actividad'], ['proyecto', 'Proyecto'], ['estado', 'Estado'], ['personal', 'Responsables'], ['inicio', 'Inicio'], ['fin', 'Fin estimado'], ['duracion', 'Duración declarada'], ['avance', 'Avance físico'], ['precision', 'Tipo de fecha']];
  const records = rows.map(activity => ({ titulo: activity.titulo, proyecto: activity.proyecto, estado: stateLabel(activity), personal: staffingLabel(activity), inicio: activity.inicioOriginal ?? activity.inicioPlan,
    fin: activity.finEstimado, duracion: duration(activity), avance: advanceLabel(activity), precision: activity.inicioOriginal ? 'Año provisional; día y mes reportados' : activity.inicioPlan ? 'Planificada' : 'Sin fecha' }));
  downloadCsv('cronograma-archivo-2026-2027', columns.map(([key, label]) => ({ key, label })), records);
}

function renderGantt(data, schedule) {
  const { source } = data;
  const section = document.getElementById('gantt');
  const records = new Map(schedule.map(record => [record.id, record]));
  const range = source.gantt.rangoInicial;
  const initialStart = day(range.desde);
  const initialEnd = day(range.hasta) + 1;
  section.innerHTML = `<div class="section-head"><div><span class="section-eyebrow">Planificación y seguimiento</span><h2 id="ganttTitle">${esc(source.tituloGantt)}</h2>
    <p>Cronograma integrado de actividades ejecutadas, proyectos en curso y actividades programadas del Archivo.</p></div></div>
    <div class="project-dashboard">${filters(schedule, range)}<p class="dashboard-totals" data-gantt-count role="status"></p>
    <p class="gantt-period" data-gantt-period></p><p class="dashboard-note">${historicalNote}.</p>
    <p class="dashboard-note">La producción mensual de FAENF se sitúa por contexto en octubre y noviembre de 2026. El reporte mensual indica el mes.</p>
    <ul class="gantt-legend"><li class="work-badge work-badge--historico">Culminada / hito ejecutado</li><li class="work-badge work-badge--curso">En ejecución</li><li class="work-badge work-badge--programada">Fechas planificadas</li><li class="work-badge work-badge--sin_calendarizar">Sin calendarizar</li><li class="work-badge work-badge--propuesta">Propuesta / fecha provisional</li><li class="work-badge gantt-legend-today">Hoy / alertas</li></ul>
    <div class="gantt-scroll" tabindex="0" role="region" aria-label="Cronograma desplazable horizontalmente"></div>
    <section class="dashboard-panel gantt-undated"><h3>Actividades pendientes de calendarización y propuestas</h3><div data-gantt-undated></div></section>
    ${renderAlerts(source.gantt.alertas, records)}</div>
    <dialog class="dashboard-row-dialog gantt-dialog" aria-labelledby="gantt-detail-heading"><div class="gantt-dialog-top"><h3 id="gantt-detail-heading"></h3><form method="dialog"><button class="tool-btn" type="submit">Cerrar detalle</button></form></div><div data-gantt-content></div></dialog>`;
  const form = section.querySelector('.gantt-filters');
  const scroll = section.querySelector('.gantt-scroll');
  const undated = section.querySelector('[data-gantt-undated]');
  const counter = section.querySelector('[data-gantt-count]');
  const period = section.querySelector('[data-gantt-period]');
  const dialog = section.querySelector('dialog');
  const expanded = new Set();
  let start = initialStart;
  let end = initialEnd;
  let filtered = [];
  let selected = null;

  function update() {
    const fields = Object.fromEntries(new FormData(form));
    filtered = schedule.filter(activity => matches(activity, fields, data));
    const temporal = filtered.filter(activity => activity.inicio);
    const rest = filtered.filter(activity => !activity.inicio);
    const reversed = fields.desde && fields.hasta && fields.desde > fields.hasta;
    counter.textContent = reversed ? 'La fecha inicial debe ser anterior o igual a la fecha final.'
      : `${format(filtered.length)} actividades · ${format(temporal.length)} en el cronograma · ${format(rest.length)} sin fechas`;
    const today = day(limaDate());
    period.textContent = `${dates(iso(start), iso(end - 1))} · Hoy en Lima: ${dateLabel(iso(today))}${today < start || today >= end ? ' (fuera del periodo)' : ''}`;
    const position = scroll.scrollLeft;
    scroll.innerHTML = renderTimeline(temporal, data, { start, end, scale: fields.escala, mode: fields.vista, today, expanded });
    scroll.scrollLeft = position;
    undated.innerHTML = renderUndated(rest, fields.vista, expanded);
    section.querySelector('[data-gantt-action="csv"]').disabled = !filtered.length;
    if (selected) for (const row of section.querySelectorAll(`[data-activity-row="${selected}"]`)) row.classList.add('gantt-selected');
  }

  function seek(target) {
    const timeline = scroll.querySelector('.gantt-axis-track');
    scroll.scrollLeft = timeline.offsetWidth * (target - start) / (end - start);
  }

  function showDetail(id, marker) {
    const activity = records.get(id);
    if (!activity) return;
    selected = id;
    for (const row of section.querySelectorAll('.gantt-selected')) row.classList.remove('gantt-selected');
    for (const row of section.querySelectorAll(`[data-activity-row="${id}"]`)) row.classList.add('gantt-selected');
    dialog.querySelector('h3').textContent = activity.titulo;
    dialog.querySelector('[data-gantt-content]').innerHTML = renderActivityDetail(activity, data, marker);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function showFromPlan(id) {
    form.reset();
    form.elements.actividad.value = id;
    start = initialStart;
    end = initialEnd;
    update();
    const row = records.get(id);
    if (row.inicio) seek(day(row.inicio));
    if (location.hash !== '#gantt') location.hash = 'gantt';
    else section.scrollIntoView();
    showDetail(id);
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  undated.addEventListener('toggle', event => {
    const item = event.target;
    if (item.dataset.undated && item.isConnected) {
      if (item.open) expanded.add(item.dataset.undated);
      else expanded.delete(item.dataset.undated);
    }
  }, true);
  section.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.ganttDetail) showDetail(button.dataset.ganttDetail, Number(button.dataset.marker));
    if (button.dataset.ganttExpand) {
      const id = button.dataset.ganttExpand;
      if (!expanded.delete(id)) expanded.add(id);
      update();
      scroll.querySelector(`[data-gantt-expand="${id}"]`)?.focus({ preventScroll: true });
    }
    const action = button.dataset.ganttAction;
    if (action === 'csv') exportSchedule(filtered);
    if (action === 'expandir') { filtered.forEach(item => expanded.add(item.id)); update(); }
    if (action === 'contraer') { expanded.clear(); update(); }
    if (action === 'restablecer' || action === 'completo') {
      if (action === 'restablecer') { form.reset(); expanded.clear(); selected = null; }
      start = initialStart;
      end = initialEnd;
      update();
      scroll.scrollLeft = 0;
    }
    if (action === 'hoy') {
      const date = limaDate();
      const today = day(date);
      if (today < start || today >= end) {
        start = day(`${date.slice(0, 7)}-01`);
        const next = new Date(`${iso(start)}T00:00:00Z`);
        next.setUTCMonth(next.getUTCMonth() + 1);
        end = day(next.toISOString().slice(0, 10));
      }
      update();
      seek(today);
    }
  });
  document.getElementById('plan-2027').addEventListener('click', event => {
    const link = event.target.closest('[data-gantt-link]');
    if (link) { event.preventDefault(); showFromPlan(link.dataset.ganttLink); }
  });
  section.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    if (link.hash.startsWith('#plan-')) document.getElementById(link.hash.slice(1)).open = true;
    if (dialog.open) dialog.close();
  });
  const resize = new ResizeObserver(() => scroll.style.setProperty('--gantt-viewport', `${scroll.clientWidth}px`));
  resize.observe(scroll);
  update();
}

export { renderGantt };
