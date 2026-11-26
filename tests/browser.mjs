import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { FLOWS } from '../js/data/flows.js';
import { mkdir, writeFile } from 'node:fs/promises';
const url = process.env.APP_URL || 'http://127.0.0.1:8000/flujograma-vista/';
const baseline = process.env.BASELINE_URL;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
await mkdir('test-results', { recursive: true });
const failures = [];
async function open(target, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.on('pageerror', error => failures.push(error.message));
  page.on('response', response => { if (response.url().startsWith(target) && response.status() >= 400) failures.push(response.url()); });
  // Compare deterministic local rendering, independent of external CDN availability.
  await page.route('**/*', route => [url, baseline].filter(Boolean).some(base => new URL(route.request().url()).origin === new URL(base).origin) ? route.continue() : route.abort());
  await page.goto(target);
  await page.waitForSelector('#flowsList .flow-card');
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

try {
  for (const [width, height] of [[1440,900],[1024,768],[768,1024],[390,844]].filter(([w]) => !process.env.VIEWPORT_WIDTH || w === Number(process.env.VIEWPORT_WIDTH))) {
    const page = await open(url, width, height);
    assert.equal(await page.locator('.flow-card').count(), 7);
    await page.evaluate(() => [3,4,5,6,7].forEach(n => { document.querySelector(`#flujo-${n}`).open = true; }));
    assert.equal(await page.locator('.plan-2027-card').count(),6);
    for (const n of [3,4,5,6]) {
      const flow = page.locator(`#flujo-${n}`);
      assert.equal(await flow.evaluate(node => node.classList.contains('flow-card--soft-muted')),true);
      const mutedTarget = [4,5].includes(n) ? flow.locator(':scope > summary') : flow;
      assert.equal(await mutedTarget.evaluate(node => getComputedStyle(node).opacity),'0.34');
    }
    assert.equal(await page.locator('#flujo-5 .flow-body-inner--soft-muted:not(.flow-body-inner--step-05)').first().evaluate(node => getComputedStyle(node).opacity),'0.34');
    assert.equal(await page.locator('#flujo-5 .flow-body-inner--step-05').evaluate(node => getComputedStyle(node).opacity),'1');
    assert.equal(await page.locator('#flujo-5 [data-step-id="f5s5"]').evaluate(node => getComputedStyle(node).opacity),'1');
    const activityPanels = page.locator('#flujo-7 .project-card--detail .project-progress');
    assert.equal(await activityPanels.count(),3);
    const project1 = page.locator('#flujo-7 .project-card--detail');
    const project2 = page.locator('#flujo-7 .project-card--soft-muted');
    assert.equal(await project2.count(),1);
    assert.deepEqual(await project2.evaluate(card => {
      const style = getComputedStyle(card);
      return [style.opacity, style.filter];
    }), ['0.34', 'saturate(0.35)']);
    assert.equal(await project1.evaluate(card => getComputedStyle(card).opacity), '1');
    assert.equal(await page.locator('#flujo-7 .flow-footer').count(),0);
    assert.ok(await page.locator('#flujo-1 .flow-footer').count());
    const mockup = project2.getByRole('link', { name: 'Mockup' });
    assert.equal(await mockup.getAttribute('target'),'_blank');
    assert.equal(await mockup.getAttribute('href'),'./mockups/buscador-secretaria-general-mockup.html');
    assert.equal(await page.locator('#flujo-7 .project-card--detail .project-time').innerText().then(text => text.includes('78.33%')), true);
    assert.deepEqual(await activityPanels.evaluateAll(nodes => nodes.map(node => Number(node.dataset.progress))),[85,85,80]);
    assert.deepEqual((await activityPanels.locator(':scope > .progress-dial > .progress-value').allTextContents()).map(value => value.replace(/\s/g,'')),['85%','85%','80%']);
    await activityPanels.evaluateAll(nodes => nodes.forEach(node => node.querySelectorAll('.progress-track span').forEach(track => track.getAnimations().forEach(animation => animation.finish()))));
    const miniDials = page.locator('#flujo-7 .project-card--detail .progress-dial--mini');
    assert.equal(await miniDials.count(),5);
    assert.deepEqual((await miniDials.locator('.progress-value').allTextContents()).map(value => value.replace(/\s/g,'')),['100%','100%','100%','100%','85%']);
    assert.equal(await page.locator('#flujo-7 .project-card--detail .project-progress-context').filter({hasText:'Avance global calculado'}).count(),0);
    assert.equal(await page.locator('#flujo-7 .project-card--detail .project-foot').count(),0);
    assert.equal(await page.locator('#flujo-7 .project-card--detail .project-foot-actions--standalone .close-date').innerText(),'Pendiente');
    assert.ok(await page.locator('#flujo-7 .project-card--detail .project-person').getByText('Sebastián Huaman').count());
    assert.equal(await page.locator('#flujo-7 .project-card--detail [data-step-id="f7s3b"]').getAttribute('data-people'),'klaudia,sebastian');
    const panelMetrics = await activityPanels.evaluateAll(nodes => nodes.map(node => {
      const panel = node.getBoundingClientRect();
      const track = node.querySelector('.progress-track span');
      return { visible: getComputedStyle(node).display !== 'none' && panel.width > 0 && panel.height > 0,
        p: getComputedStyle(node).getPropertyValue('--p').trim(),
        trackWidth: track.getBoundingClientRect().width,
        trackTotal: track.parentElement.getBoundingClientRect().width };
    }));
    assert.ok(panelMetrics.every(metric => metric.visible));
    assert.deepEqual(panelMetrics.map(metric => Number(metric.p)),[85,85,80]);
    assert.ok(Math.abs(panelMetrics[0].trackWidth / panelMetrics[0].trackTotal - .85) < .02, `Actividad 01: ${panelMetrics[0].trackWidth}/${panelMetrics[0].trackTotal}`);
    assert.ok(Math.abs(panelMetrics[1].trackWidth / panelMetrics[1].trackTotal - .85) < .02, `Actividad 02: ${panelMetrics[1].trackWidth}/${panelMetrics[1].trackTotal}`);
    assert.ok(Math.abs(panelMetrics[2].trackWidth / panelMetrics[2].trackTotal - .80) < .02, `Actividad 03: ${panelMetrics[2].trackWidth}/${panelMetrics[2].trackTotal}`);
    assert.equal(await page.locator('#flujo-7').getByText('04/12/2026 · estimada, no confirmada').count(),1);
    assert.ok(await page.locator('#flujo-7').getByText('85% del total · Queda pendiente contabilizar los años 2025-2026').count());
    assert.equal(await page.locator('.organization-card').count(),4);
    const planCards = page.locator('.plan-2027-card');
    const planCardTops = await planCards.evaluateAll(nodes => nodes.slice(0,2).map(node => node.getBoundingClientRect().top));
    if (width >= 768) assert.ok(Math.abs(planCardTops[0] - planCardTops[1]) < 1, 'Actividades 01 y 02 comienzan alineadas');
    const stagePill = page.locator('.plan-2027-stage-pill');
    assert.equal(await stagePill.getAttribute('class'), 'status-pill status-pill--live plan-2027-stage-pill');
    assert.equal(await stagePill.evaluate(node => node.parentElement.classList.contains('plan-2027-stage-row') && !node.closest('.plan-2027-card')), true);
    assert.equal(await stagePill.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(248, 184, 0)');
    assert.equal(await stagePill.evaluate(node => getComputedStyle(node).fontSize), '11px');
    assert.equal(await page.locator('#plan2027Title').textContent(),'Plan de Trabajo Diciembre 2026-2027');
    assert.equal(await page.locator('.plan-2027-card .plan-2027-stage').count(),0);
    assert.equal(await page.locator('#organization').getByText('Consultar 13 funciones').count(),1);
    assert.equal(await page.locator('#organization').count(),1);
    assert.equal(await page.locator('#equipo #organization').count(),0);
    assert.equal(await page.locator('main > #plan-2027 + #organization + #equipo').count(),1);
    assert.deepEqual(await page.locator('.nav-links a').allTextContents(),['Flujos','Proyectos','Plan 2027','Organigrama','Equipo']);
    assert.equal(await page.locator('.nav-links a[href="#organization"]').count(),1);
    assert.equal(await page.locator('#organization h2#organizationTitle').textContent(),'Organigrama funcional');
    if (width >= 768) {
      await page.locator('.nav-links a[href="#organization"]').click();
      assert.ok(Math.abs(await page.locator('#organization').evaluate(n => n.getBoundingClientRect().top) - 86) < 3);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const text of ['Ver organigrama','Ver plan 2027']) {
      const link = page.getByRole('link',{name:text, exact:true});
      assert.equal(await link.getAttribute('target'),'_blank');
      assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
      assert.ok((await link.getAttribute('href')).startsWith('https://docs.google.com/document/d/'));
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
  const page = await open(url, 1440, 900);
  await page.locator('#collapseAll').click();
  assert.equal(await page.locator('.flow-card[open]').count(), 0);
  await page.locator('#expandAll').click();
  assert.equal(await page.locator('.flow-card[open]').count(), 7);
  // Every rendered step button, including owner/number overrides and decision routes.
  const steps = await page.locator('[data-step-id]').evaluateAll(nodes => nodes.map(n => ({ id:n.dataset.stepId, owner:n.dataset.owner, n:n.dataset.n })));
  for (const step of steps) {
    await page.evaluate(step => {
      const button = [...document.querySelectorAll('[data-step-id]')].find(n => n.dataset.stepId === step.id && n.dataset.owner === step.owner && n.dataset.n === step.n);
      button.click();
    }, step);
    assert.equal(await page.locator('#stepDialog').evaluate(d => d.open), true);
    if (step.id === 'f7s3b') {
      const dialogText = await page.locator('#dialogContent').innerText();
      assert.match(dialogText,/Klaudia/);
      assert.match(dialogText,/Con apoyo de Sebastián Huaman/);
    }
    await page.locator('#dialogClose').click();
  }
  await page.locator('#systemsDialogTrigger').click();
  assert.equal(await page.locator('#stepDialog').evaluate(d => d.open), true);
  await page.keyboard.press('Escape');
  await page.locator('#trigger-process').click();
  await page.locator('[data-filter="process"][data-value="solicitudes"]').click();
  assert.ok(await page.locator('.flow-card:not([hidden])').count() < 7);
  await page.locator('#resetFilters').click();
  assert.equal(await page.locator('.flow-card:not([hidden])').count(), 7);
  await page.locator('[data-person-filter="adriana"]').click();
  assert.ok(await page.locator('.flow-card:not([hidden])').count() < 7);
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
  assert.equal(await page.locator('#flujo-7 .project-card--detail .project-progress-context').filter({hasText:'Avance global calculado'}).count(),0);
  const project2 = page.locator('#flujo-7 .project-card--soft-muted');
  assert.deepEqual(await project2.evaluate(card => {
    const style = getComputedStyle(card);
    return [style.opacity, style.filter];
  }), ['0.34', 'saturate(0.35)']);
  const projectSummary = page.locator('#flujo-7 > summary');
  if (!(await page.locator('#flujo-7').evaluate(flow => flow.open))) await projectSummary.click();
  await project2.hover();
  assert.equal(await project2.evaluate(card => getComputedStyle(card).opacity), '0.66');
  await page.mouse.move(0, 0);
  await project2.getByRole('link', { name: 'Mockup' }).focus();
  assert.equal(await project2.evaluate(card => getComputedStyle(card).opacity), '1');
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  assert.equal(await project2.evaluate(card => getComputedStyle(card).opacity), '0.34');
  await page.locator('#trigger-people').click();
  await page.locator('[data-filter="people"][data-value="sebastian"]').click();
  assert.equal(await project2.evaluate(card => getComputedStyle(card).opacity), '0.34');
  await page.locator('#resetFilters').click();
  assert.equal(await project2.evaluate(card => getComputedStyle(card).opacity), '0.34');
  await page.locator('#trigger-people').click();
  await page.locator('[data-filter="people"][data-value="sebastian"]').click();
  assert.equal(await page.locator('#flujo-7 .project-card--detail').isVisible(),true);
  assert.equal(await page.locator('#flujo-7 [data-step-id="f7s3b"]').getAttribute('data-people'),'klaudia,sebastian');
  await page.locator('#resetFilters').click();
  assert.equal(await page.locator('#flujo-7 .project-card--detail a.project-link').getAttribute('href'), 'https://docs.google.com/presentation/d/1cul4C7aiWsmqsD9W3auSDhQepUWVlfKimMdJ8FWLjYk/edit?usp=sharing');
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
  assert.equal(await page.locator('.flow-card[open]').count(), 7);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('.flow-card[open]').count(), 0);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('#flujo-7 .project-card--detail .project-progress').count(),3);
  assert.deepEqual(await page.locator('#flujo-7 .project-card--detail .project-progress').evaluateAll(nodes => nodes.map(node => Number(node.dataset.progress))),[85,85,80]);
  assert.ok(await page.locator('.organization-card details li').last().evaluate(n => n.getBoundingClientRect().height > 0));
  assert.equal(await page.locator('.plan-2027-card').count(),6);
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
  console.log(`OK ${steps.length} tarjetas, filtros, equipo, modal, enlaces, scroll, expandir/contraer y PDF`);
} finally { await browser.close(); }
