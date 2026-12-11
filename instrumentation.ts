export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { startAutomationWorker } = await import("@/lib/automation-worker");
  startAutomationWorker();
  if (process.env.AI_INVENTORY_CHECKS_ENABLED === "true") {
    const { startAIInventoryWorker } = await import("@/lib/ai-inventory-worker");
    startAIInventoryWorker();
  }
}
