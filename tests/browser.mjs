import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { FLOWS } from '../js/data/flows.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const url = process.env.APP_URL || 'http://127.0.0.1:8000/flujograma-vista/';
const baseline = process.env.BASELINE_URL;
const projectData = JSON.parse(await readFile(new URL('../datos-proyecto-resoluciones-v3.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
await mkdir('test-results', { recursive: true });
const failures = [];
async function open(target, width, height, showAll = true) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.on('pageerror', error => failures.push(error.message));
  page.on('response', response => { if (response.url().startsWith(target) && response.status() >= 400) failures.push(response.url()); });
  // Compare deterministic local rendering, independent of external CDN availability.
  await page.route('**/*', route => [url, baseline].filter(Boolean).some(base => new URL(route.request().url()).origin === new URL(base).origin) ? route.continue() : route.abort());
  await page.goto(target);
  await page.waitForSelector('#flowsList .flow-card', { state: 'attached' });
  if (showAll && await page.locator('#flowsList .flow-card:visible').count() === 0) {
    const activeButton = page.locator('[data-flow-status="live"]');
    await activeButton.click();
    await activeButton.click();
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  return page;
}
async function snapshot(page, selector) {
  return page.locator(selector).evaluate(root => {
    const origin = root.getBoundingClientRect();
    return { html: root.innerHTML, layout: [root, ...root.querySelectorAll('*')].map(node => {
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return [node.tagName, r.width || r.height ? +(r.x-origin.x).toFixed(3) : 0, r.width || r.height ? +(r.y-origin.y).toFixed(3) : 0, r.width, r.height,
        Array.from(style).sort().map(key => key + ':' + style.getPropertyValue(key)).join(';')];
    }) };
  });
}

async function downloadCsv(page, root) {
  const downloadPromise = page.waitForEvent('download');
  await root.getByRole('button', { name: 'Exportar CSV' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function checkDashboard(page) {
  const dashboard = page.locator('#proyectos .project-dashboard');
  await dashboard.locator('#project-tab-resumen').waitFor();
  for (const [metric, value] of Object.entries({ activities: '4 de 4', 'student-resolutions': '2.481', 'schedule-resolutions': '1.963', received: '4.444', records: '26.441', pdf: '158', 'pending-rows': '346', 'pending-records': '26.683', calendars: '16' })) {
    assert.equal(await dashboard.locator(`[data-metric="${metric}"]`).textContent(), value);
  }
  assert.equal(await dashboard.locator('.dashboard-timeline li').count(), 9);
  assert.equal(await dashboard.locator('.dashboard-execution .progress-value').textContent(), '100%');
  await dashboard.locator('.dashboard-overview-activities button').first().click();
  assert.equal(await dashboard.locator('#dashboard-activity-1').evaluate(details => details.open), true);
  assert.deepEqual(await dashboard.locator('.dashboard-activity .progress-value').allTextContents(), ['100%', '100%', '100%', '100%']);
  assert.equal(await dashboard.locator('.dashboard-activity a').count(), 3);
  for (const resource of projectData.recursosReferencia) {
    const link = dashboard.locator(`#dashboard-activity-${resource.actividad} a`);
    assert.equal(await link.textContent().then(text => text.trim()), resource.etiquetaBoton);
    assert.equal(await link.getAttribute('href'), resource.url);
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
  }

  const select = (root, key, value) => root.locator(`select[name="${key}"]`).selectOption(value);
  const totals = root => root.locator('.dashboard-totals').textContent();
  const reset = root => root.getByRole('button', { name: 'Restablecer' }).click();
  const exportCsv = root => downloadCsv(page, root);

  await dashboard.locator('#project-tab-actividades').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await dashboard.locator('#project-tab-digitacion').getAttribute('aria-selected'), 'true');
  const records = dashboard.locator('#dashboard-records');
  assert.match(await totals(records), /359 filas · 34 años · 26\.441/);
  assert.equal(await records.locator('[data-explorer-table] tbody tr').count(), 15);
  await records.getByRole('button', { name: 'Siguiente' }).click();
  assert.match(await records.locator('.dashboard-pagination span').textContent(), /2 de 24/);
  assert.match(await totals(records), /26\.441/);
  await select(records, 'categoria', 'Trabajo colaborativo del equipo');
  assert.match(await totals(records), /7 años · 3\.701/);
  await select(records, 'desde', '2025');
  await select(records, 'hasta', '2026');
  await select(records, 'facultad', 'Medicina');
  await select(records, 'modalidad', 'Ingreso carrera');
  const match = projectData.registrosDigitados.detalle.filter(row => row.anio >= 2025 && row.anio <= 2026 && row.facultad === 'Medicina' && row.modalidad === 'Ingreso carrera');
  const matchTotal = match.reduce((sum, row) => sum + row.cantidad, 0).toLocaleString('es-ES', { useGrouping: 'always' });
  assert.ok((await totals(records)).includes(`${matchTotal} registros digitados`));
  const digitsCSV = await exportCsv(records);
  assert.equal(digitsCSV.split('\r\n').length, match.length + 1);
  assert.match(digitsCSV, /Trabajo colaborativo del equipo/);
  assert.doesNotMatch(digitsCSV, /Pendiente/);
  await reset(records);
  assert.match(await totals(records), /359 filas/);
  await records.getByRole('searchbox').fill('tecnologia medica');
  await select(records, 'orden', 'mayor');
  const technology = projectData.registrosDigitados.detalle.filter(row => row.facultad === 'Tecnología médica');
  assert.match(await totals(records), new RegExp(`^${technology.length} filas`));
  const max = Math.max(...technology.map(row => row.cantidad));
  assert.equal(await records.locator('[data-explorer-table] tbody tr').first().locator('.dashboard-numeric').innerText(), max.toLocaleString('es-ES', { useGrouping: 'always' }));
  await reset(records);

  await dashboard.locator('#project-tab-cronogramas').click();
  const pdf = dashboard.locator('#dashboard-schedules');
  assert.match(await totals(pdf), /13 filas · 13 años · 158/);
  await select(pdf, 'anio', '2019');
  assert.match(await totals(pdf), /22 PDF inventariados/);
  assert.match(await exportCsv(pdf), /CRONOGRAMA \/2019/);

  await dashboard.locator('#project-tab-equipo').click();
  assert.equal(await dashboard.locator('.dashboard-member').count(), 5);
  const collective = dashboard.locator('.dashboard-member--collective');
  await collective.locator('summary').click();
  assert.match(await collective.textContent(), /3\.701/);
  assert.equal(await collective.locator('.dashboard-member-details .project-person').count(), 4);

  await dashboard.locator('#project-tab-pendientes').click();
  const pending = dashboard.locator('#dashboard-documents');
  assert.match(await totals(pending), /346 filas · 31 años · 26\.683/);
  await select(pending, 'desde', '1987');
  await select(pending, 'hasta', '1987');
  await select(pending, 'carrera', 'TECNOLOGIA MEDICA');
  await select(pending, 'listado', 'INGRESO');
  assert.match(await totals(pending), /1 fila · 1 año · 99/);
  await pending.locator('[data-explorer-detail] > summary').click();
  await pending.locator('.dashboard-years details summary').first().click();
  assert.equal(await pending.locator('[data-explorer-detail] table .dashboard-status').first().innerText(), 'Pendiente');
  await pending.locator('[data-explorer-table] .dashboard-row-link').first().click();
  assert.equal(await pending.getByRole('dialog').locator('.dashboard-status').innerText(), 'Pendiente');
  await pending.getByRole('button', { name: 'Cerrar detalle' }).click();
  assert.match(await exportCsv(pending), /"99","Pendiente"/);

  const calendars = dashboard.locator('#dashboard-calendars');
  assert.match(await totals(calendars), /16 filas · 14 años · 16/);
  await select(calendars, 'anio', '2021');
  await select(calendars, 'periodo', '2');
  assert.match(await totals(calendars), /1 calendario faltante/);
  assert.match(await exportCsv(calendars), /"2021-2","2021","2","Pendiente"/);
  await calendars.getByText('Matriz por año y periodo académico', { exact: true }).first().click();
  assert.equal(await calendars.locator('[data-explorer-visuals] table .dashboard-status').count(), 1);
  await dashboard.locator('#project-tab-resumen').click();
  assert.equal(await dashboard.locator('.dashboard-execution .progress-value').textContent(), '100%');
}

async function checkNursingDashboard(page) {
  const section = page.locator('#digitalizacion-enfermeria');
  const tab = id => section.locator(`#nursing-tab-${id}`).click();
  const explorer = id => section.locator(`#nursing-explorer-${id}`);
  const totals = id => explorer(id).locator('.dashboard-totals').textContent();
  const filter = (id, name, value) => explorer(id).locator(`[name="${name}"]`).selectOption(value);
  await section.getByRole('tab', { name: 'Resumen general' }).waitFor();
  assert.match(await section.locator('#nursing-panel-resumen').innerText(), /Adriana Leonardo[\s\S]*12\.149[\s\S]*1\.730[\s\S]*10\.419/);
  assert.equal(await section.locator('.nursing-dial').getAttribute('aria-label'), '14,24 % de avance general');

  await tab('pregrado');
  assert.match(await totals('pregrado'), /8 filas · 6\.066 expedientes · 789 digitalizados · 5\.277 pendientes · 13,01 %/);
  await filter('pregrado', 'Inventario', 'Pregrado Escuela de Sanidad Naval');
  await explorer('pregrado').locator('.nursing-inventory summary').click();
  assert.match(await explorer('pregrado').locator('.nursing-inventory-body').innerText(), /100% digitalizado y control de calidad[\s\S]*8 completas/);
  assert.match(await downloadCsv(page, explorer('pregrado')), /"Pregrado Escuela de Sanidad Naval","789","8","789","0"/);

  await tab('posgrado');
  assert.match(await totals('posgrado'), /25 filas · 6\.083 expedientes · 941 digitalizados · 5\.142 pendientes · 15,47 % de avance · 3 completadas · 15 en ejecución · 7 sin iniciar/);
  assert.equal(await explorer('posgrado').locator('input[name="anio"]').count(), 0);
  await explorer('posgrado').getByRole('button', { name: 'Siguiente' }).click();
  assert.equal(await explorer('posgrado').locator('[data-explorer-table] tbody tr').count(), 10);
  assert.match(await totals('posgrado'), /25 filas/);
  await filter('posgrado', 'estadoVisual', 'Completada');
  await explorer('posgrado').locator('[name="avanceMin"]').fill('100');
  assert.match(await totals('posgrado'), /3 filas · 38 expedientes · 38 digitalizados · 0 pendientes · 100 %/);
  await explorer('posgrado').locator('[name="avanceMax"]').fill('99');
  assert.match(await totals('posgrado'), /rango de avance válido/);
  assert.equal(await explorer('posgrado').getByRole('button', { name: 'Exportar CSV' }).isDisabled(), true);

  await tab('cajas');
  assert.match(await totals('cajas'), /68 cajas identificadas · 5 completas · 8 parciales · 55 sin digitalizar · 63 pendientes de completar · 1 sin caja registrada/);
  const boxes = await downloadCsv(page, explorer('cajas'));
  assert.equal(new Set([...boxes.matchAll(/^"(\d+)"/gm)].map(match => match[1])).size, 68);
  await filter('cajas', 'Estado', 'Sin caja');
  assert.match(await totals('cajas'), /0 cajas identificadas[\s\S]*1 sin caja registrada[\s\S]*1 expediente/);
  await explorer('cajas').locator('[data-explorer-table] .dashboard-row-link').click();
  assert.match(await explorer('cajas').getByRole('dialog').innerText(), /Sin caja registrada/);
  await page.keyboard.press('Escape');

  await tab('mensual');
  assert.deepEqual(await explorer('mensual').locator('[name="Mes"] option').allTextContents(), ['Todos', 'Octubre', 'Noviembre']);
  assert.match(await totals('mensual'), /941[\s\S]*13\.966[\s\S]*48[\s\S]*14,84/);
  assert.match(await explorer('mensual').textContent(), /72,75 %[\s\S]*4,06 %/);
  await filter('mensual', 'Mes', 'Octubre');
  assert.match(await totals('mensual'), /345[\s\S]*6\.844[\s\S]*No informado[\s\S]*19,84/);
  const monthly = await downloadCsv(page, explorer('mensual'));
  assert.match(monthly, /"Octubre","345","6844",""/);
  assert.doesNotMatch(monthly, /Noviembre/);

  await tab('responsable');
  assert.match(await section.locator('#nursing-panel-responsable').innerText(), /Adriana Leonardo[\s\S]*Resultados consolidados del proyecto[\s\S]*Producción mensual reportada de posgrado/);

  await tab('pendientes');
  assert.match(await totals('pendientes'), /10 filas · 10\.419 expedientes pendientes · 128 cajas pendientes/);
  await filter('pendientes', 'Nivel', 'Posgrado');
  await filter('pendientes', 'orden', 'Expedientes pendientes-desc');
  assert.match(await totals('pendientes'), /3 filas · 5\.142 expedientes pendientes · 63 cajas pendientes/);
  assert.match(await explorer('pendientes').locator('[data-explorer-table] tbody tr').first().innerText(), /Cajas sin digitalizar[\s\S]*4\.964/);
  assert.match(await downloadCsv(page, explorer('pendientes')), /"Pendiente"/);

  await tab('control');
  assert.match(await section.locator('#nursing-panel-control').innerText(), /12\.150[\s\S]*12\.149/);
  await explorer('origen').getByRole('searchbox').fill('traslado');
  assert.match(await totals('origen'), /1 fila del inventario de origen · 120 expedientes/);

  await tab('pregrado');
  assert.match(await totals('pregrado'), /789 expedientes · 789 digitalizados · 0 pendientes/);
  await tab('resumen');
  assert.equal(await section.locator('.nursing-dial').getAttribute('aria-label'), '14,24 % de avance general');
}

async function checkGantt(page) {
  const plan = page.locator('#plan-2027');
  const gantt = page.locator('#gantt');
  const timeline = gantt.locator('.gantt-scroll');
  const action = name => gantt.getByRole('button', { name, exact: true }).click();
  const filter = (name, value) => gantt.locator(`[name="${name}"]`).selectOption(value);
  await gantt.locator('.gantt-axis').waitFor();
  assert.equal(await plan.getByRole('link', { name: 'Ver plan 2027' }).count(), 0);
  assert.doesNotMatch(await plan.textContent(), /Capacitación archivística/);
  assert.match(await gantt.locator('[data-gantt-count]').textContent(), /17 actividades · 9 en el cronograma · 8 sin fechas/);
  assert.equal(await timeline.locator('.gantt-bar').count(), 5);
  assert.equal(await timeline.locator('[data-activity-row="plan-02"]').count(), 1);
  assert.equal(await timeline.locator('.gantt-month-mark').count(), 2);
  assert.equal(await gantt.locator('[data-undated]').count(), 8);
  assert.equal(await timeline.getByText('Culminada · 100 %', { exact: true }).count(), 4);
  assert.equal(await timeline.getByText('Avance no reportado', { exact: true }).count(), 4);
  assert.equal(await timeline.locator('[data-activity-row^="res-"] .gantt-bar').count(), 0);
  const marker = timeline.locator('[data-activity-row="res-01"] button.gantt-marker').first();
  await marker.click();
  const dialog = gantt.getByRole('dialog');
  assert.match(await dialog.innerText(), /Sin fecha documentada/);
  assert.match(await dialog.innerText(), /Recepción de 2076 resoluciones/);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.match(await gantt.locator('.gantt-alerts').innerText(), /Posible solapamiento de responsabilidades[\s\S]*Adriana Leonardo[\s\S]*28\/04\/2027 – 28\/05\/2027/);
  const segments = timeline.locator('.gantt-axis-line').last().locator('span');
  assert.equal(await segments.count(), 15);
  const widths = await segments.evaluateAll(cells => cells.slice(0, 2).map(cell => Number.parseFloat(cell.style.width)));
  assert.ok(Math.abs(widths[0] / widths[1] - 31 / 30) < 0.0001);
  await filter('escala', 'semana');
  assert.ok(await segments.count() > 60);
  await filter('escala', 'trimestre');
  assert.equal(await segments.count(), 5);
  await filter('vista', 'responsable');
  assert.ok(await timeline.locator('[data-activity-row="res-01"]').count() > 1);
  const csv = await downloadCsv(page, gantt);
  assert.equal(csv.split('\r\n').length, 18);
  await filter('personal', 'pendiente');
  assert.match(await gantt.locator('[data-gantt-count]').textContent(), /^2 actividades/);
  await gantt.locator('[name="desde"]').fill('2027-06-01');
  assert.match(await gantt.locator('[data-gantt-count]').textContent(), /^1 actividades/);
  await action('Restablecer filtros');
  await filter('estado', 'grupo:propuesta');
  assert.equal(await gantt.locator('[data-undated]').count(), 5);
  assert.equal(await timeline.locator('.gantt-bar').count(), 0);
  await action('Restablecer filtros');
  await action('Expandir todo');
  assert.equal(await gantt.locator('details[data-undated][open]').count(), 8);
  assert.match(await timeline.locator('[data-activity-row="plan-02"] .gantt-inline').innerText(), /6\.066[\s\S]*6\.083[\s\S]*345[\s\S]*596/);
  await action('Contraer todo');
  assert.equal(await gantt.locator('details[data-undated][open]').count(), 0);
  await page.clock.setFixedTime(new Date('2026-12-03T02:00:00Z'));
  await action('Ir a hoy');
  assert.match(await gantt.locator('[data-gantt-period]').textContent(), /Hoy en Lima: 02\/12\/2026/);
  await page.clock.setFixedTime(new Date('2029-01-03T14:00:00Z'));
  await action('Ver periodo completo');
  assert.equal(await timeline.locator('.gantt-today').count(), 0);
  await action('Ir a hoy');
  assert.match(await gantt.locator('[data-gantt-period]').textContent(), /01\/01\/2029 – 31\/01\/2029/);
  await action('Ver periodo completo');
  await page.clock.setFixedTime(new Date());
  await plan.locator('#plan-02 > summary').click();
  assert.match(await plan.locator('#plan-02').innerText(), /564\.000 hojas[\s\S]*14,24 %[\s\S]*1\.730[\s\S]*10\.419/);
  await plan.locator('#plan-02').getByRole('link', { name: 'Ver en Gantt' }).click();
  assert.equal(await gantt.locator('[name="actividad"]').inputValue(), 'plan-02');
  assert.match(await dialog.innerText(), /14,24 %[\s\S]*6\.066[\s\S]*6\.083[\s\S]*345[\s\S]*596/);
  await dialog.getByRole('link', { name: 'Ver en el Plan de Trabajo' }).click();
  assert.ok(page.url().endsWith('#plan-02'));
  await action('Restablecer filtros');
}

try {
  for (const [width, height] of [[1440,900],[1024,768],[768,1024],[390,844]].filter(([w]) => !process.env.VIEWPORT_WIDTH || w === Number(process.env.VIEWPORT_WIDTH))) {
    const page = await open(url, width, height);
    assert.equal(await page.locator('.flow-card').count(), 6);
    await page.evaluate(() => [3,4,5,6].forEach(n => { document.querySelector(`#flujo-${n}`).open = true; }));
    await page.locator('#plan-01').waitFor();
    assert.equal(await page.locator('#plan-2027 .plan-2027-card').count(), 13);
    for (const n of [3,4,5,6]) {
      const flow = page.locator(`#flujo-${n}`);
      assert.equal(await flow.evaluate(node => node.classList.contains('flow-card--soft-muted')),true);
      const mutedTarget = [4,5].includes(n) ? flow.locator(':scope > summary') : flow;
      assert.equal(await mutedTarget.evaluate(node => getComputedStyle(node).opacity),'0.34');
    }
    assert.equal(await page.locator('#flujo-5 .flow-body-inner--soft-muted:not(.flow-body-inner--step-05)').first().evaluate(node => getComputedStyle(node).opacity),'0.34');
    assert.equal(await page.locator('#flujo-5 .flow-body-inner--step-05').evaluate(node => getComputedStyle(node).opacity),'1');
    assert.equal(await page.locator('#flujo-5 [data-step-id="f5s5"]').evaluate(node => getComputedStyle(node).opacity),'1');
    assert.equal(await page.locator('.organization-card').count(),4);
    const planCards = page.locator('#plan-2027 .plan-2027-card');
    const planCardTops = await planCards.evaluateAll(nodes => nodes.slice(0,2).map(node => node.getBoundingClientRect().top));
    if (width >= 768) assert.ok(Math.abs(planCardTops[0] - planCardTops[1]) < 1, 'Actividades 01 y 02 comienzan alineadas');
    assert.equal(await page.locator('#plan-2027 [data-plan-category="calendarizada"]').count(), 5);
    assert.equal(await page.locator('#plan-2027 [data-plan-category="sin_calendarizar"]').count(), 3);
    assert.equal(await page.locator('#plan-2027 [data-plan-category="propuesta"]').count(), 5);
    assert.equal(await page.locator('#plan2027Title').textContent(),'Plan de Trabajo Diciembre 2026-2027');
    assert.equal(await page.locator('.plan-2027-card .plan-2027-stage').count(),0);
    assert.equal(await page.locator('#organization').getByText('Consultar 13 funciones').count(),1);
    assert.equal(await page.locator('#organization').count(),1);
    assert.equal(await page.locator('#equipo #organization').count(),0);
    assert.equal(await page.locator('main > #flujos + section#proyectos + section#digitalizacion-enfermeria + #plan-2027').count(),1);
    assert.equal(await page.locator('main > #plan-2027 + section#gantt + #organization + #equipo').count(),1);
    assert.deepEqual(await page.locator('.nav-links a').allTextContents(),['Flujos','Proyectos','Digitalización','Plan 2027','Gantt','Organigrama','Equipo']);
    const projectNav = page.locator('.nav-links a[href="#proyectos"]');
    const projectLink = width >= 768 ? projectNav : page.locator('.kpi-card[href="#proyectos"]');
    if (width === 1440) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'smooth');
    }
    await projectLink.click();
    await page.waitForFunction(() => {
      const section = document.getElementById('proyectos');
      const title = section.querySelector('h2').getBoundingClientRect();
      const aligned = Math.abs(section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop)) < 3;
      return location.hash === '#proyectos' && aligned && title.top >= document.querySelector('.site-nav').getBoundingClientRect().bottom && title.bottom <= innerHeight;
    });
    assert.equal(await projectNav.getAttribute('aria-current'), 'location');
    if (width === 1440) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#project-tab-resumen').waitFor();
    assert.equal(await page.locator('#proyectos [role="tab"]').count(), 6);
    if (width === 390) {
      for (const tab of ['actividades', 'digitacion', 'cronogramas', 'equipo', 'pendientes']) {
        await page.locator(`#project-tab-${tab}`).click();
        if (tab === 'actividades') await page.locator('#dashboard-activity-1 > summary').click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Desbordamiento en ${tab}`);
      }
    }
    const nursingNav = page.locator(width >= 768 ? '.nav-links a[href="#digitalizacion-enfermeria"]' : '.nursing-nav-mobile');
    await nursingNav.click();
    await page.waitForFunction(() => {
      const heading = document.querySelector('#nursingTitle').getBoundingClientRect();
      return location.hash === '#digitalizacion-enfermeria' && heading.top >= document.querySelector('.site-nav').getBoundingClientRect().bottom && heading.bottom < innerHeight;
    });
    assert.equal(await nursingNav.getAttribute('aria-current'), 'location');
    const nursing = page.locator('#digitalizacion-enfermeria');
    await nursing.getByRole('tab', { name: 'Resumen general' }).waitFor();
    assert.equal(await nursing.getByRole('tab').count(), 8);
    if (width === 390) {
      for (const tab of ['pregrado', 'posgrado', 'cajas', 'mensual', 'responsable', 'pendientes', 'control']) {
        await nursing.locator(`#nursing-tab-${tab}`).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Desbordamiento de enfermería en ${tab}`);
      }
    }
    const ganttNav = page.locator(width >= 768 ? '.nav-links a[href="#gantt"]' : '.gantt-nav-mobile');
    await ganttNav.click();
    await page.waitForFunction(() => {
      const heading = document.querySelector('#ganttTitle').getBoundingClientRect();
      return location.hash === '#gantt' && heading.top >= document.querySelector('.site-nav').getBoundingClientRect().bottom && heading.bottom < innerHeight;
    });
    assert.equal(await ganttNav.getAttribute('aria-current'), 'location');
    assert.equal(await page.locator('#gantt .gantt-scroll').evaluate(track => track.scrollWidth > track.clientWidth), true);
    assert.equal(await page.locator('.nav-links a[href="#organization"]').count(),1);
    assert.equal(await page.locator('#organization h2#organizationTitle').textContent(),'Organigrama funcional');
    if (width >= 768) {
      await page.locator('.nav-links a[href="#organization"]').click();
      assert.ok(Math.abs(await page.locator('#organization').evaluate(n => n.getBoundingClientRect().top) - 86) < 3);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const text of ['Ver organigrama','PROYECTO','CONSOLIDADO CAJAS']) {
      const link = page.getByRole('link',{name:text, exact:true});
      assert.equal(await link.getAttribute('target'),'_blank');
      assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
      assert.match(await link.getAttribute('href'), /^https:\/\/(docs|drive)\.google\.com\//);
      await link.focus();
      assert.equal(await link.evaluate(n => n === document.activeElement),true);
    }
    await page.locator('.organization-card summary').first().click();
    assert.equal(await page.locator('.organization-card details[open]').count(),1);
    await page.locator('.organization-card summary').first().click();
    if (baseline) {
      const before = await open(baseline, width, height);
      // Compare each protected flow independently of added sections below the map.
      await page.addStyleTag({content: '.site-nav, .back-top, .skip-link { visibility: hidden; }'});
      await before.addStyleTag({content: '.site-nav, .back-top, .skip-link { visibility: hidden; }'});
      await page.mouse.move(0,0);
      await before.mouse.move(0,0);
      for (const n of [2]) {
        const selector = '#flujo-' + n;
        const current = await snapshot(page,selector), original = await snapshot(before,selector);
        if (JSON.stringify(current)!==JSON.stringify(original)) {
          await writeFile('test-results/current.json',JSON.stringify(current));
          await writeFile('test-results/original.json',JSON.stringify(original));
        }
        assert.ok(JSON.stringify(current) === JSON.stringify(original), `datos/DOM/estilos/geometría flujo ${n}, ${width}`);
        const a = await before.locator(selector).screenshot({animations:'disabled'});
        const b = await page.locator(selector).screenshot({animations:'disabled'});
        await writeFile(`test-results/before-${width}-flow-${n}.png`, a);
        await writeFile(`test-results/after-${width}-flow-${n}.png`, b);
        const maxDifference = await page.evaluate(async ({a,b}) => {
          async function pixels(encoded) {
            const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
            const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            const canvas = document.createElement('canvas'); canvas.width=bitmap.width; canvas.height=bitmap.height;
            const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap,0,0);
            return ctx.getImageData(0,0,canvas.width,canvas.height).data;
          }
          const [x,y] = await Promise.all([pixels(a),pixels(b)]);
          if(x.length!==y.length) return 255;
          let max=0; for(let i=0;i<x.length;i++) max=Math.max(max,Math.abs(x[i]-y[i]));
          return max;
        }, {a:a.toString('base64'),b:b.toString('base64')});
        // Up to 3/255 for Chromium raster rounding; DOM/style/geometry must match exactly.
        assert.ok(maxDifference <= 3, `regresión visual flujo ${n}, ${width}: diferencia máxima ${maxDifference}`);
      }
      await before.close();
    }
    await page.close();
    console.log(`OK responsive y comparación ${width}×${height}`);
  }
  const page = await open(url, 1440, 900, false);
  await checkDashboard(page);
  await checkNursingDashboard(page);
  await checkGantt(page);
  const projects = page.locator('#proyectos');
  assert.deepEqual(await projects.locator(':scope > *').evaluateAll(children => children.map(child => child.classList[0])), ['section-head', 'project-dashboard']);
  assert.equal(await projects.locator('.project-card, a[href*="buscador-secretaria-general-mockup"]').count(), 0);
  assert.doesNotMatch(await projects.textContent(), /Proyecto 02|Sistema de Búsqueda|Pendiente por revisión|Buscador MVP/);
  assert.equal(await page.locator('#flowsEyebrowCount').innerText(), '6');
  assert.equal(await page.locator('#indexCount').innerText(), '0/6');
  assert.equal(await page.locator('#menu-process [data-value="proyectos"]').count(), 0);
  assert.equal(await page.locator('#flowIndexList .index-link').count(), 6);
  const visibleFlows = page.locator('#flowsList .flow-card:visible');
  for (const [status, ids] of [['live', [1, 2, 5]], ['inactive', [3, 4, 6]]]) {
    await page.locator(`[data-flow-status="${status}"]`).click();
    assert.deepEqual(await visibleFlows.evaluateAll(cards => cards.map(card => Number(card.dataset.flow))), ids);
    assert.deepEqual(await page.locator('#flowIndexList .index-link:visible').evaluateAll(links => links.map(link => Number(link.dataset.flowLink))), ids);
    assert.equal(await page.locator('#indexCount').innerText(), '3/6');
    assert.equal(await page.locator('#resultsNote').innerText(), '3 de 6 procesos visibles');
    await page.locator('#expandAll').click();
    assert.ok(await visibleFlows.evaluateAll(cards => cards.every(card => card.open)));
    await page.locator('#collapseAll').click();
    assert.ok(await visibleFlows.evaluateAll(cards => cards.every(card => !card.open)));
    assert.equal(await projects.locator('.project-dashboard').isVisible(), true);
  }
  await page.locator('[data-flow-status="inactive"]').click();
  assert.equal(await page.locator('#indexCount').innerText(), '6/6');
  await page.locator('#collapseAll').click();
  assert.equal(await page.locator('.flow-card[open]').count(), 0);
  await page.locator('#expandAll').click();
  assert.equal(await page.locator('.flow-card[open]').count(), 6);
  // Every rendered step button, including owner/number overrides and decision routes.
  const steps = await page.locator('[data-step-id]').evaluateAll(nodes => nodes.map(n => ({ id:n.dataset.stepId, owner:n.dataset.owner, n:n.dataset.n })));
  for (const step of steps) {
    await page.evaluate(step => {
      const button = [...document.querySelectorAll('[data-step-id]')].find(n => n.dataset.stepId === step.id && n.dataset.owner === step.owner && n.dataset.n === step.n);
      button.click();
    }, step);
    assert.equal(await page.locator('#stepDialog').evaluate(d => d.open), true);
    await page.locator('#dialogClose').click();
  }
  await page.locator('#systemsDialogTrigger').click();
  assert.equal(await page.locator('#stepDialog').evaluate(d => d.open), true);
  await page.locator('#stepDialog a[href="#proyectos"]').first().click();
  await page.waitForURL('**/#proyectos');
  assert.equal(await page.locator('#stepDialog').evaluate(d => d.open), false);
  await page.locator('#trigger-process').click();
  await page.locator('[data-filter="process"][data-value="solicitudes"]').click();
  assert.equal(await visibleFlows.count(), 1);
  await page.locator('#resetFilters').click();
  assert.equal(await visibleFlows.count(), 6);
  await page.locator('[data-person-filter="adriana"]').click();
  assert.ok(await visibleFlows.count() < 6);
  await page.locator('#resetFilters').click();
  await page.locator('#trigger-people').click();
  await page.locator('[data-filter="people"][data-value="yesely"]').click();
  await page.locator('[data-filter="people"][data-value="lucero"]').click();
  await page.locator('#trigger-systems').click();
  await page.locator('[data-filter="systems"][data-value="imaging"]').click();
  await page.locator('[data-filter="systems"][data-value="sheets"]').click();
  const expected = FLOWS.filter(f => f.people.some(id => ['yesely','lucero'].includes(id)) && f.systems.some(id => ['imaging','sheets'].includes(id))).map(f => f.n);
  assert.deepEqual(await page.locator('.flow-card:not([hidden])').evaluateAll(nodes => nodes.map(n => Number(n.dataset.flow))), expected);
  await page.locator('#resetFilters').click();
  await page.locator('[data-goto-flow]').first().click();
  assert.equal(await page.locator('#flujo-2').evaluate(d => d.open), true);
  const shell = page.locator('[data-track-shell]').filter({ has: page.locator('[data-track-next]:not([disabled])') }).first();
  assert.ok(await shell.count());
  const track = shell.locator('.flow-track');
  await shell.locator('[data-track-next]').click();
  await page.waitForTimeout(100);
  assert.ok(await track.evaluate(t => t.scrollLeft > 0));
  await page.locator('#collapseAll').click();
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('.flow-card[open]').count(), 6);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('.flow-card[open]').count(), 0);
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('.organization-card details li').last().evaluate(n => n.getBoundingClientRect().height > 0));
  assert.equal(await page.locator('#plan-2027 .plan-2027-card').count(), 13);
  await page.pdf({ path: 'test-results/flows.pdf', printBackground: true });
  if (baseline) {
    const printed = await open(url,1440,900);
    const before = await open(baseline,1440,900);
    for (const target of [printed,before]) {
      await target.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      await target.emulateMedia({ media:'print' });
      await target.mouse.move(0,0);
    }
    for (const n of [2]) {
      assert.ok(JSON.stringify(await snapshot(printed,'#flujo-'+n)) === JSON.stringify(await snapshot(before,'#flujo-'+n)), `impresión intacta flujo ${n}`);
    }
    await printed.close();
    await before.close();
  }
  assert.deepEqual(failures, []);
  console.log(`OK dashboards de resoluciones y Enfermería, filtros, CSV, navegación, ${steps.length} tarjetas operativas y PDF`);
} finally { await browser.close(); }
