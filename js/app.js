import { renderOrganization } from './components/organization.js';
import { renderPlan2027 } from './components/plan-2027.js';
import { renderGantt } from './components/gantt-2027.js';
import { loadWorkPlan, makeSchedule } from './components/work-plan-data.js';
import { setupDialog } from './components/dialog.js';
import { renderFlow } from './components/flow-card.js';
import { setupProjectsDashboard } from './components/project-dashboard.js';
import { setupNursingDashboard } from './components/nursing-dashboard.js';
import { renderTeam, renderKpiAvatars, renderFooterSystems, renderHeadCounts } from './components/team-card.js';
import { FLOWS } from './data/flows.js';
import { renderProcessMenu, renderPeopleMenu, renderSystemsMenu, applyFilters, setupFilterEvents } from './services/filters.js';
import { renderIndex, setActiveFlow, setupFlowEvents, setupObserver, setupTrackNav, setupChrome } from './services/navigation.js';
import { setupPrint } from './services/print.js';
import { setupHolidayEffect } from './services/holiday.js';
import { $ } from './utils/dom.js';

function init() {
  renderProcessMenu();
  renderPeopleMenu();
  renderSystemsMenu();
  renderKpiAvatars();
  renderIndex();
  renderHeadCounts();
  renderFooterSystems();
  $('#flowsList').innerHTML = FLOWS.map(renderFlow).join('');
  setupProjectsDashboard($('#proyectos'));
  setupNursingDashboard($('#digitalizacion-enfermeria'));
  renderTeam();
  renderOrganization();
  loadWorkPlan().then(data => {
    const schedule = makeSchedule(data);
    renderPlan2027(data, schedule);
    renderGantt(data, schedule);
  }).catch(error => {
    console.error('Plan de Trabajo y Gantt', error);
    for (const id of ['plan-2027', 'gantt']) {
      const message = document.getElementById(id).querySelector(':scope > p[role="status"]');
      if (message) message.textContent = 'No se pudieron cargar los datos. Recarga la página para volver a intentarlo.';
    }
  }).finally(() => {
    $('#plan-2027').setAttribute('aria-busy', 'false');
    $('#gantt').setAttribute('aria-busy', 'false');
  });

  setupFilterEvents();
  setupFlowEvents();
  setupDialog();
  setupTrackNav();
  setupChrome();
  setupPrint();
  setupHolidayEffect();

  applyFilters();
  setActiveFlow(1);
  setupObserver();
}

init();
