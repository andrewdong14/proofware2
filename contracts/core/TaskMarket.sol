// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/IGroth16Verifier.sol";
import "../token/PWCToken.sol";

/// @title TaskMarket
/// @notice Manages task posting, assignment, and reward distribution with ZK proof verification.
///         Tasks are posted by operators with escrowed PWC rewards. Workers claim tasks,
///         execute them, and submit ZK proofs to collect rewards.
contract TaskMarket {
    IGroth16Verifier public immutable verifier;
    PWCToken public immutable pwcToken;

    enum TaskStatus { Open, Assigned, Completed, Expired, Disputed }

    struct Task {
        bytes32 taskId;
        address poster;
        address assignee;
        bytes32 inputHash;
        bytes32 outputHash;
        uint256 reward;
        uint256 deadline;
        uint256 boundsHash;     // hash of expected output bounds
        TaskStatus status;
    }

    mapping(bytes32 => Task) public tasks;
    mapping(address => uint256) public workerValidTasks;
    mapping(address => uint256) public workerTotalTasks;

    uint256 public taskCount;

    event TaskPosted(bytes32 indexed taskId, address poster, uint256 reward, uint256 deadline);
    event TaskAssigned(bytes32 indexed taskId, address worker);
    event TaskCompleted(bytes32 indexed taskId, address worker, bytes32 outputHash);
    event TaskExpired(bytes32 indexed taskId);
    event TaskDisputed(bytes32 indexed taskId, address disputer);

    constructor(address _verifier, address _pwcToken) {
        verifier = IGroth16Verifier(_verifier);
        pwcToken = PWCToken(_pwcToken);
    }

    /// @notice Post a new task with escrowed reward
    function postTask(
        bytes32 inputHash,
        uint256 boundsHash,
        uint256 reward,
        uint256 deadline
    ) external returns (bytes32 taskId) {
        require(deadline > block.timestamp, "Deadline in past");
        require(reward > 0, "Zero reward");

        pwcToken.transferFrom(msg.sender, address(this), reward);

        taskId = keccak256(abi.encodePacked(msg.sender, inputHash, block.timestamp, taskCount));
        taskCount++;

        tasks[taskId] = Task({
            taskId: taskId,
            poster: msg.sender,
            assignee: address(0),
            inputHash: inputHash,
            outputHash: bytes32(0),
            reward: reward,
            deadline: deadline,
            boundsHash: boundsHash,
            status: TaskStatus.Open
        });

        emit TaskPosted(taskId, msg.sender, reward, deadline);
    }

    /// @notice Claim an open task
    function claimTask(bytes32 taskId) external {
        Task storage t = tasks[taskId];
        require(t.status == TaskStatus.Open, "Not open");
        require(block.timestamp < t.deadline, "Past deadline");

        t.assignee = msg.sender;
        t.status = TaskStatus.Assigned;

        emit TaskAssigned(taskId, msg.sender);
    }

    /// @notice Submit completed work with ZK proof
    function submitProof(
        bytes32 taskId,
        bytes32 outputHash,
        uint[2] calldata a,
        uint[2][2] calldata b,
        uint[2] calldata c
    ) external {
        Task storage t = tasks[taskId];
        require(t.status == TaskStatus.Assigned, "Not assigned");
        require(t.assignee == msg.sender, "Not assignee");
        require(block.timestamp <= t.deadline, "Past deadline");

        // Public signals: input hash, output hash, bounds hash
        uint[] memory signals = new uint[](3);
        signals[0] = uint256(t.inputHash);
        signals[1] = uint256(outputHash);
        signals[2] = t.boundsHash;

        require(verifier.verifyProof(a, b, c, signals), "Invalid proof");

        t.outputHash = outputHash;
        t.status = TaskStatus.Completed;

        // Transfer reward to worker
        pwcToken.transfer(msg.sender, t.reward);

        // Update worker stats
        workerValidTasks[msg.sender]++;
        workerTotalTasks[msg.sender]++;

        emit TaskCompleted(taskId, msg.sender, outputHash);
    }

    /// @notice Expire a task past its deadline (refund poster)
    function expireTask(bytes32 taskId) external {
        Task storage t = tasks[taskId];
        require(
            t.status == TaskStatus.Open || t.status == TaskStatus.Assigned,
            "Cannot expire"
        );
        require(block.timestamp > t.deadline, "Not expired yet");

        t.status = TaskStatus.Expired;

        // Refund poster
        pwcToken.transfer(t.poster, t.reward);

        // Count as failed for assignee if was assigned
        if (t.assignee != address(0)) {
            workerTotalTasks[t.assignee]++;
        }

        emit TaskExpired(taskId);
    }

    /// @notice Get worker proof validity rate (basis points, 0-10000)
    function getWorkerValidityRate(address worker) external view returns (uint256) {
        uint256 total = workerTotalTasks[worker];
        if (total == 0) return 0;
        return (workerValidTasks[worker] * 10000) / total;
    }
}
