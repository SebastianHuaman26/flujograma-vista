import { esc } from '../utils/helpers.js';
import { axisCells, renderAxis } from './gantt-axis.js';
import { activityBody, dates, duration, listedMetrics, nursingDetail, nursingHistory, originLink, peopleAvatars, peopleList, progress } from './plan-2027.js';
import { format, percent } from './project-explorer.js';
import { dateLabel, day, iso } from './work-plan-data.js';

const staffingLabel = activity => activity.responsables.length ? activity.responsables.map(person => person.nombre).join(', ') : activity.personasRequeridas ? 'Responsable por asignar' : 'Por definir';
const advanceLabel = activity => activity.avance == null ? 'Avance no reportado' : percent(activity.avance);
const stateLabel = activity => activity.tipo === 'historico' ? `${activity.estado} · ${advanceLabel(activity)}` : activity.estado;
const historicalNote = 'Año 2026 utilizado como referencia visual para los hitos históricos de resoluciones; pendiente de confirmación';

function groupActivities(rows, mode) {
  const groups = new Map();
  const names = { historico: 'Histórico · Resoluciones académicas', curso: 'En ejecución · Digitalización FAENF', programada: 'Actividades programadas', sin_calendarizar: 'Pendientes de calendarización', propuesta: 'Propuestas por evaluar' };
  for (const activity of rows) {
    const keys = mode === 'responsable' ? (activity.responsables.length ? activity.responsables.map(person => person.nombre) : [staffingLabel(activity)])
      : [mode === 'proyecto' ? activity.proyecto : names[activity.tipo]];
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(activity);
    }
  }
  return mode === 'general' ? new Map(Object.values(names).filter(name => groups.has(name)).map(name => [name, groups.get(name)])) : groups;
}

function markersFor(activity, data) {
  if (activity.tipo === 'curso') return nursingHistory(data).map(entry => {
    const from = day(`${entry.mesVisualContextual}-01`);
    const date = new Date(`${iso(from)}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const facts = entry.production;
    const boxes = facts['Cajas procesadas reportadas'];
    return { from, to: day(date.toISOString().slice(0, 10)), label: entry.mesOriginal, type: 'mes', text: `${entry.responsable} · ${format(facts['Expedientes escaneados'])} expedientes de posgrado · ${format(facts['Hojas escaneadas'])} hojas${boxes == null ? '' : ` · ${format(boxes)} cajas procesadas reportadas`}. ${entry.fundamentoAnio}` };
  });
  const points = new Map();
  for (const item of activity.hitos ?? []) {
    const from = day(item.fechaVisualProvisional);
    if (!points.has(from)) points.set(from, []);
    points.get(from).push(item);
  }
  return [...points].map(([from, entries]) => ({ from, label: entries[0].fechaOriginal, type: 'hito', text: entries.map(entry => entry.descripcion).join(' · ') }));
}

function renderMarkers(activity, data, start, end, place) {
  return markersFor(activity, data).map(marker => {
    const label = `${marker.label} · ${marker.text}${marker.type === 'hito' ? ' · Año provisional' : ''}`;
    const attributes = `data-gantt-detail="${activity.id}" data-marker="${marker.from}" title="${esc(label)}" aria-label="${esc(label)}"`;
    if (marker.type === 'mes') {
      const left = Math.max(marker.from, start);
      const right = Math.min(marker.to, end);
      return right > left ? `<button type="button" class="gantt-month-mark" ${attributes} style="left:${place(left)}%;width:${place(right) - place(left)}%">${esc(marker.label)}</button>` : '';
    }
    return marker.from >= start && marker.from < end ? `<button type="button" class="gantt-marker" ${attributes} style="left:${place(marker.from + .5)}%"><span></span></button>` : '';
  }).join('');
}

function activityLine(activity, data, view) {
  const { start, end, today, expanded, place } = view;
  let bar = '';
  if (activity.inicioPlan) {
    const left = Math.max(start, day(activity.inicioPlan));
    const right = Math.min(end, day(activity.finEstimado) + 1);
    const label = `${activity.titulo} · ${stateLabel(activity)} · ${dates(activity.inicioPlan, activity.finEstimado)}`;
    if (right > left) bar = `<button type="button" class="gantt-bar gantt-bar--${activity.tipo}" data-gantt-detail="${activity.id}" title="${esc(label)}" aria-label="${esc(label)}" style="left:${place(left)}%;width:${place(right) - place(left)}%"><span>${esc(stateLabel(activity))}</span></button>`;
  }
  const opened = expanded.has(activity.id);
  return `<div class="gantt-row${activity.tipo === 'curso' ? ' gantt-row--course' : ''}" data-activity-row="${activity.id}">
    <div class="gantt-row-label"><button class="gantt-title-button" type="button" data-gantt-detail="${activity.id}">${esc(activity.titulo)}</button>
    <div class="gantt-row-status"><span class="work-badge work-badge--${activity.tipo}">${esc(stateLabel(activity))}</span>
    <button class="gantt-expand" type="button" data-gantt-expand="${activity.id}" aria-expanded="${opened}" aria-label="${opened ? 'Contraer' : 'Expandir'} ${esc(activity.titulo)}">${opened ? '−' : '+'}</button></div>
    <p class="gantt-staff">${peopleAvatars(activity.responsables)}<span>${esc(staffingLabel(activity))}</span></p>
    ${activity.inicioPlan ? `<p>${dates(activity.inicioPlan, activity.finEstimado)} · ${duration(activity)}</p><p>${activity.tipo === 'curso' ? `Avance físico · ${advanceLabel(activity)}` : advanceLabel(activity)}</p>` : ''}</div>
    <div class="gantt-row-track">${today}${bar}${renderMarkers(activity, data, start, end, place)}</div>
    ${opened ? `<div class="gantt-inline"><p>${esc(activity.inicioPlan ? `${duration(activity)} · ${staffingLabel(activity)}` : `Inicio reportado: ${activity.inicioOriginal}`)}</p>
    ${activity.tipo === 'curso' ? nursingDetail(data) : ''}${originLink(activity.referencia)}</div>` : ''}
  </div>`;
}

function renderTimeline(rows, data, { start, end, scale, mode, today, expanded }) {
  const span = end - start;
  const place = value => 100 * (value - start) / span;
  const visibleToday = today >= start && today < end;
  const todayLine = visibleToday ? `<span class="gantt-today" style="left:${place(today + .5)}%" aria-hidden="true"></span>` : '';
  const unit = { semana: 8, mes: 3.2, trimestre: 1.8 }[scale];
  return `<div class="gantt-canvas" style="--timeline-width:${Math.max(740, span * unit)}px">
    <div class="gantt-axis"><div class="gantt-row-label gantt-axis-label">Actividad y responsables</div><div class="gantt-axis-track">
    ${renderAxis(axisCells(start, end, 'anio'), span)}${renderAxis(axisCells(start, end, scale), span)}
    ${visibleToday ? `<span class="gantt-today-title" style="left:${place(today + .5)}%" title="${dateLabel(iso(today))}">Hoy</span>` : ''}</div></div>
    ${[...groupActivities(rows, mode)].map(([title, items]) => `<section class="gantt-group"><h3>${esc(title)}</h3>${items.map(activity => activityLine(activity, data, { start, end, today: todayLine, expanded, place })).join('')}</section>`).join('')}
    ${rows.length ? '' : '<p class="gantt-inline">Sin actividades con fechas que coincidan con los filtros.</p>'}</div>`;
}

function renderUndated(rows, mode, expanded) {
  return [...groupActivities(rows, mode)].map(([group, items]) => `<section><h4>${esc(group)}</h4><div class="plan-2027-grid">${items.map(activity => `<details class="plan-2027-card work-plan-card work-plan-card--${activity.tipo}" data-undated="${activity.id}"${expanded.has(activity.id) ? ' open' : ''}>
    <summary><span class="plan-2027-title">${esc(activity.titulo)}</span><span class="work-badge work-badge--${activity.tipo}">${esc(activity.estado)}</span></summary>
    <div class="work-plan-detail"><p>${esc(staffingLabel(activity))} · Duración ${esc(duration(activity))} · Fechas por definir</p>
    ${listedMetrics(activity.indicadores.map(item => [item.concepto, item.unidad === '%' ? percent(item.valor) : `${format(item.valor)} ${item.unidad}`]))}
    <button class="tool-btn" type="button" data-gantt-detail="${activity.id}">Ver detalle</button></div></details>`).join('')}</div></section>`).join('') || '<p class="dashboard-empty">Sin iniciativas que coincidan con los filtros.</p>';
}

function renderActivityDetail(activity, data, marker) {
  const markers = markersFor(activity, data);
  const activeMarker = markers.find(item => item.from === marker);
  const original = activity.original;
  const historicalVolume = original?.totalRecibido ?? (original?.asignaciones ? data.resolutions.registrosDigitados.total : null);
  return `<p>${esc(activity.proyecto)} · <span class="work-badge work-badge--${activity.tipo}">${esc(stateLabel(activity))}</span></p>
    ${peopleList(activity.responsables, staffingLabel(activity), true)}
    ${listedMetrics([['Inicio', activity.inicioOriginal ?? dateLabel(activity.inicioPlan)], ['Culminación estimada', activity.finEstimado ? dateLabel(activity.finEstimado) : activity.original ? 'Sin fecha documentada' : 'Por definir'], ['Duración', duration(activity)], ['Avance físico', advanceLabel(activity)], ...(activity.finReal ? [['Culminación real', dateLabel(activity.finReal)]] : [])])}
    ${activeMarker ? `<p class="gantt-detail-highlight"><strong>${esc(activeMarker.label)}</strong> · ${esc(activeMarker.text)}</p>` : ''}
    ${original ? `<p>${esc(original.descripcion)}</p>${historicalVolume !== null ? `<p><strong>${format(historicalVolume)} ${original.asignaciones ? 'registros digitados' : 'resoluciones recibidas'}</strong></p>` : ''}
      ${original.asignaciones ? `<ul class="work-list">${original.asignaciones.map(entry => `<li>${esc(entry.responsable)} · ${esc(entry.anios)} · ${esc(entry.inicio)}</li>`).join('')}</ul><p>${esc(original.trabajoColaborativo.textoParticipacion)} · ${esc(original.trabajoColaborativo.anios.join(', '))}</p>` : ''}
      ${original.areasAcademicas ? `<p>${esc(original.areasAcademicas.join(' · '))}</p>` : ''}<p class="work-muted">${historicalNote}.</p>`
      : activityBody(activity, data)}
    ${markers.length ? `<h4>${original ? 'Hitos históricos' : 'Producción mensual contextual'}</h4><ul class="work-list">${markers.map(item => `<li><strong>${esc(item.label)}</strong> · ${esc(item.text)}</li>`).join('')}</ul>` : ''}
    ${activity.tipo === 'historico' ? progress('Ejecución reportada', activity.avance) : ''}
    <div class="gantt-detail-links">${originLink(activity.referencia)}</div>`;
}

export { advanceLabel, historicalNote, markersFor, renderActivityDetail, renderTimeline, renderUndated, staffingLabel, stateLabel };
