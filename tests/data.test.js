import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOWS, PROCESS_OPTIONS, FAENF_SILABOS_LANE, SPECIAL_PROJECTS } from '../js/data/flows.js';
import { PEOPLE } from '../js/data/people.js';
import { SYSTEMS } from '../js/data/systems.js';
import { STEP_MAP } from '../js/data/catalog.js';
import { filteredFlows, state } from '../js/services/filters.js';
import { renderFlow } from '../js/components/flow-card.js';
import { renderStepCard } from '../js/components/step-card.js';

test('seis flujos operativos, catálogos y referencias válidas', () => {
  assert.deepEqual(FLOWS.map(f => f.n), [1, 2, 3, 4, 5, 6]);
  assert.equal(PROCESS_OPTIONS.length, 7);
  assert.ok(FAENF_SILABOS_LANE);
  const sources = [...FLOWS, SPECIAL_PROJECTS];
  const ids = sources.flatMap(f => (f.steps || []).map(s => s.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const f of sources) {
    f.people.forEach(id => assert.ok(PEOPLE[id], id));
    f.systems.forEach(id => assert.ok(SYSTEMS[id], id));
    for (const s of f.steps || []) {
      assert.ok(PEOPLE[s.owner], s.id);
      (s.systems || []).forEach(id => assert.ok(SYSTEMS[id], id));
      if (s.linkFlow) assert.ok(FLOWS.some(f => f.n === s.linkFlow));
    }
  }
  function references(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['mainSteps', 'stepIds'].includes(key) || (key === 'steps' && child.every(s => typeof s === 'string'))) {
        child.forEach(id => assert.ok(STEP_MAP[id], id));
      } else if (key === 'linkStep') assert.ok(STEP_MAP[child], child);
      else references(child);
    }
  }
  references(sources);
});

test('filtros individuales y todas las combinaciones de proceso, persona y sistema', () => {
  state.flowStatus = 'all';
  for (const process of PROCESS_OPTIONS.map(p => p.value)) {
    for (const person of [null, ...Object.keys(PEOPLE)]) {
      for (const system of [null, ...Object.keys(SYSTEMS)]) {
        state.process = process;
        state.people = new Set(person ? [person] : []);
        state.systems = new Set(system ? [system] : []);
        const expected = FLOWS.filter(f => (process === 'all' || f.groups.includes(process)) && (!person || f.people.includes(person)) && (!system || f.systems.includes(system)));
        assert.deepEqual(filteredFlows(), expected);
      }
    }
  }
  state.process = 'all'; state.people.clear(); state.systems.clear();
  assert.equal(filteredFlows().length, 6);
  state.flowStatus = 'none';
});

test('clasificación de flujos activos e inactivos', t => {
  const previousStatus = state.flowStatus;
  t.after(() => { state.flowStatus = previousStatus; });

  state.flowStatus = 'live';
  assert.deepEqual(filteredFlows().map(flow => flow.n), [1, 2, 5]);

  state.flowStatus = 'inactive';
  assert.deepEqual(filteredFlows().map(flow => flow.n), [3, 4, 6]);
});

test('sección de proyectos sin tarjeta de flujo y Proyecto 02 atenuado', () => {
  const [project1, project2] = SPECIAL_PROJECTS.projects;
  const project1Html = renderProjectDetail(project1);
  const project2Html = renderProjectCompact(project2);
  const projectsHtml = renderDashboard(projectData);
  const flow1Html = renderFlow(FLOWS.find(flow => flow.n === 1));
  const css = readFileSync(new URL('../css/components.css', import.meta.url), 'utf8');

  assert.equal(project2.visualModifier, 'soft-muted');
  assert.match(project2Html, /class="project-card project-card--soft-muted"/);
  assert.match(project1Html, /class="project-card project-card--detail"/);
  assert.doesNotMatch(project1Html, /project-card--soft-muted/);
  assert.match(css, /#proyectos \.project-card--soft-muted\s*\{\s*opacity:\s*\.34;\s*filter:\s*saturate\(\.35\)/);
  assert.match(css, /#proyectos \.project-card--soft-muted:hover\s*\{\s*opacity:\s*\.66;\s*filter:\s*saturate\(\.70\)/);
  assert.match(css, /#proyectos \.project-card--soft-muted:focus-within\s*\{\s*opacity:\s*1;\s*filter:\s*saturate\(1\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*project-card--soft-muted\s*\{\s*transition:\s*none/);
  assert.doesNotMatch(projectsHtml, /flow-card|flow-footer|Flujo 07|Proyecto 01: avance global calculado/);
  assert.match(projectsHtml, /role="tablist"/);
  assert.doesNotMatch(projectsHtml, /78\.33%/);
  assert.match(flow1Html, /flow-footer/);
  assert.match(project1Html, /78\.33%/);
  assert.match(project1Html, /project-foot/);
  assert.match(project2Html, /project-foot/);
});

test('asociaciones de Sebastian en Proyecto 01 y paso 3B', () => {
  const project1 = SPECIAL_PROJECTS.projects[0];
  const step3b = SPECIAL_PROJECTS.steps.find(step => step.id === 'f7s3b');
  const projectHtml = renderProjectDetail(project1);
  const stepHtml = renderStepCard(step3b);
  const project1Card = projectHtml.match(/<article class="project-card[^>]+data-people="([^"]+)"/);

  assert.deepEqual(project1.people, ['yomira', 'grace', 'klaudia', 'sebastian']);
  assert.ok(project1Card?.[1].split(',').includes('sebastian'));
  assert.match(projectHtml, /class="project-person"[^>]*>[\s\S]*?Sebastián Huaman/);
  assert.deepEqual(step3b.support, ['sebastian']);
  assert.match(stepHtml, /data-people="klaudia,sebastian"/);
  assert.match(stepHtml, /Sebastián Huaman/);
  assert.match(projectHtml, /Klaudia y Sebastián · Base de datos · listados editables en Excel/);
});

// Línea base anterior a esta actualización: commit 99930cc.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { axisCells } from '../js/components/gantt-axis.js';
import { markersFor } from '../js/components/gantt-view.js';
import { day, makeSchedule } from '../js/components/work-plan-data.js';
import { ORGANIZATION } from '../js/data/organization.js';
import { renderProjectCompact, renderProjectDetail, renderProjectProgress } from '../js/components/project-card.js';
import { renderDashboard } from '../js/components/project-dashboard.js';
import { RESOLUTION_TYPES } from '../js/components/dialog.js';
const original = JSON.parse(readFileSync(new URL('./fixtures/preserved.json', import.meta.url)));
const projectData = JSON.parse(readFileSync(new URL('../datos-proyecto-resoluciones-v3.json', import.meta.url)));
const nursingData = JSON.parse(readFileSync(new URL('../datos-digitalizacion-enfermeria.json', import.meta.url)));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('Enfermería conserva las ocho hojas y concilia expedientes, cajas y producción sin duplicarlos', () => {
  const { proyecto, resumen, pregrado, posgrado, avanceMensual, planPendientes, conciliacion, inventarioOrigen2024, hojasFuente } = nursingData;
  const total = (rows, key) => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  const keys = ['Expedientes', 'Digitalizados', 'Pendientes'];
  const figures = rows => keys.map(key => total(rows, key));
  const rate = (digital, files) => (100 * digital / files).toFixed(2);
  const compare = (sheet, rows) => {
    const keys = hojasFuente[sheet].filas[4];
    assert.deepEqual(rows.map(row => keys.map(key => row[key])), hojasFuente[sheet].filas.slice(5, 5 + rows.length));
  };
  assert.equal(proyecto.responsableTrabajoReportado.nombre, 'Adriana Leonardo');
  assert.equal(Object.keys(hojasFuente).length, 8);
  compare('Resumen consolidado', resumen.indicadoresOriginales);
  assert.equal(pregrado.detalle.length, 8);
  assert.equal(posgrado.especialidades.length, 25);
  compare('Pregrado', pregrado.detalle);
  compare('Posgrado especialidades', posgrado.especialidades);
  compare('Posgrado cajas', [...posgrado.cajas, posgrado.expedientesSinCaja]);
  compare('Avance mensual', avanceMensual.detalle);
  compare('Plan de pendientes', planPendientes.detalle);
  compare('Conciliación y criterios', conciliacion.detalle);
  compare('Fuente inventario 2024', inventarioOrigen2024.detalle);
  assert.deepEqual(figures(pregrado.detalle), [6066, 789, 5277]);
  assert.deepEqual(figures(posgrado.especialidades), [6083, 941, 5142]);
  assert.deepEqual(figures([...posgrado.cajas, posgrado.expedientesSinCaja]), [6083, 941, 5142]);
  assert.deepEqual(figures([...pregrado.detalle, ...posgrado.especialidades]), [12149, 1730, 10419]);
  assert.deepEqual([resumen.total, resumen.pregrado, resumen.posgrado].map(row => rate(row.digitalizados, row.expedientes)), ['14.24', '13.01', '15.47']);
  assert.deepEqual(posgrado.especialidades.filter(row => row.Avance === 1).map(row => row.Expedientes), [20, 12, 6]);
  assert.equal(posgrado.especialidades.filter(row => row.Avance > 0 && row.Avance < 1).length, 15);
  assert.equal(posgrado.especialidades.filter(row => row.Avance === 0).length, 7);
  assert.equal(new Set(posgrado.cajas.map(row => row['N.º caja Iron Mountain'])).size, 68);
  assert.equal(pregrado.total['Cajas IM'] + posgrado.cajas.length, 141);
  assert.deepEqual(['Completa', 'Parcial', 'Sin digitalizar'].map(state => posgrado.cajas.filter(row => row.Estado === state).length), [5, 8, 55]);
  assert.equal(total(planPendientes.detalle, 'Cajas pendientes'), 128);
  assert.equal(total(planPendientes.detalle, 'Expedientes pendientes'), 10419);
  assert.equal(posgrado.expedientesSinCaja.Expedientes, 1);
  assert.deepEqual(['Expedientes escaneados', 'Hojas escaneadas', 'Cajas procesadas reportadas'].map(key => total(avanceMensual.detalle, key)), [941, 13966, 48]);
  assert.equal(avanceMensual.detalle[0]['Cajas procesadas reportadas'], null);
  assert.equal(avanceMensual.anio, null);
  assert.equal(inventarioOrigen2024.total['Total expedientes'] - resumen.total.expedientes, 1);
});

test('dashboard v3 conserva las filas de origen y separa ejecución, asignaciones y pendientes', () => {
  const { actividades, registrosDigitados: records, cronogramasPDF: pdf, documentacionPendiente: pending, hojasFuente, fuentes } = projectData;
  const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
  assert.deepEqual(actividades.map(activity => [activity.estado, activity.avance]), Array(4).fill(['Culminada', 100]));
  assert.deepEqual(actividades.slice(0, 2).map(activity => total(activity.bloques, 'cantidad')), [2481, 1963]);
  assert.equal(total(actividades.slice(0, 2), 'totalRecibido'), 4444);
  assert.equal(records.detalle.length, 359);
  assert.equal(new Set(records.detalle.map(row => row.anio)).size, 34);
  assert.deepEqual(records.detalle.map(row => [row.anio, row.facultad, row.modalidad, row.cantidad]), hojasFuente[fuentes.registros]['Hojas con registros'].slice(4));
  assert.deepEqual(records.porAnio.map(row => [row.anio, row.cantidad]), hojasFuente[fuentes.registros]['Totales por año'].slice(4).filter(row => typeof row[0] === 'number'));
  assert.equal(total(records.detalle, 'cantidad'), 26441);
  assert.deepEqual(records.asignacionesPorAnio.map(entry => entry.registrosEnAniosAsignados), [16607, 4258, 1123, 752, 3701]);
  for (const entry of records.asignacionesPorAnio) {
    assert.equal(total(records.detalle.filter(row => row.responsablePorAnioAsignado === entry.responsable), 'cantidad'), entry.registrosEnAniosAsignados);
  }
  assert.equal(total(records.asignacionesPorAnio, 'registrosEnAniosAsignados'), 26441);
  assert.equal(pdf.porAnio.length, 13);
  assert.equal(total(pdf.porAnio, 'cantidad'), 158);
  assert.deepEqual(pdf.porAnio.map(row => [row.anio, row.ruta, row.cantidad]), hojasFuente[fuentes.cronogramas]['Resumen por año'].filter(row => typeof row[0] === 'number'));
  assert.equal(pending.detalle.length, 346);
  assert.equal(new Set(pending.detalle.map(row => row.anio)).size, 31);
  assert.equal(total(pending.detalle, 'registros'), 26683);
  assert.deepEqual(pending.detalle.map(row => [row.carrera, row.listado, row.anio, row.registros]), hojasFuente[fuentes.pendientes]['Documentos pendientes'].slice(1));
  assert.equal(pending.calendariosDetalle.length, 16);
  assert.deepEqual(pending.calendariosDetalle.map(row => [row.periodoAcademico]), hojasFuente[fuentes.pendientes]['CALENDARIOS ACADEMICOS'].slice(1));
  assert.ok([...pending.detalle, ...pending.calendariosDetalle].every(row => row.estado === 'Pendiente'));
  assert.ok([...records.detalle, ...pdf.porAnio].every(row => !Object.hasOwn(row, 'estado')));
  assert.deepEqual(actividades.flatMap(activity => activity.recursos).map(resource => resource.actividad), [1, 3, 4]);
});
test('flujos 01–06, FAENF, personas, catálogos, pasos históricos y estructura autorizada del Proyecto 02', () => {
  FLOWS.forEach(flow => {
    const preservedFlow = { ...flow };
    delete preservedFlow.visualModifier;
    delete preservedFlow.flowStatus;
    assert.equal(hash(preservedFlow), original.flows[flow.n]);
  });
  assert.equal(hash(PEOPLE), original.people);
  assert.equal(hash(SYSTEMS), original.systems);
  assert.equal(hash(PROCESS_OPTIONS), original.processes);
  assert.equal(hash(FAENF_SILABOS_LANE), original.faenf);
  const project2 = { ...SPECIAL_PROJECTS.projects[1] };
  delete project2.visualModifier;
  assert.equal(hash(project2), original.project2);
  assert.equal(SPECIAL_PROJECTS.projects[1].mockup.url, './mockups/buscador-secretaria-general-mockup.html');
  assert.equal(SPECIAL_PROJECTS.projects[1].time, 'Pendiente por revisión');
  assert.equal(SPECIAL_PROJECTS.projects[1].foot, 'Pendiente por revisión');
  assert.equal(SPECIAL_PROJECTS.projects[1].timeNote, '');
  assert.equal(SPECIAL_PROJECTS.projects[1].status, 'Despliegue');
  assert.deepEqual(SPECIAL_PROJECTS.projects[1].phases.map(phase => phase.title), ['Fase 1 · Buscador MVP', 'Fase 2a · Ajustes e implementación', 'Fase 2b · Producción y despliegue']);
  const steps7 = structuredClone(SPECIAL_PROJECTS.steps);
  delete steps7.find(step => step.id === 'f7s3b').support;
  assert.equal(hash(steps7), original.steps7);
  assert.equal(hash(SPECIAL_PROJECTS.projects[0].link.label), hash(original.link ? 'Ver presentación' : ''));
});
test('Mockup del Proyecto 02 existe y se renderiza como enlace externo seguro', () => {
  const project = SPECIAL_PROJECTS.projects[1];
  const mockup = readFileSync(new URL('../mockups/buscador-secretaria-general-mockup.html', import.meta.url), 'utf8');
  const html = renderProjectDetail(project);
  assert.match(mockup, /<!doctype html>/i);
  assert.equal((html.match(/>Mockup<\/a>/g) || []).length, 1);
  assert.match(html, /href="\.\/mockups\/buscador-secretaria-general-mockup\.html" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-display/);
  assert.match(html, /Pendiente por revisión/);
  assert.doesNotMatch(html, /8–10 días|cierre objetivo: 10 días|Cierre objetivo: 10 días hábiles/);
});
test('Proyecto 01 con avance global promedio y tres avances específicos del reporte nuevo', () => {
  const project = SPECIAL_PROJECTS.projects[0];
  assert.equal(project.status, 'Finalizado');
  assert.equal(project.time, '78.33%');
  assert.equal(project.footStatus, 'Pendiente');
  assert.equal(project.progressContext, undefined);
  assert.deepEqual(project.activityProgress.map(activity => activity.percent), [85, 85, 80]);
  const renderedActivities = project.activityProgress.map(renderProjectProgress);
  assert.equal((renderedActivities[0].match(/Excel Index|Tipos de resoluciones/g) || []).length, 0);
  assert.equal((renderedActivities[1].match(/Excel Index|Tipos de resoluciones/g) || []).length, 0);
  assert.equal((renderedActivities[2].match(/Excel Index/g) || []).length, 1);
  assert.equal((renderedActivities[2].match(/Tipos de resoluciones/g) || []).length, 1);
  assert.match(renderedActivities[2], /https:\/\/drive\.google\.com\/drive\/u\/2\/folders\/1Tel4dZ2zFcSjjiIU_9gZ-yObuZjwrgYR/);
  assert.match(renderedActivities[2], /target="_blank" rel="noopener noreferrer"/);
  assert.deepEqual(RESOLUTION_TYPES.map(type => type.name), FLOWS[2].coverage.map(item => item.label));
  assert.deepEqual(RESOLUTION_TYPES[0].examples, ['Reincorporación o reinicio', 'Cambio de carrera', 'Traslado interno', 'Traslado externo', 'Ingreso por talento', 'Cambio de plan o carrera']);
  assert.equal((RESOLUTION_TYPES[0].examples.length), 6);
  assert.equal(project.link.url, 'https://docs.google.com/presentation/d/1cul4C7aiWsmqsD9W3auSDhQepUWVlfKimMdJ8FWLjYk/edit?usp=sharing');
  assert.equal(project.activityProgress[0].blocks[3].note, '1998–2024 · 85% del total · Queda pendiente contabilizar los años 2025-2026');
  assert.match(project.activityProgress[0].blocks[2].note, /6 resoluciones de 2002/);
  assert.match(project.activityProgress[1].blocks[0].note, /1\.936 resoluciones/);
  assert.match(project.activityProgress[2].title, /Consolidación del listado de alumnos/);
  assert.match(project.activityProgress[2].blocks[0].note, /610 resoluciones de alumnos ingresantes- Cantidad de registros extraídos aprox \+ 7000 registros/);
  assert.equal(project.activityProgress[2].blocks[2].note, 'Conglomerado de resoluciones, cartas y cronogramas de 1999–2024');
  assert.equal(project.estimatedEnd, '2026-12-04');
  const html = renderProjectDetail(project);
  const panels = [...html.matchAll(/<div class="project-progress [^"]*" style="--p:(\d+)" data-progress="(\d+)">/g)];
  assert.equal(panels.length, 3);
  assert.deepEqual(panels.map(([, cssValue, dataValue]) => [Number(cssValue), Number(dataValue)]), [[85,85],[85,85],[80,80]]);
  assert.equal((html.match(/class="progress-dial(?: progress-dial--mini)?"/g) || []).length, 8);
  assert.deepEqual([...html.matchAll(/class="progress-dial progress-dial--mini" style="--p:(\d+)"/g)].map(([, value]) => Number(value)), [100,100,100,100,85]);
  assert.equal((html.match(/class="progress-track"/g) || []).length, 3);
  assert.match(html, /Fecha estimada de término: 04\/12\/2026/);
  assert.doesNotMatch(html, /Avance global calculado por promedio simple/);
  assert.doesNotMatch(html, /class="project-foot"/);
  assert.match(html, /class="project-foot-actions project-foot-actions--standalone"[\s\S]*?Ver presentación[\s\S]*?Pendiente/);
  assert.doesNotMatch(html, /50 % reportado|15 % reportado|25 % reportado/);
  assert.ok(!SPECIAL_PROJECTS.duration.includes('2 proyectos activos'));
});
test('organigrama sin titulares inventados y con las funciones oficiales', () => {
  assert.deepEqual(ORGANIZATION.map(r => r.parent), [null, 'secretaria', 'supervisor', 'supervisor']);
  assert.deepEqual(ORGANIZATION.map(r => r.functions.length), [0, 12, 13, 7]);
  assert.equal(ORGANIZATION.find(r => r.id === 'auxiliar').functions[0], 'Recepción de documentos y verificación.');
  assert.ok(ORGANIZATION.every(r => !('person' in r)));
});
test('Plan y Gantt conservan fechas, duraciones, hitos y referencias sin duplicar proyectos', () => {
  const source = JSON.parse(readFileSync(new URL('../datos-plan-trabajo-gantt-2027.json', import.meta.url)));
  const data = { source, resolutions: projectData, nursing: nursingData };
  const schedule = makeSchedule(data);
  const calendar = schedule.filter(activity => activity.inicioPlan);
  const undated = schedule.filter(activity => !activity.inicio);
  const historical = schedule.filter(activity => activity.tipo === 'historico');
  assert.equal(source.plan.actividades.length, 13);
  assert.deepEqual(source.plan.categorias.map(group => source.plan.actividades.filter(activity => activity.categoria === group.id).length), [5, 3, 5]);
  assert.equal(undated.length, 8);
  assert.ok(undated.every(row => !row.inicio && !row.finEstimado));
  assert.equal(calendar.filter(activity => !activity.responsables.length).length, 2);
  assert.deepEqual(calendar.map(activity => [activity.inicio, activity.finEstimado, activity.duracionDiasLaborablesDeclarada]), [
    ['2026-12-04', '2027-04-27', 98], ['2026-10-20', '2027-11-25', 274], ['2027-04-28', '2027-05-28', 22],
    ['2027-04-28', '2027-05-18', 15], ['2027-04-28', '2027-08-31', 77]
  ]);
  assert.match(calendar[4].titulo, /\bFAEN\b/);
  assert.equal(calendar[0].responsables.map(person => person.nombre).join(', '), 'Klaudia Talledo, Yomira Diaz, Grace Guillen');
  const nursing = schedule.filter(activity => activity.id === source.gantt.actividadFAENFRef);
  assert.equal(nursing.length, 1);
  assert.equal(nursing[0].avance, 100 * nursingData.resumen.total.digitalizados / nursingData.resumen.total.expedientes);
  assert.equal(nursing[0].responsables[1].fechaIncorporacionConfirmada, null);
  assert.ok(calendar.filter(activity => activity !== nursing[0]).every(activity => activity.avance === null));
  assert.ok(historical.every(activity => activity.avance === 100 && !activity.finReal && !activity.duracionRealDias));
  const points = historical.flatMap(activity => markersFor(activity, data));
  assert.equal(new Set(points.map(marker => marker.from)).size, 9);
  assert.deepEqual(markersFor(nursing[0], data).map(marker => marker.to - marker.from), [31, 30]);
  assert.deepEqual(axisCells(day('2026-10-01'), day('2027-03-01'), 'mes').map(cell => cell.end - cell.start), [31, 30, 31, 31, 28]);
  assert.deepEqual(source.gantt.alertas[0].actividades, ['plan-02', 'plan-03']);
});
