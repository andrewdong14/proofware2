export const CONFIG = {
  // Telemetry batching
  BATCH_WINDOW_SEC: 60,
  SENSORS_PER_MACHINE: 8,
  SAMPLES_PER_BATCH: 60,

  // Sequencer election
  SEQUENCER_COMMITTEE_SIZE: 5,
  EPOCH_BLOCKS: 100,

  // PoUW score weights (must sum to 1.0)
  POUW_ALPHA: 0.4,   // proof validity rate
  POUW_BETA: 0.35,   // compute volume
  POUW_GAMMA: 0.25,  // uptime ratio

  // Machine health thresholds
  HEALTH_MAX: 100,
  HEALTH_WARNING: 70,
  HEALTH_CRITICAL: 30,

  // Economics
  REWARD_PER_UPDATE: 1.0,        // PWC per twin update
  SLASH_AMOUNT: 100,              // PWC slash for invalid proof
  MIN_SEQUENCER_BOND: 1000,       // PWC minimum bond

  // Factory simulation
  NUM_MACHINES: 50,
  NUM_PRODUCTION_LINES: 5,
  MACHINES_PER_LINE: 10,
  FAILURE_RATE_PER_DAY: 0.05,     // 5% daily failure rate
  EDGE_NODE_FAILURE_PER_WEEK: 2,

  // ZK proof timing (seconds)
  TELEMETRY_PROOF_TIME_MEAN: 6.4,
  TELEMETRY_PROOF_TIME_STD: 0.9,
  QC_PROOF_TIME: 9.1,
  AGGREGATION_PROOF_TIME: 11.7,

  // L1 costs
  BATCH_VERIFICATION_GAS: 241000,
  GAS_PRICE_GWEI: 10,
  ETH_PRICE_USD: 3500,

  // Cloud baseline costs (30-day, 50 machines)
  CLOUD_BASELINE_USD: 2600,

  // L2 block time
  L2_BLOCK_TIME_SEC: 12,
} as const;
