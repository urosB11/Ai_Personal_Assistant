import type { MorningBriefing, MorningBriefingInput } from "./contracts.js";

function joinTitles(values: string[]): string {
  if (values.length === 0) return "ninguna";
  if (values.length === 1) return values[0]!;
  return `${values.slice(0, -1).join(", ")} y ${values.at(-1)}`;
}

export function buildMorningBriefing(input: MorningBriefingInput): MorningBriefing {
  const taskTitles = input.pendingTasks.slice(0, 3).map((task) => task.title);
  const agenda = input.agenda.length
    ? input.agenda.map((item) => `${item.timeLabel}, ${item.title}`).join("; ")
    : "no tenés compromisos agendados";
  const projects = input.projects.length
    ? input.projects
        .map((project) => `${project.project} está en ${project.phase}${project.nextTask ? `; el próximo paso es ${project.nextTask}` : ""}`)
        .join(". ")
    : "no hay avances de proyecto disponibles";
  const weather = input.weatherSummary ?? "no pude consultar el clima todavía";

  return {
    ...input,
    createdAt: new Date().toISOString(),
    spokenText: [
      `Buenos días, ${input.userName}. Soy ${input.assistantName}.`,
      `Hoy es ${input.dateLabel}. En Córdoba Capital, ${weather}.`,
      `Tenés ${input.pendingTasks.length} tareas pendientes. Prioridad: ${joinTitles(taskTitles)}.`,
      `Tu agenda: ${agenda}.`,
      `Proyectos: ${projects}.`
    ].join(" ")
  };
}

