# Proofware 2

A Layer 2 ZK-Rollup framework for decentralised Proof of Useful Work (PoUW) with zero-knowledge verification and autonomous AI agent orchestration.

## Overview

Proofware 2 enables decentralised computing networks where worker nodes perform useful computational tasks and prove correctness via ZK-SNARKs. It operates as an L2 rollup anchored on Ethereum, replacing traditional majority-vote verification with cryptographic proofs.

Key capabilities:

- **ZK-Verified Computation** — Workers generate Groth16 proofs attesting correct task execution. On-chain verification in O(1) time.
- **PoUW Sequencer Election** — Sequencer rights are earned through useful work contribution, not capital stake.
- **Bonding Curve Credit System** — Autonomous price discovery for inter-application credit exchange.
- **AI Agent Framework** — Autonomous agents that monitor on-chain state and execute actions without human intervention.
- **Digital Twin Support** — First-class support for IoT digital twin workloads with privacy-preserving telemetry attestation.

## Getting Started

### Prerequisites

- Node.js >= 18
- npm or yarn
- Circom 2.1+ and SnarkJS 0.7+ (for ZK circuits)
- Solidity 0.8.20+ (contracts are Hardhat-compatible)

### Install

```bash
git clone git@github.com:andrewdong14/proofware2.git
cd proofware2
npm install
```

### Compile Contracts

```bash
npx hardhat compile
```

### Run Tests

```bash
npx hardhat test
```

### Compile ZK Circuits

```bash
cd circuits/telemetry
circom telemetry_attestation.circom --r1cs --wasm --sym
snarkjs groth16 setup telemetry_attestation.r1cs pot12_final.ptau circuit_final.zkey

cd ../qc
circom qc_proof.circom --r1cs --wasm --sym
snarkjs groth16 setup qc_proof.r1cs pot12_final.ptau circuit_final.zkey
```

### Run Simulation

```bash
npx ts-node simulation/factory_sim.ts
```

## Architecture

Proofware 2 operates across three tiers:

**Tier 1 — L1 Anchor (Ethereum Mainnet)**
Hosts the Groth16 verifier contract, ERC-20 PWC token, batch state root registry, and sequencer bond contract. L1 interaction is minimised to a single batch proof verification per epoch.

**Tier 2 — L2 ZK-Rollup Chain**
The core execution layer: task market, PoUW-based BFT sequencer committee, ZK proof aggregator, bonding curve credit swap, twin registry, and DAO governance.

**Tier 3 — Edge & Application Layer**
Worker nodes (edge gateways, GPU provers), IPFS/Filecoin data availability, the TypeScript/Python SDK, and autonomous AI agents.

## Contracts

| Contract | Description |
|----------|-------------|
| `PWCToken` | ERC-20 Proofware Credit token with mint/burn for task rewards |
| `FlexFactoryTwinRegistry` | ZK-verified digital twin state management |
| `TaskMarket` | Task posting, assignment, and escrow with ZK proof verification |
| `BondingCurveSwap` | Bancor-style bonding curve for credit exchange |
| `SequencerBond` | Sequencer registration, bond management, and slashing |
| `IGroth16Verifier` | Interface for on-chain Groth16 proof verification |

## ZK Circuits

| Circuit | Description |
|---------|-------------|
| `telemetry_attestation` | Proves correct aggregation of sensor readings within declared bounds |
| `qc_proof` | Proves manufactured batch passed dimensional inspection without revealing measurements |

## SDK

The TypeScript SDK provides:

- **WorkerNode** — Task fetching, execution, ZK proof generation, and submission
- **SequencerElection** — PoUW score calculation and committee selection
- **FactoryAgent** — Autonomous AI agent for predictive maintenance and supply chain management
- **CreditSwap** — Bonding curve price queries and credit exchange

## Simulation

The `simulation/` directory contains a configurable factory floor simulator that models:

- 50 heterogeneous machines across 5 production lines
- Sensor telemetry generation (temperature, vibration, cycle count)
- Random hardware failures and network partitions
- AI agent autonomous decision-making
- ZK proof generation timing
- Cost tracking (PWC credits vs cloud baseline)

## Configuration

Key parameters are defined in `sdk/src/utils/config.ts`:

| Parameter | Default | Description |
|-----------|---------|-------------|
| `BATCH_WINDOW_SEC` | 60 | Telemetry batch window in seconds |
| `SEQUENCER_COMMITTEE_SIZE` | 5 | Number of sequencer nodes per epoch |
| `POUW_ALPHA` | 0.4 | Weight for proof validity rate |
| `POUW_BETA` | 0.35 | Weight for compute volume |
| `POUW_GAMMA` | 0.25 | Weight for uptime ratio |
| `HEALTH_CRITICAL` | 30 | Health score threshold for maintenance |
| `SLASH_AMOUNT` | 100 | Bond slash for invalid proofs (PWC) |

## License

MIT
