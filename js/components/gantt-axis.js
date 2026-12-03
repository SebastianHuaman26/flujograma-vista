import { esc } from '../utils/helpers.js';
import { day, iso } from './work-plan-data.js';

const monthName = new Intl.DateTimeFormat('es-PE', { month: 'short', timeZone: 'UTC' });
const utc = (year, month = 0) => Date.UTC(year, month, 1) / 86400000;
const monday = value => value - (new Date(`${iso(value)}T00:00:00Z`).getUTCDay() + 6) % 7;

function axisCells(start, end, unit) {
  const cells = [];
  let position = start;
  while (position < end) {
    const current = new Date(`${iso(position)}T00:00:00Z`);
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth();
    const quarter = Math.floor(month / 3);
    let boundary;
    let label;
    if (unit === 'semana') {
      boundary = monday(position) + 7;
      label = `${String(current.getUTCDate()).padStart(2, '0')} ${monthName.format(current)}`;
    } else if (unit === 'trimestre') {
      boundary = utc(year, (quarter + 1) * 3);
      label = `T${quarter + 1}`;
    } else if (unit === 'anio') {
      boundary = utc(year + 1);
      label = String(year);
    } else {
      boundary = utc(year, month + 1);
      label = monthName.format(current);
    }
    const stop = Math.min(boundary, end);
    cells.push({ label, start: position, end: stop });
    position = stop;
  }
  return cells;
}

function renderAxis(cells, totalDays) {
  return `<div class="gantt-axis-line">${cells.map(cell => `<span style="width:${100 * (cell.end - cell.start) / totalDays}%" title="${iso(cell.start)} – ${iso(cell.end - 1)}">${esc(cell.label)}</span>`).join('')}</div>`;
}

export { axisCells, renderAxis };
