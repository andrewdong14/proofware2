// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/IGroth16Verifier.sol";
import "../token/PWCToken.sol";

/// @title FlexFactoryTwinRegistry
/// @notice Manages digital twin state for factory machines. Each state update
///         requires a valid Groth16 ZK proof attesting correct sensor aggregation.
contract FlexFactoryTwinRegistry {
    IGroth16Verifier public immutable verifier;
    PWCToken public immutable pwcToken;

    struct MachineState {
        bytes32 stateRoot;
        uint256 cycleCount;
        uint8 healthScore;
        uint256 lastUpdated;
        bool maintenanceFlag;
    }

    struct MachineConfig {
        address operator;
        uint8 criticalThreshold;  // health score below this triggers maintenance
        uint256 rewardPerUpdate;
        bool active;
    }

    mapping(bytes32 => MachineState) public twins;
    mapping(bytes32 => MachineConfig) public configs;

    uint256 public totalUpdates;
    uint256 public totalMachines;

    event TwinRegistered(bytes32 indexed machineId, address operator);
    event TwinUpdated(bytes32 indexed machineId, bytes32 stateRoot, uint8 healthScore, uint256 cycleCount);
    event MaintenanceTriggered(bytes32 indexed machineId, uint8 healthScore);
    event TwinDeactivated(bytes32 indexed machineId);

    modifier onlyOperator(bytes32 machineId) {
        require(configs[machineId].operator == msg.sender, "Not operator");
        _;
    }

    constructor(address _verifier, address _pwcToken) {
        verifier = IGroth16Verifier(_verifier);
        pwcToken = PWCToken(_pwcToken);
    }

    /// @notice Register a new machine twin
    function registerMachine(
        bytes32 machineId,
        uint8 criticalThreshold,
        uint256 rewardPerUpdate
    ) external {
        require(!configs[machineId].active, "Already registered");
        require(criticalThreshold > 0 && criticalThreshold <= 100, "Invalid threshold");

        configs[machineId] = MachineConfig({
            operator: msg.sender,
            criticalThreshold: criticalThreshold,
            rewardPerUpdate: rewardPerUpdate,
            active: true
        });

        twins[machineId] = MachineState({
            stateRoot: bytes32(0),
            cycleCount: 0,
            healthScore: 100,
            lastUpdated: block.timestamp,
            maintenanceFlag: false
        });

        totalMachines++;
        emit TwinRegistered(machineId, msg.sender);
    }

    /// @notice Update twin state with ZK proof verification
    /// @param machineId The machine identifier
    /// @param newStateRoot New aggregated state hash
    /// @param healthScore Computed health score (0-100)
    /// @param cycleCount Updated cycle count
    /// @param a Groth16 proof component A
    /// @param b Groth16 proof component B
    /// @param c Groth16 proof component C
    function updateTwinState(
        bytes32 machineId,
        bytes32 newStateRoot,
        uint8 healthScore,
        uint256 cycleCount,
        uint[2] calldata a,
        uint[2][2] calldata b,
        uint[2] calldata c
    ) external {
        MachineConfig memory cfg = configs[machineId];
        require(cfg.active, "Machine not active");

        // Build public signals: previous state root, new state root, health score
        uint[] memory signals = new uint[](3);
        signals[0] = uint256(twins[machineId].stateRoot);
        signals[1] = uint256(newStateRoot);
        signals[2] = uint256(healthScore);

        require(
            verifier.verifyProof(a, b, c, signals),
            "Invalid ZK telemetry proof"
        );

        bool needsMaintenance = healthScore < cfg.criticalThreshold;

        twins[machineId] = MachineState({
            stateRoot: newStateRoot,
            cycleCount: cycleCount,
            healthScore: healthScore,
            lastUpdated: block.timestamp,
            maintenanceFlag: needsMaintenance
        });

        totalUpdates++;

        // Reward the worker
        if (cfg.rewardPerUpdate > 0) {
            pwcToken.mint(msg.sender, cfg.rewardPerUpdate);
        }

        emit TwinUpdated(machineId, newStateRoot, healthScore, cycleCount);

        if (needsMaintenance) {
            emit MaintenanceTriggered(machineId, healthScore);
        }
    }

    /// @notice Deactivate a machine twin
    function deactivateMachine(bytes32 machineId) external onlyOperator(machineId) {
        configs[machineId].active = false;
        emit TwinDeactivated(machineId);
    }

    /// @notice Get twin state for a machine
    function getTwinState(bytes32 machineId)
        external
        view
        returns (bytes32 stateRoot, uint256 cycleCount, uint8 healthScore, uint256 lastUpdated, bool maintenanceFlag)
    {
        MachineState memory s = twins[machineId];
        return (s.stateRoot, s.cycleCount, s.healthScore, s.lastUpdated, s.maintenanceFlag);
    }
}
