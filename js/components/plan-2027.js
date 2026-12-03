import { PEOPLE } from '../data/people.js';
import { esc, pad2 } from '../utils/helpers.js';
import { dateLabel } from './work-plan-data.js';
import { amount, chart, format, percent, percentage, table } from './project-explorer.js';
import { avatar } from './visuals.js';

const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const profileByName = new Map(Object.entries(PEOPLE).map(([id, person]) => [normalize(person.name), id]));
const links = { '#proyectos': 'Ver proyecto de resoluciones', '#digitalizacion-enfermeria': 'Ver proyecto' };
const dates = (start, end) => `${dateLabel(start)} – ${dateLabel(end)}`;
const duration = activity => activity.duracionDiasLaborablesDeclarada ? `${activity.duracionDiasLaborablesDeclarada} días laborables` : activity.duracionDeclarada ?? 'Por definir';
const listedMetrics = entries => `<dl class="work-metrics">${entries.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
const metric = item => [item.concepto, item.unidad === '%' ? percent(item.valor) : `${format(item.valor)} ${item.unidad}`];
const originLink = href => `<a class="project-link" href="${esc(href)}">${links[href] ?? 'Ver en el Plan de Trabajo'} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>`;

function peopleList(people, fallback = 'Por definir', roles = false) {
  if (!people.length) return `<span class="work-muted">${esc(fallback)}</span>`;
  return `<ul class="work-people">${people.map(person => `<li>${avatar(profileByName.get(normalize(person.nombre)), 'avatar--xs')}<span>${esc(person.nombre)}${roles && person.rol ? `<small>${esc(person.rol)}</small>` : ''}</span></li>`).join('')}</ul>`;
}

function peopleAvatars(people) {
  return people.length ? `<span class="avatar-stack avatar-stack--sm" aria-hidden="true">${people.map(person => avatar(profileByName.get(normalize(person.nombre)))).join('')}</span>` : '';
}

function progress(label, value) {
  return `<div class="work-progress"><strong>${esc(label)} · ${percent(value)}</strong><progress max="100" value="${value}" aria-label="${esc(label)}"></progress></div>`;
}

function nursingHistory(data) {
  const { source, nursing } = data;
  return source.gantt.produccionMensualFAENF.map(entry => ({ ...entry, production: nursing.avanceMensual.detalle.find(row => row.Mes === entry.mesOriginal) }));
}

function nursingDetail(data) {
  const { nursing } = data;
  const { total, pregrado, posgrado } = nursing.resumen;
  const levelRows = [['Pregrado', pregrado], ['Posgrado', posgrado]].map(([nivel, row]) => ({ nivel, total: row.expedientes, digitalizados: row.digitalizados, pendientes: row.pendientes, avance: percent(percentage(row.digitalizados, row.expedientes)) }));
  const months = nursingHistory(data).map(({ mesOriginal, responsable, production }) => ({ mes: mesOriginal, responsable, expedientes: production['Expedientes escaneados'], hojas: production['Hojas escaneadas'], cajas: production['Cajas procesadas reportadas'] ?? 'No informado' }));
  return `<section class="work-subpanel"><h4>Avance físico de FAENF</h4>${progress('Expedientes digitalizados', percentage(total.digitalizados, total.expedientes))}
    ${listedMetrics([['Expedientes operativos', format(total.expedientes)], ['Digitalizados', format(total.digitalizados)], ['Pendientes', format(total.pendientes)], ['Cajas completas', format(total.cajasCompletas)], ['Cajas parciales', format(total.cajasParciales)], ['Cajas sin iniciar', format(total.cajasSinIniciar)]])}
    ${table('Inventario por nivel', [{ key: 'nivel', label: 'Nivel' }, amount('total', 'Expedientes'), amount('digitalizados', 'Digitalizados'), amount('pendientes', 'Pendientes'), { key: 'avance', label: 'Avance físico' }], levelRows)}
    ${table('Producción mensual de posgrado', [{ key: 'mes', label: 'Mes' }, { key: 'responsable', label: 'Responsable' }, amount('expedientes', 'Expedientes escaneados'), amount('hojas', 'Hojas escaneadas'), amount('cajas', 'Cajas procesadas reportadas')], months)}
    <p>${format(nursing.avanceMensual.acumulado['Hojas escaneadas'])} hojas escaneadas en el reporte histórico de posgrado. Las hojas pendientes del plan se presentan por separado.</p>
    ${originLink('#digitalizacion-enfermeria')}</section>`;
}

function activityBody(activity, data) {
  const { indicadores = [], desglose, departamentos, observaciones = [], tablaOriginal } = activity;
  const sourceRows = tablaOriginal?.slice(1).map(([concepto, dato]) => ({ concepto, dato }));
  const localization = indicadores.find(item => item.unidad === '%');
  return `${indicadores.length ? listedMetrics(indicadores.map(metric)) : '<p>Cantidades y productividad por definir.</p>'}
    ${desglose ? `${table('Legajos por facultad', [{ key: 'facultad', label: 'Facultad' }, { key: 'nivel', label: 'Nivel' }, amount('cantidad', 'Cantidad'), { key: 'periodoDocumental', label: 'Periodo documental' }], desglose)}
      ${chart('Legajos por facultad', desglose.map(row => [row.facultad, row.cantidad]), desglose.reduce((total, row) => total + row.cantidad, 0))}` : ''}
    ${departamentos ? `<h4>Departamentos</h4><ul class="work-list">${departamentos.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : ''}
    ${localization ? progress('Localización documental', localization.valor) : ''}
    ${sourceRows ? `<div class="work-source-table">${table('Tabla original del plan', [{ key: 'concepto', label: tablaOriginal[0][0] }, { key: 'dato', label: tablaOriginal[0][1] }], sourceRows)}</div>` : ''}
    ${observaciones.length ? `<h4>Observaciones</h4><ul class="work-list">${observaciones.map(note => `<li>${esc(note)}</li>`).join('')}</ul>` : ''}
    ${activity.id === data.source.gantt.actividadFAENFRef ? nursingDetail(data) : ''}`;
}

function renderPlan2027(data, schedule) {
  const section = document.getElementById('plan-2027');
  const { plan } = data.source;
  const activities = schedule.filter(activity => activity.numero);
  const groups = plan.categorias.map(category => ({ ...category, items: activities.filter(activity => activity.categoria === category.id) }));
  const staffing = activities.filter(activity => activity.inicioPlan && !activity.responsables.length).length;
  section.innerHTML = `<div class="section-head"><div><span class="section-eyebrow">Programación del Archivo</span><h2 id="plan2027Title">${esc(data.source.tituloPlan)}</h2>
    <p>${esc(plan.notas[0])}</p></div></div>
    ${listedMetrics([['Actividades e iniciativas', activities.length], ['Calendarizadas', groups[0].items.length], ['Pendientes de calendarización', groups[1].items.length], ['Propuestas por evaluar', groups[2].items.length], ['Calendarizadas con personal por asignar', staffing]])}
    ${groups.map(group => `<section class="work-plan-group"><h3>${esc(group.titulo)}</h3><div class="plan-2027-grid">${group.items.map(activity => {
      const fallback = activity.personasRequeridas ? 'Responsable por asignar' : 'Por definir';
      return `<details class="plan-2027-card work-plan-card work-plan-card--${activity.tipo}" id="${activity.id}" data-plan-category="${group.id}">
        <summary><span class="section-eyebrow">Actividad ${pad2(activity.numero)}</span><span class="plan-2027-title">${esc(activity.titulo)}</span>
        <span class="work-badge work-badge--${activity.tipo}">${esc(activity.estado)}</span>${activity.inicioPlan ? `<span class="work-card-period">${dates(activity.inicioPlan, activity.finEstimado)} · ${duration(activity)}</span>` : ''}</summary>
        <div class="work-plan-detail">${listedMetrics([['Inicio programado', dateLabel(activity.inicioPlan)], ['Culminación estimada', dateLabel(activity.finEstimado)], ['Duración estimada', duration(activity)], ['Personas requeridas', activity.personasRequeridas ?? 'Por definir']])}
        ${peopleList(activity.responsables, fallback, true)}${activityBody(activity, data)}
        <a href="#gantt" class="project-link" data-gantt-link="${activity.id}">Ver en Gantt <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a></div></details>`;
    }).join('')}</div></section>`).join('')}`;
}

export { activityBody, dates, duration, listedMetrics, nursingDetail, nursingHistory, originLink, peopleAvatars, peopleList, progress, renderPlan2027 };
