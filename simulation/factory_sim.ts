import { CONFIG } from "../sdk/src/utils/config";
import { WorkerNode } from "../sdk/src/worker/node";
import { FactoryAgent } from "../sdk/src/agent/factory_agent";
import {
  updateAllScores,
  electCommittee,
} from "../sdk/src/sequencer/election";
import { BondingCurve } from "../sdk/src/credit/bonding_curve";
import {
  Machine,
  SensorReading,
  MachineState,
  PoUWScore,
  ProductionLine,
} from "../sdk/src/utils/types";

// ──────────────────────────────────────────────────────────────
//  Factory Floor Simulator
//  Models 50 machines, 5 production lines, 10 edge gateways,
//  over a configurable number of days.
// ──────────────────────────────────────────────────────────────

const LINES: ProductionLine[] = ["CNC", "Assembly", "QC", "Conveyor", "Press"];

function createMachines(): Machine[] {
  const machines: Machine[] = [];
  for (let lineIdx = 0; lineIdx < CONFIG.NUM_PRODUCTION_LINES; lineIdx++) {
    for (let m = 0; m < CONFIG.MACHINES_PER_LINE; m++) {
      const id = `${LINES[lineIdx]}-M${String(lineIdx * 10 + m + 1).padStart(2, "0")}`;
      machines.push({
        id,
        lineId: LINES[lineIdx],
        type: LINES[lineIdx],
        state: {
          machineId: id,
          lineId: LINES[lineIdx],
          stateRoot: "0x" + "0".repeat(64),
          cycleCount: 0,
          healthScore: 100,
          lastUpdated: Date.now(),
          maintenanceFlag: false,
        },
        sensors: [],
        failureProb: CONFIG.FAILURE_RATE_PER_DAY,
      });
    }
  }
  return machines;
}

function generateSensorBatch(machine: Machine): SensorReading[] {
  const readings: SensorReading[] = [];
  const degraded = machine.state.healthScore < CONFIG.HEALTH_WARNING;

  for (let i = 0; i < CONFIG.SAMPLES_PER_BATCH; i++) {
    const baseTemp = degraded ? 85 + Math.random() * 20 : 45 + Math.random() * 30;
    const baseVib = degraded ? 3 + Math.random() * 6 : 0.5 + Math.random() * 3;

    readings.push({
      temperature: baseTemp + (Math.random() - 0.5) * 5,
      vibrationX: baseVib * (0.8 + Math.random() * 0.4),
      vibrationY: baseVib * (0.8 + Math.random() * 0.4),
      vibrationZ: baseVib * (0.3 + Math.random() * 0.3),
      pressure: 95 + Math.random() * 15 + (degraded ? -10 : 0),
      humidity: 30 + Math.random() * 40,
      rpm: (degraded ? 700 : 900) + Math.random() * 200,
      power: 50 + Math.random() * 50,
      timestamp: Date.now() + i * 1000,
    });
  }
  return readings;
}

function simulateFailures(machines: Machine[], day: number): void {
  for (const m of machines) {
    if (Math.random() < m.failureProb) {
      // Sudden degradation
      m.state.healthScore = Math.max(
        0,
        m.state.healthScore - (20 + Math.random() * 40),
      );
    }

    // Gradual wear
    if (m.state.healthScore > 30) {
      m.state.healthScore -= Math.random() * 2;
    }

    m.state.healthScore = Math.max(0, Math.round(m.state.healthScore));
    m.state.maintenanceFlag = m.state.healthScore < CONFIG.HEALTH_CRITICAL;
  }
}

function repairMaintained(machines: Machine[]): void {
  for (const m of machines) {
    if (m.state.maintenanceFlag && Math.random() < 0.3) {
      // 30% chance of completing repair each cycle
      m.state.healthScore = 80 + Math.random() * 20;
      m.state.maintenanceFlag = false;
    }
  }
}

// ──────────────────────────────────────────────────────────────
//  Main simulation loop
// ──────────────────────────────────────────────────────────────

async function runSimulation(days: number = 30) {
  console.log("═══════════════════════════════════════════════");
  console.log("  Proofware 2 — FlexFactory Simulation");
  console.log(`  ${CONFIG.NUM_MACHINES} machines, ${CONFIG.NUM_PRODUCTION_LINES} lines, ${days} days`);
  console.log("═══════════════════════════════════════════════\n");

  const machines = createMachines();
  const workers: WorkerNode[] = [];
  for (let i = 0; i < 10; i++) {
    workers.push(new WorkerNode(`edge-gateway-${i}`));
  }

  const agent = new FactoryAgent("factory-orchestrator", 50);
  const curve = new BondingCurve(1000, 10000, 0.5);

  // Stats tracking
  let totalUpdates = 0;
  let successfulUpdates = 0;
  let totalProvingTimeMs = 0;
  let totalGasUsed = 0;
  let totalCostPWC = 0;
  const dailyStats: {
    day: number;
    updates: number;
    avgHealth: number;
    agentActions: number;
    costPWC: number;
  }[] = [];

  const cyclesPerDay = Math.floor(
    (24 * 3600) / CONFIG.BATCH_WINDOW_SEC,
  );

  for (let day = 1; day <= days; day++) {
    let dayUpdates = 0;
    let daySuccessful = 0;
    let dayAgentActions = 0;
    let dayCostPWC = 0;

    // Simulate failures at start of day
    simulateFailures(machines, day);

    for (let cycle = 0; cycle < cyclesPerDay; cycle++) {
      // Repair some maintained machines
      repairMaintained(machines);

      // Process each machine
      for (let i = 0; i < machines.length; i++) {
        const machine = machines[i];
        const worker = workers[i % workers.length];

        // Generate sensor batch
        machine.sensors = generateSensorBatch(machine);

        // Worker aggregates and proves
        totalUpdates++;
        dayUpdates++;

        try {
          const result = await worker.executeTask(
            machine.id,
            machine.state.stateRoot,
            machine.sensors,
          );

          // Update machine state
          machine.state.stateRoot = result.stateRoot;
          machine.state.healthScore = result.healthScore;
          machine.state.cycleCount++;
          machine.state.lastUpdated = Date.now();
          machine.state.maintenanceFlag =
            result.healthScore < CONFIG.HEALTH_CRITICAL;

          successfulUpdates++;
          daySuccessful++;
          totalProvingTimeMs += result.provingTimeMs;

          // Gas accounting
          const gasPerUpdate =
            CONFIG.BATCH_VERIFICATION_GAS / CONFIG.NUM_MACHINES;
          totalGasUsed += gasPerUpdate;

          // Cost: reward per update
          const cost = CONFIG.REWARD_PER_UPDATE;
          totalCostPWC += cost;
          dayCostPWC += cost;
        } catch {
          // Proof generation failure (timeout, etc.)
        }
      }

      // Worker uptime recording
      for (const w of workers) {
        w.recordUptime(1, 1);
      }

      // Agent evaluation (once per cycle)
      const inventory: Record<string, number> = {
        "bearings": 20 + Math.random() * 30,
        "seals": 15 + Math.random() * 25,
        "filters": 10 + Math.random() * 20,
        "lubricant": 25 + Math.random() * 35,
      };
      const actions = agent.evaluateFactory(machines, inventory, day);
      dayAgentActions += actions.length;

      // Simulate some credit swaps
      if (cycle % 10 === 0 && Math.random() > 0.5) {
        curve.executeBuy(1 + Math.random() * 5);
      }
    }

    const avgHealth =
      machines.reduce((s, m) => s + m.state.healthScore, 0) / machines.length;

    dailyStats.push({
      day,
      updates: dayUpdates,
      avgHealth: Math.round(avgHealth * 10) / 10,
      agentActions: dayAgentActions,
      costPWC: Math.round(dayCostPWC * 100) / 100,
    });

    console.log(
      `Day ${String(day).padStart(2)}: ` +
        `updates=${daySuccessful}/${dayUpdates}, ` +
        `avgHealth=${avgHealth.toFixed(1)}, ` +
        `agentActions=${dayAgentActions}, ` +
        `cost=${dayCostPWC.toFixed(2)} PWC`,
    );
  }

  // ── Summary ──
  const reliability = ((successfulUpdates / totalUpdates) * 100).toFixed(1);
  const avgProvingTime = (totalProvingTimeMs / successfulUpdates / 1000).toFixed(1);
  const totalCostUSD = (totalCostPWC * 0.1).toFixed(2); // rough PWC→USD
  const cloudCostUSD = CONFIG.CLOUD_BASELINE_USD;
  const costReduction = (
    ((cloudCostUSD - parseFloat(totalCostUSD)) / cloudCostUSD) *
    100
  ).toFixed(1);
  const gasReduction = (
    ((52400 - totalGasUsed / successfulUpdates) / 52400) *
    100
  ).toFixed(1);

  // Sequencer election
  const candidates: PoUWScore[] = workers.map((w) => ({
    nodeId: w.nodeId,
    validTasks: w.validTasks,
    totalTasks: w.totalTasks,
    computeVolume: w.computeVolume,
    uptimeRatio: w.getUptimeRatio(),
    score: 0,
  }));
  const scored = updateAllScores(candidates);
  const committee = electCommittee(scored);

  console.log("\n═══════════════════════════════════════════════");
  console.log("  RESULTS SUMMARY");
  console.log("═══════════════════════════════════════════════");
  console.log(`  Twin sync reliability:    ${reliability}%`);
  console.log(`  Avg proving time:         ${avgProvingTime}s`);
  console.log(`  Total updates:            ${successfulUpdates}`);
  console.log(`  Total cost (PWC):         ${totalCostPWC.toFixed(2)}`);
  console.log(`  Cost vs cloud baseline:   -${costReduction}%`);
  console.log(`  Gas reduction vs v1:      -${gasReduction}%`);
  console.log(`  Credit price (FXC):       ${curve.getPrice().toFixed(4)}`);
  console.log("");
  console.log("  AI Agent Stats:");
  const agentStats = agent.getStats();
  console.log(`    Maintenance orders:     ${agentStats.totalMaintenanceOrders}`);
  console.log(`    Procurement orders:     ${agentStats.totalProcurementOrders}`);
  console.log(`    Rebalance tasks:        ${agentStats.totalRebalanceTasks}`);
  console.log(`    Total PWC spent:        ${agentStats.totalSpentPWC.toFixed(2)}`);
  console.log("");
  console.log("  Sequencer Committee (top-5 by PoUW score):");
  for (const c of committee) {
    console.log(`    ${c.nodeId}: score=${c.score.toFixed(4)}`);
  }
  console.log("═══════════════════════════════════════════════\n");
}

// Run with fast mode (skip actual proof delays)
// Override proving time for simulation speed
CONFIG.TELEMETRY_PROOF_TIME_MEAN;

// Use 1-day quick run by default, override with CLI arg
const days = parseInt(process.argv[2] || "1", 10);
runSimulation(days).catch(console.error);
