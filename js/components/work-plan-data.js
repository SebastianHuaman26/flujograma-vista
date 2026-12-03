const dayMs = 86400000;
const day = iso => Date.parse(`${iso}T00:00:00Z`) / dayMs;
const iso = day => new Date(day * dayMs).toISOString().slice(0, 10);
const dateLabel = value => value ? value.split('-').reverse().join('/') : 'Por definir';
const limaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

async function loadWorkPlan() {
  const read = async name => {
    const response = await fetch(new URL(`../../${name}`, import.meta.url));
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return response.json();
  };
  const source = await read('datos-plan-trabajo-gantt-2027.json');
  const [resolutions, nursing] = await Promise.all([read(source.fuentes.resoluciones), read(source.fuentes.enfermeria)]);
  return { source, resolutions, nursing };
}

function makeSchedule({ source, resolutions, nursing }) {
  const { gantt, plan } = source;
  const historical = gantt.historicoResoluciones.map(record => {
    const original = resolutions.actividades.find(activity => activity.id === record.actividadId);
    return { ...record, tipo: 'historico', proyecto: 'Resoluciones académicas', avance: original.avance, original,
      responsables: record.responsables.map(nombre => ({ nombre })), inicio: record.inicioVisualProvisional, referencia: '#proyectos' };
  });
  const faenf = gantt.actividadFAENFRef;
  const { digitalizados, expedientes } = nursing.resumen.total;
  const calendar = plan.actividades.filter(activity => gantt.idsPlanCalendarizado.includes(activity.id)).map(activity => ({
    ...activity, tipo: activity.id === faenf ? 'curso' : 'programada', inicio: activity.inicioPlan, proyecto: activity.id === faenf ? 'Digitalización FAENF' : 'Plan de Trabajo 2027',
    avance: activity.id === faenf ? 100 * digitalizados / expedientes : null, referencia: `#${activity.id}`
  }));
  const undated = plan.actividades.filter(activity => gantt.idsSinBarraTemporal.includes(activity.id)).map(activity => ({
    ...activity, responsables: activity.categoria === 'propuesta' ? [] : activity.responsables, tipo: activity.categoria, proyecto: 'Plan de Trabajo 2027', referencia: `#${activity.id}`
  }));
  return [...historical, ...calendar, ...undated];
}

export { dateLabel, day, iso, limaDate, loadWorkPlan, makeSchedule };
