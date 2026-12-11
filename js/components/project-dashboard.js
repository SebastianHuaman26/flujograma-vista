import { PEOPLE } from '../data/people.js';
import { renderDashboardTabs, setupDashboardTabs } from './dashboard-tabs.js';
import { esc, pad2 } from '../utils/helpers.js';
import { amount, chart, distribution, format, mountExplorer, percent, percentage, status, sum, table, values } from './project-explorer.js';
import { avatar } from './visuals.js';

const tabs = [
  ['resumen', 'Resumen general'], ['actividades', 'Actividades ejecutadas'],
  ['digitacion', 'Estadísticas de digitación'], ['cronogramas', 'Cronogramas de admisión'],
  ['equipo', 'Equipo y responsabilidades'], ['pendientes', 'Documentación pendiente']
];

const recordsValue = row => row.cantidad;
const pendingValue = row => row.registros;
const comparableName = name => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const profileIds = new Map(Object.entries(PEOPLE).map(([id, person]) => [comparableName(person.name), id]));
const profileId = name => profileIds.get(comparableName(name));
const person = name => `<span class="project-person">${avatar(profileId(name), 'avatar--xs')}${esc(name)}</span>`;
const people = names => `<span class="project-team">${names.map(person).join('')}</span>`;
const chips = texts => `<ul class="dashboard-chips">${texts.map(text => `<li class="scope-chip">${esc(text)}</li>`).join('')}</ul>`;

function dial(value) {
  return `<span class="progress-dial" role="img" aria-label="${esc(percent(value))} de ejecución" style="--p:${value}"><span class="progress-value">${value}<small>%</small></span></span>`;
}

function metrics(items, primary = false) {
  return `<dl class="dashboard-metrics${primary ? ' dashboard-metrics--primary' : ''}">${items.map(([label, value, key]) => `<div class="dashboard-metric">
    <dt>${esc(label)}</dt><dd${key ? ` data-metric="${key}"` : ''}>${typeof value === 'number' ? format(value) : esc(value)}</dd>
  </div>`).join('')}</dl>`;
}

function summary(data) {
  const { actividades, registrosDigitados, cronogramasPDF, documentacionPendiente } = data;
  const completed = actividades.filter(activity => activity.estado === 'Culminada' && activity.avance === 100).length;
  const execution = sum(actividades, activity => activity.avance) / actividades.length;
  const [students, schedules] = actividades.slice(0, 2).map(activity => sum(activity.bloques, recordsValue));
  const rows = registrosDigitados.detalle;
  const pending = documentacionPendiente.detalle;
  return `<section class="dashboard-panel dashboard-executed" aria-labelledby="dashboard-executed">
    <div class="dashboard-panel-heading"><h3 id="dashboard-executed">Trabajo ejecutado</h3></div>
    <div class="project-progress project-progress--complete dashboard-execution" style="--p:${execution}">
      ${dial(execution)}<div class="progress-main"><strong class="progress-title">${percent(execution)} de ejecución</strong>
      <div class="progress-track" aria-hidden="true"><span></span></div><p>${esc(data.notas[0])}</p></div>
    </div>
    ${metrics([
      ['Actividades culminadas', `${completed} de ${actividades.length}`, 'activities'],
      ['Resoluciones de alumnos recibidas', students, 'student-resolutions'],
      ['Resoluciones de cronogramas recibidas', schedules, 'schedule-resolutions'],
      ['Resoluciones recibidas en total', students + schedules, 'received'],
      ['Registros académicos digitados', sum(rows, recordsValue), 'records'],
      ['PDF de cronogramas inventariados', sum(cronogramasPDF.porAnio, recordsValue), 'pdf']
    ], true)}
    ${metrics([
      ['Integrantes del equipo', new Set(actividades.flatMap(activity => activity.responsables)).size],
      ['Años con registros', values(rows, 'anio').length], ['Áreas académicas', values(rows, 'facultad').length], ['Modalidades académicas', values(rows, 'modalidad').length]
    ])}
    <ol class="dashboard-overview-activities">${actividades.map(activity => `<li><button type="button" data-open-activity="${activity.id}">
      <span>Actividad ${pad2(activity.id)} · ${esc(activity.estado)}</span><strong>${esc(activity.titulo)}</strong><b>${percent(activity.avance)}</b>
    </button></li>`).join('')}</ol>
  </section>
  <section class="dashboard-panel dashboard-pending" aria-labelledby="dashboard-summary-pending">
    <div class="dashboard-panel-heading"><h3 id="dashboard-summary-pending">Documentación pendiente</h3>${status(documentacionPendiente.estado)}</div>
    ${metrics([
      ['Filas del listado de documentos pendientes', pending.length, 'pending-rows'], ['Registros asociados', sum(pending, pendingValue), 'pending-records'],
      ['Calendarios académicos faltantes', documentacionPendiente.calendariosDetalle.length, 'calendars'], ['Años con documentación pendiente', values(pending, 'anio').length]
    ])}
  </section>${timeline(data)}`;
}

function timeline({ actividades, cronologia }) {
  return `<section class="dashboard-panel" aria-labelledby="dashboard-timeline"><h3 id="dashboard-timeline">Cronología del proyecto</h3>
    <ol class="dashboard-timeline">${cronologia.map(({ fecha, detalle }) => {
      const activityReferences = actividades.filter(activity => [activity.inicio, activity.inicioDigitacion, activity.inicioConsolidado].includes(fecha)
        || activity.bloques?.some(block => block.fecha === fecha) || activity.asignaciones?.some(entry => entry.inicio === fecha));
      const participants = new Set(activityReferences.flatMap(activity => {
        if (!activity.asignaciones) return activity.responsables;
        const names = activity.asignaciones.filter(entry => entry.inicio === fecha).map(entry => entry.responsable);
        if (activity.inicioConsolidado === fecha) names.push(activity.responsableConsolidado);
        return names;
      }));
      return `<li><strong>${esc(fecha)}</strong><div><p>${esc(detalle)}</p>${people([...participants])}
        <div class="dashboard-inline-links">${activityReferences.map(activity => `<button type="button" class="project-link" data-open-activity="${activity.id}">Actividad ${pad2(activity.id)}</button>`).join('')}</div></div></li>`;
    }).join('')}</ol></section>`;
}

function resources(activity) {
  return activity.recursos.filter(resource => resource.publicar && resource.abrirEnNuevaPestana && resource.actividad === activity.id).map(resource => `<div class="dashboard-resource">
    <span>${esc(resource.nombre)}</span><a class="project-link" href="${esc(resource.url)}" target="_blank" rel="noopener noreferrer">
    <i class="fa-regular ${resource.tipo === 'carpeta' ? 'fa-folder-open' : 'fa-file-excel'}" aria-hidden="true"></i>${esc(resource.etiquetaBoton)}
    <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a></div>`).join('');
}

function received(activity) {
  const total = sum(activity.bloques, recordsValue);
  const blocks = activity.bloques.map((block, index) => ({ ...block, bloque: `Bloque ${pad2(index + 1)}`, participacion: percent(percentage(block.cantidad, total)) }));
  return `<div class="dashboard-subpanel"><h4>Recepción documental</h4><p>${format(total)} resoluciones · Periodo documental ${esc(activity.periodoDocumental)}</p>
    ${table('Bloques de recepción', [{ key: 'bloque', label: 'Bloque' }, { key: 'fecha', label: 'Fecha' }, { key: 'periodo', label: 'Periodo documental' }, amount('cantidad', 'Resoluciones'), { key: 'participacion', label: 'Participación' }], blocks)}
    ${chart('Distribución por bloque', blocks.map(block => [block.bloque, block.cantidad]), total, { chronological: true })}</div>`;
}

function activityBody(activity, data) {
  const documents = resources(activity);
  if (activity.bloques) return `<div class="dashboard-block">
    ${received(activity)}<div class="dashboard-subpanel"><h4>Organización documental en Google Drive</h4><p>${esc(activity.descripcion)}</p>
    ${activity.inicioDigitacion ? `<p><strong>Inicio de digitación en Excel</strong> · ${esc(activity.inicioDigitacion)}</p>` : ''}${documents}</div></div>`;
  if (activity.asignaciones) {
    const { detalle, asignacionesPorAnio } = data.registrosDigitados;
    const total = sum(detalle, recordsValue);
    const collective = asignacionesPorAnio.find(entry => entry.tipo === 'colectivo');
    return `<div class="dashboard-block"><div class="dashboard-subpanel"><h4>Digitación por modalidades</h4>
      <p>${esc(activity.descripcion)}</p>${chips(activity.modalidades)}
      ${table('Asignaciones individuales de digitación', [{ key: 'responsable', label: 'Responsable', cell: person }, { key: 'inicio', label: 'Inicio' }, { key: 'anios', label: 'Años asignados' }], activity.asignaciones)}
      <p>${esc(collective.textoParticipacion)} · ${format(collective.registrosEnAniosAsignados)} registros · ${esc(collective.anios.join(', '))}</p>
      <strong>${format(total)} registros digitados</strong>
      <div class="dashboard-charts">${['anio', 'facultad', 'modalidad'].map((key, index) => chart(['Registros por año', 'Registros por facultad', 'Registros por modalidad'][index], distribution(detalle, key, recordsValue), total, { chronological: key === 'anio' })).join('')}</div></div>
      <div class="dashboard-subpanel"><h4>Digitación del consolidado</h4><p>${person(activity.responsableConsolidado)} · Inicio ${esc(activity.inicioConsolidado)}</p>${documents}</div></div>`;
  }
  return `<div class="dashboard-subpanel"><h4>Cotejo de listados de internos</h4><p>${esc(activity.descripcion)}</p>${chips(activity.areasAcademicas)}${documents}</div>`;
}

function activities(data) {
  return `<h3>Actividades ejecutadas</h3><p class="dashboard-note">${esc(data.notas[1])}</p>
    <div class="dashboard-activity-list">${data.actividades.map(activity => `<details class="dashboard-activity" id="dashboard-activity-${activity.id}">
      <summary class="project-progress project-progress--complete" style="--p:${activity.avance}">
        ${dial(activity.avance)}<span class="progress-main"><span class="progress-kicker">Actividad ${pad2(activity.id)} · ${esc(activity.estado)}</span>
        <strong class="progress-title">${esc(activity.titulo)}</strong><span class="progress-track" aria-hidden="true"><span></span></span></span>
        <i class="fa-solid fa-chevron-down dashboard-chevron" aria-hidden="true"></i>
      </summary><div class="dashboard-activity-body"><div class="dashboard-activity-meta"><strong>Inicio · ${esc(activity.inicio)}</strong>${people(activity.responsables)}</div>
      ${activityBody(activity, data)}</div></details>`).join('')}</div>`;
}

function team(data) {
  const { actividades, registrosDigitados } = data;
  const digitization = actividades.find(activity => activity.asignaciones);
  const total = sum(registrosDigitados.detalle, recordsValue);
  return `<h3>Equipo y responsabilidades</h3><p class="dashboard-note">Los volúmenes corresponden al cruce de los años asignados con la matriz de registros. La productividad individual requiere una medición independiente.</p>
    <div class="dashboard-team">${registrosDigitados.asignacionesPorAnio.map(entry => {
      const collective = entry.tipo === 'colectivo';
      const individual = digitization.asignaciones.find(assignment => assignment.responsable === entry.responsable);
      const member = PEOPLE[collective ? '' : profileId(entry.responsable)];
      const activitiesAssigned = actividades.filter(activity => activity.responsables.includes(entry.responsable));
      const volume = entry.registrosEnAniosAsignados;
      const share = percentage(volume, total);
      return `<details class="dashboard-panel dashboard-member${collective ? ' dashboard-member--collective' : ''}">
        <summary>
          ${collective ? `<span class="avatar-stack avatar-stack--sm" aria-label="Integrantes">${entry.integrantes.map(name => avatar(profileId(name))).join('')}</span>` : avatar(profileId(entry.responsable), 'avatar--md')}
          <span><strong>${esc(entry.responsable)}</strong><small>${esc(collective ? entry.textoParticipacion : member?.role)}</small></span>
          <span class="dashboard-member-volume"><b>${format(volume)}</b><small>${percent(share)} del total</small></span>
          <i class="fa-solid fa-chevron-down dashboard-chevron" aria-hidden="true"></i>
        </summary>
        <div class="dashboard-member-details">
          <progress max="100" value="${share}" aria-label="${esc(percent(share))} de participación"></progress>
          ${collective ? people(entry.integrantes) : `<p><strong>Inicio de digitación por año</strong> · ${esc(entry.inicio)}</p>`}
          <p><strong>${collective ? 'Años de trabajo colectivo' : 'Años asignados'}</strong> · ${esc(individual?.anios ?? entry.anios.join(', '))}</p>
          ${activitiesAssigned.length ? `<ul>${activitiesAssigned.map(activity => `<li><strong>Actividad ${pad2(activity.id)}</strong> · ${esc(activity.titulo)}
            ${[activity.inicioDigitacion && `Digitación de cronogramas desde el ${activity.inicioDigitacion}`, activity.responsableConsolidado === entry.responsable && `Digitación del consolidado desde el ${activity.inicioConsolidado}`].filter(Boolean).map(text => `<small> · ${esc(text)}</small>`).join('')}</li>`).join('')}
            <li>${esc(digitization.trabajoColaborativo.textoParticipacion)}</li></ul>` : ''}
          <div class="dashboard-charts">${[['anio', 'Registros por año', entry.porAnio], ['facultad', 'Registros por facultad', entry.porFacultad], ['modalidad', 'Registros por modalidad', entry.porModalidad]]
            .map(([key, label, rows]) => chart(label, rows.map(row => [row[key], row.cantidad]), volume, { chronological: key === 'anio' })).join('')}</div>
        </div></details>`;
    }).join('')}</div>`;
}

function makePanels(data) {
  return [summary(data), activities(data), `<h3>Estadísticas de digitación</h3><p class="dashboard-note">La asignación por responsable corresponde a los años de la matriz. El trabajo colectivo se cuenta una sola vez.</p><div id="dashboard-records"></div>`,
    `<h3>Cronogramas de admisión</h3><p class="dashboard-note">El inventario de PDF y la recepción de resoluciones de cronogramas se contabilizan por separado.</p><div id="dashboard-schedules"></div>`, team(data),
    `<section class="dashboard-panel dashboard-pending" aria-labelledby="dashboard-pending-title">
      <div class="dashboard-panel-heading"><h3 id="dashboard-pending-title">Documentación pendiente</h3>${status(data.documentacionPendiente.estado)}</div>
      <p class="dashboard-note">${esc(data.documentacionPendiente.responsableTexto)}. La cantidad de registros asociados describe el listado. La cantidad de documentos físicos faltantes no está determinada.</p>
      <div id="dashboard-documents"></div>
    </section><section class="dashboard-panel dashboard-pending" aria-labelledby="dashboard-calendars-title">
      <div class="dashboard-panel-heading"><h3 id="dashboard-calendars-title">Calendarios académicos faltantes</h3>${status(data.documentacionPendiente.estado)}</div>
      <div id="dashboard-calendars"></div>
    </section>`];
}

function assignedRecordsChart(title, entries, total) {
  const counts = new Map(entries);
  const collaborative = 'Trabajo colaborativo del equipo';
  const collaborativeTotal = counts.get(collaborative) ?? 0;
  counts.delete(collaborative);

  const graceExtra = Math.round(collaborativeTotal * 0.60);
  const yomiraExtra = collaborativeTotal - graceExtra;
  for (const [name, extra] of [['Grace Guillen', graceExtra], ['Yomira Diaz', yomiraExtra]]) {
    if (extra > 0) counts.set(name, (counts.get(name) ?? 0) + extra);
  }

  const shareFormat = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return chart(title, [...counts], total, {
    formatShare: share => `${shareFormat.format(share)} %`,
    note: 'Este gráfico distribuye el trabajo colaborativo: 60 % para Grace Guillen y 40 % para Yomira Diaz.'
  });
}

function mountQueries(root, data) {
  const { registrosDigitados, cronogramasPDF, documentacionPendiente: pending, hojasFuente, fuentes } = data;
  const assignmentType = new Map(registrosDigitados.asignacionesPorAnio.map(entry => [entry.responsable, entry.tipo === 'colectivo' ? entry.responsable : 'Asignación individual']));
  const rows = registrosDigitados.detalle.map(row => ({ ...row, categoria: assignmentType.get(row.responsablePorAnioAsignado) }));
  const [year, faculty, modality, quantity] = hojasFuente[fuentes.registros]['Hojas con registros'].find(row => row[0] === 'Año');
  const dimensions = [{ key: 'facultad', label: faculty }, { key: 'modalidad', label: 'Modalidad' }, { key: 'responsablePorAnioAsignado', label: 'Responsable por año' }, { key: 'categoria', label: 'Tipo de trabajo' }];
  mountExplorer(root.querySelector('#dashboard-records'), {
    rows, value: recordsValue, unit: 'registros digitados', singular: 'registro digitado', file: 'registros-digitados', title: 'Registros digitados', annual: true, dimensions,
    columns: [{ key: 'anio', label: year }, { key: 'facultad', label: faculty }, { key: 'modalidad', label: modality }, amount('cantidad', quantity), dimensions[2]],
    visuals: [{ key: 'anio', label: 'Histórico de registros por año' }, { key: 'facultad', label: 'Registros por facultad' }, { key: 'modalidad', label: 'Registros por modalidad' },
      { key: 'responsablePorAnioAsignado', label: 'Registros por responsable asignado', present: assignedRecordsChart }, { key: 'categoria', label: 'Distribución del trabajo colaborativo' }],
    matrices: [{ key: 'facultad', label: 'Matriz de años por facultad' }, { key: 'modalidad', label: 'Matriz de años por modalidad' }]
  });
  const [pdfYear, path, pdfQuantity] = hojasFuente[fuentes.cronogramas]['Resumen por año'].find(row => row[0] === 'Año');
  mountExplorer(root.querySelector('#dashboard-schedules'), {
    rows: cronogramasPDF.porAnio, value: recordsValue, unit: 'PDF inventariados', singular: 'PDF inventariado', file: 'cronogramas-pdf', title: 'Inventario de PDF',
    columns: [{ key: 'anio', label: pdfYear }, { key: 'ruta', label: path }, amount('cantidad', pdfQuantity)], visuals: [{ key: 'anio', label: 'Distribución anual de PDF' }]
  });
  const [career, list, pendingYear, records] = pending.columnasDocumentos;
  const pendingDimensions = [{ key: 'carrera', label: 'Carrera' }, { key: 'listado', label: 'Listado' }];
  const state = { key: 'estado', label: pending.columnaEstadoVista, cell: status };
  mountExplorer(root.querySelector('#dashboard-documents'), {
    rows: pending.detalle, value: pendingValue, unit: 'registros asociados', singular: 'registro asociado', file: 'documentacion-pendiente', title: 'Documentos pendientes', pending: true, annual: true,
    dimensions: pendingDimensions, columns: [{ key: 'carrera', label: career }, { key: 'listado', label: list }, { key: 'anio', label: pendingYear }, amount('registros', records), state],
    visuals: [{ key: 'anio', label: 'Registros asociados por año' }, { key: 'carrera', label: 'Registros asociados por carrera' }, { key: 'listado', label: 'Registros asociados por listado' }],
    matrices: [{ key: 'carrera', label: 'Matriz anual por carrera' }, { key: 'listado', label: 'Matriz anual por listado' }],
    breakdowns: [{ key: 'carrera', label: 'Desglose por carrera' }, { key: 'listado', label: 'Desglose por listado' }]
  });
  mountExplorer(root.querySelector('#dashboard-calendars'), {
    rows: pending.calendariosDetalle, value: () => 1, unit: 'calendarios faltantes', singular: 'calendario faltante', file: 'calendarios-academicos-faltantes', title: 'Calendarios académicos faltantes', pending: true, calendar: true,
    dimensions: [{ key: 'periodo', label: 'Periodo académico', display: value => value === 1 ? 'I' : 'II' }],
    columns: [{ key: 'periodoAcademico', label: pending.columnasCalendarios[0] }, { key: 'anio', label: 'Año' }, { key: 'periodo', label: 'Periodo académico', cell: value => value === 1 ? 'I' : 'II' }, state],
    visuals: [{ key: 'anio', label: 'Calendarios faltantes por año' }], matrices: [{ key: 'periodo', label: 'Matriz por año y periodo académico' }]
  });
}

function setupTabs(dashboard) {
  const activate = setupDashboardTabs(dashboard);
  dashboard.addEventListener('click', event => {
    const link = event.target.closest('[data-open-activity]');
    if (!link) return;
    activate(dashboard.querySelector('#project-tab-actividades'));
    const activity = dashboard.querySelector(`#dashboard-activity-${link.dataset.openActivity}`);
    activity.open = true;
    activity.querySelector('summary').focus({ preventScroll: true });
    activity.scrollIntoView({ block: 'start' });
  });
}

function renderDashboard(data) {
  return renderDashboardTabs(tabs, makePanels(data), 'project', 'Consultas del proyecto');
}

async function setupProjectsDashboard(section) {
  section.insertAdjacentHTML('beforeend', '<div class="project-dashboard" aria-busy="true"><p role="status">Cargando datos del proyecto…</p></div>');
  const root = section.querySelector('.project-dashboard');
  try {
    const response = await fetch(new URL('../../datos-proyecto-resoluciones-v3.json', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.version !== 3) throw new Error('Versión de datos inesperada');
    section.querySelector('#projectsTitle').textContent = data.titulo;
    root.innerHTML = renderDashboard(data);
    mountQueries(root, data);
    setupTabs(root);
  } catch (error) {
    root.innerHTML = '<p role="alert">No se pudieron cargar los datos del proyecto. Recarga la página para volver a intentarlo.</p>';
    console.error('Datos del proyecto de resoluciones', error);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

export { renderDashboard, setupProjectsDashboard };
