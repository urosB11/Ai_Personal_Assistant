import type { ActionDecision, ActionRequest } from "./contracts.js";

const externalActions = new Set(["send_message", "create_calendar_event"]);
const disallowedActions = new Set(["delete_data"]);

export function evaluateAction(request: ActionRequest): ActionDecision {
  if (disallowedActions.has(request.kind)) {
    return { allowed: false, requiresApproval: true, reason: "Esta acción todavía no forma parte de Pierce." };
  }

  if (externalActions.has(request.kind)) {
    if (!request.recipient || !request.content) {
      return {
        allowed: false,
        requiresApproval: true,
        reason: "Falta el destinatario o el contenido final antes de pedir aprobación."
      };
    }
    return {
      allowed: true,
      requiresApproval: true,
      reason: "La acción cambia datos fuera de Pierce.",
      approvalSummary: `Enviar a ${request.recipient}: ${request.content}`
    };
  }

  return { allowed: true, requiresApproval: false, reason: "Acción segura dentro de Pierce." };
}

