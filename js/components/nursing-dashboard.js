import { PEOPLE } from '../data/people.js';
import { esc } from '../utils/helpers.js';
import { renderDashboardTabs, setupDashboardTabs } from './dashboard-tabs.js';
import { badge, boxSegments, fileSegments, fraction, metricCards, monthlyCharts, monthlyMetrics, mountBoxes, mountMonthly, mountPending, mountPosgrado, mountPregrado, mountSource, rowColumns } from './nursing-queries.js';
import { amount, format, percent, percentage, table } from './project-explorer.js';
import { avatar } from './visuals.js';

const tabs = [
  ['resumen', 'Resumen general'], ['pregrado', 'Pregrado'], ['posgrado', 'Posgrado'], ['cajas', 'Cajas Iron Mountain'],
  ['mensual', 'Avance mensual'], ['responsable', 'Responsable'], ['pendientes', 'Plan de pendientes'], ['control', 'Control documental']
];
const levels = [['Pregrado', 'pregrado'], ['Posgrado', 'posgrado'], ['Total general', 'total']];
const fileRate = (digital, files) => percent(percentage(digital, files));
const notes = text => `<p class="dashboard-note">${esc(text)}</p>`;

function personBadge(name) {
  const profile = Object.keys(PEOPLE).find(id => PEOPLE[id].name === name);
  return `<span class="project-person">${profile ? avatar(profile, 'avatar--md') : '<span class="avatar avatar--md" style="--av:var(--gold-deep)">AL</span>'}${esc(name)}</span>`;
}

function comparison(resumen, boxesOnly = false) {
  const fields = [
    ['Expedientes operativos', row => row.expedientes], ['Digitalizados', row => row.digitalizados], ['Pendientes', row => row.pendientes],
    ['Avance de digitalización', row => fileRate(row.digitalizados, row.expedientes)],
    ['Porcentaje pendiente', row => fileRate(row.pendientes, row.expedientes)]
  ];
  const boxes = [
    ['Cajas Iron Mountain', row => row.cajasIM], ['Completas', row => row.cajasCompletas], ['Parciales', row => row.cajasParciales], ['Sin digitalizar o sin iniciar', row => row.cajasSinIniciar],
    ['Cajas con expedientes digitalizados', row => row.cajasConDigitalizados], ['Cajas pendientes de completar', row => row.cajasPendientes], ['Avance de cajas completas', row => fileRate(row.cajasCompletas, row.cajasIM)]
  ];
  const entries = [...(boxesOnly ? [] : fields), ...boxes].map(([label, get]) => Object.assign({ label }, Object.fromEntries(levels.map(([, key]) => [key, get(resumen[key])]))));
  if (!boxesOnly) {
    const { pregrado, posgrado } = resumen.expedientesSinCaja;
    entries.push({ label: 'Expedientes pendientes sin caja identificados', pregrado: pregrado ?? 'No disponible', posgrado, total: posgrado });
  }
  return table(boxesOnly ? 'Comparación de cajas por nivel' : 'Indicadores por nivel', [{ key: 'label', label: 'Indicador' }, ...levels.map(([label, key]) => amount(key, label))], entries);
}

function summary(data) {
  const { proyecto, resumen, avanceMensual, pregrado, posgrado } = data;
  const totals = resumen.total;
  const advance = percentage(totals.digitalizados, totals.expedientes);
  return `<section class="dashboard-panel nursing-overview" aria-labelledby="nursing-overview-title">
    <div class="dashboard-panel-heading"><h3 id="nursing-overview-title">Avance de la digitalización</h3>${badge(proyecto.estado, 'pending')}</div>
    <div class="project-progress dashboard-execution" style="--p:${advance}">
      <span class="progress-dial nursing-dial" role="img" aria-label="${percent(advance)} de avance general"><span class="progress-value">${percent(advance)}</span></span>
      <div class="progress-main"><strong class="progress-title">${percent(advance)} de avance general</strong>
        <div class="progress-track" aria-hidden="true"><span></span></div><p>${format(totals.digitalizados)} de ${format(totals.expedientes)} expedientes operativos</p></div>
      <div class="nursing-owner"><small>Responsable del trabajo realizado</small>${personBadge(proyecto.responsableTrabajoReportado.nombre)}</div>
    </div>
    ${metricCards([['Expedientes operativos', totals.expedientes], ['Expedientes digitalizados', totals.digitalizados], ['Expedientes pendientes', totals.pendientes],
      ['Porcentaje pendiente', fileRate(totals.pendientes, totals.expedientes)], ['Cajas Iron Mountain', totals.cajasIM], ['Cajas completamente digitalizadas', totals.cajasCompletas],
      ['Cajas parcialmente digitalizadas', totals.cajasParciales], ['Cajas sin digitalizar o sin iniciar', totals.cajasSinIniciar], ['Cajas con expedientes digitalizados', totals.cajasConDigitalizados],
      ['Cajas pendientes de completar', totals.cajasPendientes], ['Avance de cajas completas', fileRate(totals.cajasCompletas, totals.cajasIM)],
      ['Hojas escaneadas de posgrado', avanceMensual.acumulado['Hojas escaneadas']], ['Especialidades de posgrado', posgrado.especialidades.length], ['Inventarios de pregrado', pregrado.detalle.length]])}
  </section><section class="dashboard-panel" aria-labelledby="nursing-comparison-title"><h3 id="nursing-comparison-title">Pregrado y posgrado</h3>
    <div class="nursing-card-grid">${levels.slice(0, 2).map(([label, key]) => {
      const row = resumen[key];
      return `<div class="dashboard-subpanel"><h4>${label} · ${fileRate(row.digitalizados, row.expedientes)}</h4>${fileSegments(row.digitalizados, row.pendientes, label)}</div>`;
    }).join('')}</div>${comparison(resumen)}</section>`;
}

function levelHeader(title, row, other, criterion) {
  return `<h3>${title}</h3>${notes(criterion)}${metricCards([['Expedientes operativos', row.Expedientes], ['Digitalizados', row.Digitalizados], ['Pendientes', row.Pendientes],
    ['Avance', fileRate(row.Digitalizados, row.Expedientes)], ...other])}`;
}

function boxesPanel(resumen) {
  return `<section class="dashboard-panel"><h3>Cajas Iron Mountain por nivel</h3>
    <div class="nursing-card-grid">${levels.map(([label, key]) => {
      const row = resumen[key];
      return `<div class="dashboard-subpanel"><h4>${label} · ${format(row.cajasIM)} cajas</h4>${boxSegments(row.cajasCompletas, row.cajasParciales, row.cajasSinIniciar, label)}</div>`;
    }).join('')}</div>${comparison(resumen, true)}</section><h3>Detalle de posgrado</h3>
    ${notes('El expediente sin caja registrada forma parte del inventario operativo. El inventario de pregrado solo contiene cantidades de cajas por grupo.')}
    <div id="nursing-explorer-cajas"></div>`;
}

function responsible({ proyecto, resumen, avanceMensual }) {
  const { nombre, alcance } = proyecto.responsableTrabajoReportado;
  const { expedientes, digitalizados, pendientes } = resumen.total;
  return `<section class="dashboard-panel"><h3>Responsable del trabajo realizado</h3><div class="nursing-profile">${personBadge(nombre)}</div>
    <p>${esc(proyecto.titulo)}</p>${notes(alcance)}
    <h4>Resultados consolidados del proyecto</h4>${metricCards([['Expedientes operativos', expedientes], ['Digitalizados', digitalizados], ['Pendientes', pendientes], ['Avance general', fileRate(digitalizados, expedientes)]])}
  </section><section class="dashboard-panel"><h3>Producción mensual reportada de posgrado</h3>${metricCards(monthlyMetrics([avanceMensual.acumulado]))}
    ${monthlyCharts(avanceMensual.detalle)}${notes('La producción mensual de pregrado no está disponible.')}</section>`;
}

function pendingPanel({ resumen, planPendientes, posgrado }) {
  const { pregrado, posgrado: postgraduate } = resumen;
  const totals = planPendientes.total;
  return `<h3>Plan de pendientes</h3>${notes('Responsable por asignar. ' + planPendientes.criterio)}
    ${metricCards([['Expedientes pendientes', totals['Expedientes pendientes']], ['Cajas pendientes de completar', totals['Cajas pendientes']],
      ['Expedientes pendientes de pregrado', pregrado.pendientes], ['Expedientes pendientes de posgrado', postgraduate.pendientes],
      ['Cajas pendientes de pregrado', pregrado.cajasPendientes], ['Cajas pendientes de posgrado', postgraduate.cajasPendientes], ['Expediente sin caja registrada', posgrado.expedientesSinCaja.Expedientes]])}
    ${notes('La tabla muestra la participación sobre el plan completo. Los gráficos distribuyen la carga de la selección.')}
    <div id="nursing-explorer-pendientes"></div>`;
}

function controlPanel({ conciliacion, inventarioOrigen2024 }) {
  const [pre, post, overall] = conciliacion.detalle;
  return `<section class="dashboard-panel"><h3>Conciliación del inventario</h3>
    ${table('Inventario original y total operativo', rowColumns(pre), [pre, post], undefined, overall)}${notes(post.Nota)}
  </section><section class="dashboard-panel"><h3>Incidencias y observaciones</h3>
    <div class="nursing-card-grid">${conciliacion.observaciones.map(({ tema, detalle }) => {
      const quantity = /(?:^Cantidad: |corrigió )(\d+)/.exec(detalle)?.[1];
      return `<details class="dashboard-panel nursing-inventory"><summary><span>${esc(tema)}</span>${quantity ? ` <b>${esc(quantity)}</b>` : ''}</summary><div class="nursing-inventory-body"><p>${esc(detalle)}</p></div></details>`;
    }).join('')}</div>
  </section><section class="dashboard-panel"><h3>Inventario de origen 2024</h3>${notes('Referencia histórica de las cifras de origen. Estas cantidades ya están representadas en la conciliación del inventario.')}
    ${metricCards([['Expedientes en el inventario de origen', inventarioOrigen2024.total['Total expedientes']], ['Cajas de origen', inventarioOrigen2024.total['Cajas únicas (IM)']]])}
    <div id="nursing-explorer-origen"></div></section>`;
}

function panels(data) {
  const { pregrado, posgrado, avanceMensual } = data;
  const pre = pregrado.total;
  return [summary(data),
    `${levelHeader('Inventarios de pregrado', pre, [['Cajas Iron Mountain', pre['Cajas IM']], ['Cajas completas', pre['Cajas completas']], ['Cajas sin iniciar', pre['Cajas sin iniciar']]], pregrado.criterio)}<div id="nursing-explorer-pregrado"></div>`,
    `${levelHeader('Especialidades de posgrado', posgrado.totalEspecialidades, [['Especialidades', posgrado.especialidades.length]], posgrado.criterio)}<div id="nursing-explorer-posgrado"></div>`,
    boxesPanel(data.resumen), `<h3>Avance mensual de posgrado</h3>${notes('El año del reporte no está indicado. La producción mensual de pregrado no está disponible. Los expedientes escaneados corresponden a los digitalizados del inventario de posgrado.')}
      ${notes(avanceMensual.criterios[0])}<div id="nursing-explorer-mensual"></div>`,
    responsible(data), pendingPanel(data), controlPanel(data)];
}

async function setupNursingDashboard(section) {
  const root = section.querySelector('.project-dashboard');
  try {
    const response = await fetch(new URL('../../datos-digitalizacion-enfermeria.json', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    section.querySelector('h2').textContent = data.proyecto.titulo;
    root.innerHTML = renderDashboardTabs(tabs, panels(data), 'nursing', 'Consultas de digitalización de enfermería');
    setupDashboardTabs(root);
    mountPregrado(root.querySelector('#nursing-explorer-pregrado'), data.pregrado);
    mountPosgrado(root.querySelector('#nursing-explorer-posgrado'), data.posgrado);
    mountBoxes(root.querySelector('#nursing-explorer-cajas'), data.posgrado);
    mountMonthly(root.querySelector('#nursing-explorer-mensual'), data.avanceMensual);
    mountPending(root.querySelector('#nursing-explorer-pendientes'), data.planPendientes);
    mountSource(root.querySelector('#nursing-explorer-origen'), data.inventarioOrigen2024);
  } catch (error) {
    root.innerHTML = '<p role="alert">No se pudieron cargar los datos de digitalización. Recarga la página para volver a intentarlo.</p>';
    console.error('Datos de digitalización de enfermería', error);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

export { setupNursingDashboard };
