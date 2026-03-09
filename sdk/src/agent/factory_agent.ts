import { CONFIG } from "../utils/config";
import { MachineState, AgentAction, Machine } from "../utils/types";

/**
 * FactoryAgent — Autonomous AI agent for FlexFactory orchestration.
 *
 * Monitors machine twin states and autonomously issues:
 * - Maintenance work orders for degraded machines
 * - Procurement orders when inventory is low
 * - Production rebalancing when capacity is uneven
 * - QC halt orders when quality failures are detected
 *
 * Operates on a per-L2-block cycle (every 12 seconds).
 */
export class FactoryAgent {
  public agentId: string;
  public actions: AgentAction[] = [];
  public totalMaintenanceOrders: number = 0;
  public totalProcurementOrders: number = 0;
  public totalRebalanceTasks: number = 0;
  public totalSpentPWC: number = 0;

  private dailySpendLimit: number;
  private dailySpent: number = 0;
  private lastResetDay: number = 0;

  constructor(agentId: string, dailySpendLimit: number = 50) {
    this.agentId = agentId;
    this.dailySpendLimit = dailySpendLimit;
  }

  /**
   * Main agent loop: analyse machine states and produce action plan.
   */
  evaluateFactory(
    machines: Machine[],
    inventoryLevels: Record<string, number>,
    currentDay: number,
  ): AgentAction[] {
    // Reset daily spend counter
    if (currentDay !== this.lastResetDay) {
      this.dailySpent = 0;
      this.lastResetDay = currentDay;
    }

    const newActions: AgentAction[] = [];

    // 1. Check for machines needing maintenance
    for (const machine of machines) {
      if (machine.state.healthScore < CONFIG.HEALTH_CRITICAL) {
        const action = this.scheduleMaintenance(machine, "critical");
        if (action) newActions.push(action);
      } else if (machine.state.healthScore < CONFIG.HEALTH_WARNING) {
        // Predictive: schedule before it becomes critical
        const degradationRate = this.estimateDegradationRate(machine);
        if (degradationRate > 2.0) {
          // losing > 2 health/cycle
          const action = this.scheduleMaintenance(machine, "predictive");
          if (action) newActions.push(action);
        }
      }
    }

    // 2. Check inventory levels and issue procurement
    for (const [partId, level] of Object.entries(inventoryLevels)) {
      if (level < 10) {
        const action = this.issueProcurement(partId, 50 - level);
        if (action) newActions.push(action);
      }
    }

    // 3. Check production line balance
    const lineLoads = this.computeLineLoads(machines);
    const rebalanceActions = this.rebalanceProduction(lineLoads, machines);
    newActions.push(...rebalanceActions);

    this.actions.push(...newActions);
    return newActions;
  }

  private scheduleMaintenance(
    machine: Machine,
    reason: string,
  ): AgentAction | null {
    const cost = reason === "critical" ? 5.0 : 2.0;
    if (!this.canSpend(cost)) return null;

    this.dailySpent += cost;
    this.totalSpentPWC += cost;
    this.totalMaintenanceOrders++;

    return {
      type: "maintenance",
      machineId: machine.id,
      details: {
        reason,
        healthScore: machine.state.healthScore,
        estimatedDowntime: reason === "critical" ? 120 : 30, // minutes
        serviceProvider: "auto-assigned",
      },
      estimatedCost: cost,
      timestamp: Date.now(),
    };
  }

  private issueProcurement(
    partId: string,
    quantity: number,
  ): AgentAction | null {
    const cost = quantity * 0.1; // 0.1 PWC per unit
    if (!this.canSpend(cost)) return null;

    this.dailySpent += cost;
    this.totalSpentPWC += cost;
    this.totalProcurementOrders++;

    return {
      type: "procurement",
      details: {
        partId,
        quantity,
        supplier: "auto-selected",
        zkDeliveryProofRequired: true,
      },
      estimatedCost: cost,
      timestamp: Date.now(),
    };
  }

  private rebalanceProduction(
    lineLoads: Map<string, number>,
    machines: Machine[],
  ): AgentAction[] {
    const actions: AgentAction[] = [];
    const loads = Array.from(lineLoads.entries());
    const avgLoad = loads.reduce((s, [, l]) => s + l, 0) / loads.length;

    for (const [lineId, load] of loads) {
      if (load > avgLoad * 1.3) {
        // overloaded
        const underloaded = loads.find(([, l]) => l < avgLoad * 0.7);
        if (underloaded) {
          const cost = 0.5;
          if (!this.canSpend(cost)) continue;

          this.dailySpent += cost;
          this.totalSpentPWC += cost;
          this.totalRebalanceTasks++;

          actions.push({
            type: "rebalance",
            details: {
              fromLine: lineId,
              toLine: underloaded[0],
              loadDelta: load - avgLoad,
            },
            estimatedCost: cost,
            timestamp: Date.now(),
          });
        }
      }
    }

    return actions;
  }

  private estimateDegradationRate(machine: Machine): number {
    // Simple heuristic: estimate health loss per cycle from recent readings
    const readings = machine.sensors;
    if (readings.length < 2) return 0;

    const peakVib = Math.max(
      ...readings.map((r) =>
        Math.sqrt(r.vibrationX ** 2 + r.vibrationY ** 2 + r.vibrationZ ** 2),
      ),
    );
    const meanTemp =
      readings.reduce((s, r) => s + r.temperature, 0) / readings.length;

    // Higher vibration and temperature = faster degradation
    return (peakVib / 10) * (meanTemp / 100);
  }

  private computeLineLoads(machines: Machine[]): Map<string, number> {
    const loads = new Map<string, number>();
    for (const m of machines) {
      if (!m.state.maintenanceFlag) {
        const current = loads.get(m.lineId) || 0;
        loads.set(m.lineId, current + 1);
      }
    }
    return loads;
  }

  private canSpend(amount: number): boolean {
    return this.dailySpent + amount <= this.dailySpendLimit;
  }

  getStats() {
    return {
      agentId: this.agentId,
      totalMaintenanceOrders: this.totalMaintenanceOrders,
      totalProcurementOrders: this.totalProcurementOrders,
      totalRebalanceTasks: this.totalRebalanceTasks,
      totalSpentPWC: this.totalSpentPWC,
      totalActions: this.actions.length,
    };
  }
}
