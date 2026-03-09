import { CONFIG } from "../utils/config";
import { SensorReading, MachineState, ZKProof, Task } from "../utils/types";
import { createHash } from "crypto";

/**
 * WorkerNode handles task execution on the Proofware L2:
 * - Fetches sensor telemetry from machines
 * - Aggregates readings into twin state updates
 * - Generates ZK proofs of correct computation
 * - Submits proved results to the L2 chain
 */
export class WorkerNode {
  public nodeId: string;
  public validTasks: number = 0;
  public totalTasks: number = 0;
  public computeVolume: number = 0;
  public uptimeBlocks: number = 0;
  public totalBlocks: number = 0;

  constructor(nodeId: string) {
    this.nodeId = nodeId;
  }

  /**
   * Aggregate a batch of sensor readings into a twin state update.
   * Computes mean/peak values and health score.
   */
  aggregateTelemetry(readings: SensorReading[]): {
    stateRoot: string;
    healthScore: number;
    cycleCount: number;
    aggregates: Record<string, number>;
  } {
    const n = readings.length;
    if (n === 0) throw new Error("No readings to aggregate");

    const meanTemp = readings.reduce((s, r) => s + r.temperature, 0) / n;
    const peakVibration = Math.max(
      ...readings.map((r) =>
        Math.sqrt(r.vibrationX ** 2 + r.vibrationY ** 2 + r.vibrationZ ** 2),
      ),
    );
    const meanPressure = readings.reduce((s, r) => s + r.pressure, 0) / n;
    const meanRPM = readings.reduce((s, r) => s + r.rpm, 0) / n;
    const meanPower = readings.reduce((s, r) => s + r.power, 0) / n;
    const cycleCount = readings.length;

    // Compute health score (0-100) based on sensor thresholds
    let healthScore = 100;

    // Temperature penalty: degrade if > 80C
    if (meanTemp > 80) healthScore -= Math.min(30, (meanTemp - 80) * 2);

    // Vibration penalty: degrade if > 5.0 mm/s
    if (peakVibration > 5.0)
      healthScore -= Math.min(40, (peakVibration - 5.0) * 8);

    // Pressure penalty: degrade if outside 90-110 range
    if (meanPressure < 90 || meanPressure > 110)
      healthScore -= Math.min(20, Math.abs(meanPressure - 100) * 2);

    // RPM penalty: degrade if below 80% of nominal
    if (meanRPM < 800) healthScore -= Math.min(20, (800 - meanRPM) / 20);

    healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

    const aggregates = {
      meanTemp,
      peakVibration,
      meanPressure,
      meanRPM,
      meanPower,
    };

    // Compute state root as hash of aggregates
    const stateData = JSON.stringify({ aggregates, cycleCount, healthScore });
    const stateRoot =
      "0x" + createHash("sha256").update(stateData).digest("hex");

    return { stateRoot, healthScore, cycleCount, aggregates };
  }

  /**
   * Simulate ZK proof generation for a telemetry attestation.
   * In production, this would invoke the Circom/SnarkJS proving pipeline.
   */
  async generateTelemetryProof(
    prevStateRoot: string,
    newStateRoot: string,
    healthScore: number,
    readings: SensorReading[],
  ): Promise<{ proof: ZKProof; provingTimeMs: number }> {
    const startTime = Date.now();

    // Simulate GPU proving time with realistic distribution
    const provingTimeSec =
      CONFIG.TELEMETRY_PROOF_TIME_MEAN +
      (Math.random() - 0.5) * 2 * CONFIG.TELEMETRY_PROOF_TIME_STD;

    await sleep(provingTimeSec * 1000);

    // In production: circom witness generation + snarkjs.groth16.fullProve()
    const proof: ZKProof = {
      a: [BigInt(1), BigInt(2)],
      b: [
        [BigInt(3), BigInt(4)],
        [BigInt(5), BigInt(6)],
      ],
      c: [BigInt(7), BigInt(8)],
      publicSignals: [
        BigInt(prevStateRoot),
        BigInt(newStateRoot),
        BigInt(healthScore),
      ],
    };

    const provingTimeMs = Date.now() - startTime;
    return { proof, provingTimeMs };
  }

  /**
   * Execute a task: aggregate telemetry, generate proof, update stats.
   */
  async executeTask(
    machineId: string,
    prevStateRoot: string,
    readings: SensorReading[],
  ): Promise<{
    stateRoot: string;
    healthScore: number;
    proof: ZKProof;
    provingTimeMs: number;
  }> {
    // Aggregate
    const { stateRoot, healthScore, cycleCount } =
      this.aggregateTelemetry(readings);

    // Generate proof
    const { proof, provingTimeMs } = await this.generateTelemetryProof(
      prevStateRoot,
      stateRoot,
      healthScore,
      readings,
    );

    // Update worker stats
    this.totalTasks++;
    this.validTasks++; // proof is valid by construction in simulation
    this.computeVolume += readings.length;

    return { stateRoot, healthScore, proof, provingTimeMs };
  }

  /**
   * Record uptime for PoUW scoring.
   */
  recordUptime(blocks: number, totalBlocks: number): void {
    this.uptimeBlocks += blocks;
    this.totalBlocks += totalBlocks;
  }

  getUptimeRatio(): number {
    return this.totalBlocks > 0 ? this.uptimeBlocks / this.totalBlocks : 0;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
