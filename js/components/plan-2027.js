import { PLAN_2027 } from '../data/plan-2027.js';
import { esc, pad2 } from '../utils/helpers.js';

const displayDate = date => date.split('-').reverse().join('/');
const day = date => Date.parse(`${date}T00:00:00Z`);
const start = day('2026-10-20');
const span = day('2027-11-25') - start;

export function renderPlan2027() {
  document.getElementById('plan-2027').innerHTML = `
    <div class="section-head">
      <div><span class="section-eyebrow">Programación del Archivo</span><h2 id="plan2027Title">Plan de Trabajo Diciembre 2026-2027</h2><p>Seis actividades programadas. Las metas y fechas de culminación son estimaciones de la fuente; no indican avance real ni se actualizan automáticamente.</p></div>
      <a class="project-link" href="https://docs.google.com/document/d/1V9FOa9wd4dI9xsDxYoXxPxBvf7UBf-qA/edit?usp=drive_link&amp;ouid=113476078554077449725&amp;rtpof=true&amp;sd=true" target="_blank" rel="noopener noreferrer">Ver plan 2027 <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
    </div>
    <p class="plan-2027-note">FAMED: Facultad de Medicina · FAENF: Facultad de Enfermería · FAEST: Facultad de Estomatología · FAMEE: Facultades Integradas.</p>
    <div class="plan-2027-stage-row"><span class="status-pill status-pill--live plan-2027-stage-pill">Etapa 1</span></div>
    <div class="plan-2027-grid">${PLAN_2027.map(activity => `
      <article class="plan-2027-card">
        <button class="plan-2027-toggle" type="button" aria-expanded="false" aria-controls="plan-activity-content-${activity.id}" aria-label="Expandir actividad ${pad2(activity.id)}">
          <span><span class="section-eyebrow">Actividad ${pad2(activity.id)}</span><span class="plan-2027-title" id="plan-activity-${activity.id}" role="heading" aria-level="3">${esc(activity.title)}</span></span>
          <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
        </button>
        <div class="plan-2027-content" id="plan-activity-content-${activity.id}" inert>
        <dl>${activity.metrics.map(metric => `<div><dt>${esc(metric.label)}</dt><dd>${esc(metric.value)}</dd></div>`).join('')}
          <div><dt>Duración estimada</dt><dd>${esc(activity.duration)}</dd></div>
          <div><dt>Inicio programado</dt><dd><time datetime="${activity.start}">${displayDate(activity.start)}</time></dd></div>
          <div><dt>Culminación estimada</dt><dd><time datetime="${activity.end}">${displayDate(activity.end)}</time></dd></div>
        </dl>
        <div class="plan-2027-period" role="img" aria-label="Periodo programado del ${displayDate(activity.start)} al ${displayDate(activity.end)}; no representa avance" style="--plan-start:${100*(day(activity.start)-start)/span}%;--plan-span:${100*(day(activity.end)-day(activity.start))/span}%"><span></span></div>
        <p class="plan-2027-scale">Periodo programado · octubre 2026 — noviembre 2027</p>
        </div>
      </article>`).join('')}</div>`;

  const container = document.getElementById('plan-2027');
  container.addEventListener('click', event => {
    const button = event.target.closest('.plan-2027-toggle');
    if (!button || !container.contains(button)) return;
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!expanded));
    button.setAttribute('aria-label', `${expanded ? 'Expandir' : 'Contraer'} ${button.querySelector('.section-eyebrow').textContent.toLowerCase()}`);
    const content = document.getElementById(button.getAttribute('aria-controls'));
    content.inert = expanded;
    button.closest('.plan-2027-card').classList.toggle('is-expanded', !expanded);
  });
}
