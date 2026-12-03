import { esc } from '../utils/helpers.js';

function renderDashboardTabs(tabs, panels, prefix, label) {
  return `<div class="dashboard-tabs" role="tablist" aria-label="${esc(label)}">
    ${tabs.map(([id, title], index) => `<button type="button" role="tab" id="${prefix}-tab-${id}" aria-controls="${prefix}-panel-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${esc(title)}</button>`).join('')}
  </div><div class="dashboard-panels">${tabs.map(([id], index) => `<div role="tabpanel" id="${prefix}-panel-${id}" aria-labelledby="${prefix}-tab-${id}" tabindex="0"${index === 0 ? '' : ' hidden'}>${panels[index]}</div>`).join('')}</div>`;
}

function setupDashboardTabs(dashboard) {
  const tabList = dashboard.querySelector('[role="tablist"]');
  const buttons = [...tabList.querySelectorAll('[role="tab"]')];
  function activate(button, focus = false) {
    for (const tab of buttons) {
      const selected = tab === button;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      dashboard.querySelector(`#${tab.getAttribute('aria-controls')}`).hidden = !selected;
    }
    if (focus) button.focus();
  }
  tabList.addEventListener('click', event => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) activate(tab);
  });
  tabList.addEventListener('keydown', event => {
    const current = buttons.indexOf(event.target);
    const last = buttons.length - 1;
    const keys = { ArrowLeft: (current + last) % buttons.length, ArrowRight: (current + 1) % buttons.length, Home: 0, End: last };
    if (keys[event.key] === undefined) return;
    event.preventDefault();
    activate(buttons[keys[event.key]], true);
  });
  return activate;
}

export { renderDashboardTabs, setupDashboardTabs };
