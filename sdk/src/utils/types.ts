export interface SensorReading {
  temperature: number;
  vibrationX: number;
  vibrationY: number;
  vibrationZ: number;
  pressure: number;
  humidity: number;
  rpm: number;
  power: number;
  timestamp: number;
}

export interface MachineState {
  machineId: string;
  lineId: string;
  stateRoot: string;
  cycleCount: number;
  healthScore: number;
  lastUpdated: number;
  maintenanceFlag: boolean;
}

export interface Task {
  taskId: string;
  inputHash: string;
  outputHash: string;
  bounds: { lower: number[]; upper: number[] };
  reward: number;
  deadline: number;
  status: "open" | "assigned" | "completed" | "expired" | "disputed";
  assignee?: string;
}

export interface ZKProof {
  a: [bigint, bigint];
  b: [[bigint, bigint], [bigint, bigint]];
  c: [bigint, bigint];
  publicSignals: bigint[];
}

export interface PoUWScore {
  nodeId: string;
  validTasks: number;
  totalTasks: number;
  computeVolume: number;
  uptimeRatio: number;
  score: number;
}

export interface AgentAction {
  type: "maintenance" | "procurement" | "rebalance" | "qc_halt";
  machineId?: string;
  details: Record<string, unknown>;
  estimatedCost: number;
  timestamp: number;
}

export interface CreditSwapQuote {
  fromCredit: string;
  toCredit: string;
  inputAmount: number;
  outputAmount: number;
  price: number;
  gasEstimate: number;
}

export type ProductionLine = "CNC" | "Assembly" | "QC" | "Conveyor" | "Press";

export interface Machine {
  id: string;
  lineId: ProductionLine;
  type: string;
  state: MachineState;
  sensors: SensorReading[];
  failureProb: number;
}
