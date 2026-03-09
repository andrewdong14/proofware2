import { expect } from "chai";
import { WorkerNode } from "../sdk/src/worker/node";
import { FactoryAgent } from "../sdk/src/agent/factory_agent";
import {
  computePoUWScore,
  electCommittee,
  updateAllScores,
  shouldSlash,
} from "../sdk/src/sequencer/election";
import { BondingCurve } from "../sdk/src/credit/bonding_curve";
import { SensorReading, PoUWScore, Machine } from "../sdk/src/utils/types";

describe("PoUW Sequencer Election", () => {
  it("should compute score correctly with all components", () => {
    const score = computePoUWScore(90, 100, 500, 1000, 0.95);
    expect(score).to.be.greaterThan(0);
    expect(score).to.be.lessThanOrEqual(1);
  });

  it("should return 0 for inactive node", () => {
    const score = computePoUWScore(0, 0, 0, 1000, 0);
    expect(score).to.equal(0);
  });

  it("should elect top-k committee members", () => {
    const candidates: PoUWScore[] = [
      { nodeId: "A", validTasks: 100, totalTasks: 100, computeVolume: 1000, uptimeRatio: 1.0, score: 0 },
      { nodeId: "B", validTasks: 50, totalTasks: 100, computeVolume: 500, uptimeRatio: 0.8, score: 0 },
      { nodeId: "C", validTasks: 90, totalTasks: 100, computeVolume: 900, uptimeRatio: 0.95, score: 0 },
      { nodeId: "D", validTasks: 30, totalTasks: 100, computeVolume: 200, uptimeRatio: 0.5, score: 0 },
    ];
    const scored = updateAllScores(candidates);
    const committee = electCommittee(scored, 2);

    expect(committee).to.have.length(2);
    expect(committee[0].nodeId).to.equal("A");
    expect(committee[1].nodeId).to.equal("C");
  });

  it("should flag nodes for slashing below validity threshold", () => {
    expect(shouldSlash(3, 100, 0.5)).to.be.true;
    expect(shouldSlash(80, 100, 0.5)).to.be.false;
    expect(shouldSlash(2, 5, 0.5)).to.be.false; // grace period
  });
});

describe("WorkerNode", () => {
  it("should aggregate telemetry correctly", () => {
    const worker = new WorkerNode("test-worker");
    const readings: SensorReading[] = [];

    for (let i = 0; i < 10; i++) {
      readings.push({
        temperature: 50,
        vibrationX: 1.0,
        vibrationY: 1.0,
        vibrationZ: 0.5,
        pressure: 100,
        humidity: 50,
        rpm: 1000,
        power: 75,
        timestamp: Date.now() + i * 1000,
      });
    }

    const result = worker.aggregateTelemetry(readings);
    expect(result.healthScore).to.be.greaterThan(80);
    expect(result.stateRoot).to.match(/^0x[0-9a-f]{64}$/);
    expect(result.cycleCount).to.equal(10);
  });

  it("should produce low health for degraded readings", () => {
    const worker = new WorkerNode("test-worker");
    const readings: SensorReading[] = [];

    for (let i = 0; i < 10; i++) {
      readings.push({
        temperature: 110,
        vibrationX: 8.0,
        vibrationY: 7.0,
        vibrationZ: 5.0,
        pressure: 75,
        humidity: 50,
        rpm: 600,
        power: 75,
        timestamp: Date.now() + i * 1000,
      });
    }

    const result = worker.aggregateTelemetry(readings);
    expect(result.healthScore).to.be.lessThan(40);
  });
});

describe("BondingCurve", () => {
  it("should calculate correct initial price", () => {
    const curve = new BondingCurve(1000, 10000, 0.5);
    // P = balance / (outstanding * weight) = 1000 / (10000 * 0.5) = 0.2
    expect(curve.getPrice()).to.equal(0.2);
  });

  it("should increase price after buy", () => {
    const curve = new BondingCurve(1000, 10000, 0.5);
    const priceBefore = curve.getPrice();
    curve.executeBuy(100);
    expect(curve.getPrice()).to.be.greaterThan(priceBefore);
  });

  it("should decrease price after sell", () => {
    const curve = new BondingCurve(1000, 10000, 0.5);
    curve.executeBuy(100); // first buy some
    const priceAfterBuy = curve.getPrice();
    curve.executeSell(200);
    expect(curve.getPrice()).to.be.lessThan(priceAfterBuy);
  });

  it("should reject invalid weight", () => {
    expect(() => new BondingCurve(1000, 10000, 0)).to.throw();
    expect(() => new BondingCurve(1000, 10000, 1.5)).to.throw();
  });

  it("should produce price history", () => {
    const curve = new BondingCurve(1000, 10000, 0.5);
    const trades = [
      { type: "buy" as const, amount: 50 },
      { type: "buy" as const, amount: 100 },
      { type: "sell" as const, amount: 200 },
      { type: "buy" as const, amount: 30 },
    ];
    const history = curve.simulatePriceHistory(trades);
    expect(history).to.have.length(5); // initial + 4 trades
  });
});

describe("FactoryAgent", () => {
  function makeMachine(id: string, healthScore: number): Machine {
    return {
      id,
      lineId: "CNC",
      type: "CNC",
      state: {
        machineId: id,
        lineId: "CNC",
        stateRoot: "0x00",
        cycleCount: 100,
        healthScore,
        lastUpdated: Date.now(),
        maintenanceFlag: healthScore < 30,
      },
      sensors: [
        {
          temperature: 50, vibrationX: 1, vibrationY: 1, vibrationZ: 0.5,
          pressure: 100, humidity: 50, rpm: 1000, power: 75, timestamp: Date.now(),
        },
      ],
      failureProb: 0.05,
    };
  }

  it("should issue maintenance for critical machines", () => {
    const agent = new FactoryAgent("test-agent", 100);
    const machines = [
      makeMachine("M01", 20),
      makeMachine("M02", 90),
    ];

    const actions = agent.evaluateFactory(machines, { bearings: 50 }, 1);
    const maintenanceActions = actions.filter((a) => a.type === "maintenance");
    expect(maintenanceActions.length).to.be.greaterThanOrEqual(1);
    expect(maintenanceActions[0].machineId).to.equal("M01");
  });

  it("should issue procurement for low inventory", () => {
    const agent = new FactoryAgent("test-agent", 100);
    const machines = [makeMachine("M01", 90)];
    const actions = agent.evaluateFactory(machines, { bearings: 5 }, 1);
    const procActions = actions.filter((a) => a.type === "procurement");
    expect(procActions.length).to.be.greaterThanOrEqual(1);
  });

  it("should respect daily spend limit", () => {
    const agent = new FactoryAgent("test-agent", 3); // very low limit
    const machines = Array.from({ length: 10 }, (_, i) =>
      makeMachine(`M${i}`, 10),
    );

    const actions = agent.evaluateFactory(machines, {}, 1);
    // Should not issue more actions than the budget allows
    const totalCost = actions.reduce((s, a) => s + a.estimatedCost, 0);
    expect(totalCost).to.be.lessThanOrEqual(3);
  });
});
