// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../token/PWCToken.sol";

/// @title SequencerBond
/// @notice Manages sequencer registration, bond staking, PoUW score tracking,
///         and slashing for the L2 sequencer committee.
contract SequencerBond {
    PWCToken public immutable pwcToken;

    uint256 public minBond;
    uint256 public slashAmount;
    uint256 public committeeSize;
    uint256 public currentEpoch;

    // PoUW score weights (basis points, sum = 10000)
    uint256 public alphaWeight = 4000;  // proof validity rate
    uint256 public betaWeight  = 3500;  // compute volume
    uint256 public gammaWeight = 2500;  // uptime

    struct Sequencer {
        address addr;
        uint256 bond;
        uint256 validTasks;
        uint256 totalTasks;
        uint256 computeVolume;
        uint256 uptimeBlocks;
        uint256 totalBlocks;
        bool active;
    }

    mapping(address => Sequencer) public sequencers;
    address[] public sequencerList;
    address[] public currentCommittee;

    event SequencerRegistered(address indexed addr, uint256 bond);
    event SequencerSlashed(address indexed addr, uint256 amount, string reason);
    event CommitteeElected(uint256 epoch, address[] committee);
    event BondWithdrawn(address indexed addr, uint256 amount);

    constructor(address _pwcToken, uint256 _minBond, uint256 _slashAmount, uint256 _committeeSize) {
        pwcToken = PWCToken(_pwcToken);
        minBond = _minBond;
        slashAmount = _slashAmount;
        committeeSize = _committeeSize;
    }

    /// @notice Register as a sequencer candidate by staking bond
    function register(uint256 bondAmount) external {
        require(!sequencers[msg.sender].active, "Already registered");
        require(bondAmount >= minBond, "Below minimum bond");

        pwcToken.transferFrom(msg.sender, address(this), bondAmount);

        sequencers[msg.sender] = Sequencer({
            addr: msg.sender,
            bond: bondAmount,
            validTasks: 0,
            totalTasks: 0,
            computeVolume: 0,
            uptimeBlocks: 0,
            totalBlocks: 0,
            active: true
        });

        sequencerList.push(msg.sender);
        emit SequencerRegistered(msg.sender, bondAmount);
    }

    /// @notice Update a sequencer's PoUW statistics (called by task market)
    function updateStats(
        address seq,
        uint256 validTasksDelta,
        uint256 totalTasksDelta,
        uint256 computeVolumeDelta,
        uint256 uptimeBlocksDelta,
        uint256 totalBlocksDelta
    ) external {
        Sequencer storage s = sequencers[seq];
        require(s.active, "Not active");

        s.validTasks += validTasksDelta;
        s.totalTasks += totalTasksDelta;
        s.computeVolume += computeVolumeDelta;
        s.uptimeBlocks += uptimeBlocksDelta;
        s.totalBlocks += totalBlocksDelta;
    }

    /// @notice Compute PoUW score for a sequencer (scaled by 1e18)
    function getPoUWScore(address seq) public view returns (uint256) {
        Sequencer memory s = sequencers[seq];
        if (!s.active || s.totalTasks == 0 || s.totalBlocks == 0) return 0;

        // Find max compute volume across all sequencers
        uint256 maxVolume = 1;
        uint256 maxUptime = 1;
        for (uint256 i = 0; i < sequencerList.length; i++) {
            Sequencer memory si = sequencers[sequencerList[i]];
            if (si.computeVolume > maxVolume) maxVolume = si.computeVolume;
            if (si.uptimeBlocks > maxUptime) maxUptime = si.uptimeBlocks;
        }

        // S = alpha * (valid/total) + beta * (volume/maxVolume) + gamma * (uptime/totalBlocks)
        uint256 validityRate = (s.validTasks * 1e18) / s.totalTasks;
        uint256 volumeRate = (s.computeVolume * 1e18) / maxVolume;
        uint256 uptimeRate = (s.uptimeBlocks * 1e18) / s.totalBlocks;

        return (alphaWeight * validityRate + betaWeight * volumeRate + gammaWeight * uptimeRate) / 10000;
    }

    /// @notice Elect sequencer committee for new epoch (top-k by PoUW score)
    function electCommittee() external returns (address[] memory) {
        currentEpoch++;
        delete currentCommittee;

        uint256 n = sequencerList.length;
        uint256 k = committeeSize < n ? committeeSize : n;

        // Build score array
        uint256[] memory scores = new uint256[](n);
        address[] memory addrs = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            addrs[i] = sequencerList[i];
            scores[i] = getPoUWScore(addrs[i]);
        }

        // Selection sort top-k
        for (uint256 i = 0; i < k; i++) {
            uint256 maxIdx = i;
            for (uint256 j = i + 1; j < n; j++) {
                if (scores[j] > scores[maxIdx]) maxIdx = j;
            }
            if (maxIdx != i) {
                (scores[i], scores[maxIdx]) = (scores[maxIdx], scores[i]);
                (addrs[i], addrs[maxIdx]) = (addrs[maxIdx], addrs[i]);
            }
            currentCommittee.push(addrs[i]);
        }

        emit CommitteeElected(currentEpoch, currentCommittee);
        return currentCommittee;
    }

    /// @notice Slash a misbehaving sequencer
    function slash(address seq, string calldata reason) external {
        Sequencer storage s = sequencers[seq];
        require(s.active, "Not active");

        uint256 amount = slashAmount < s.bond ? slashAmount : s.bond;
        s.bond -= amount;
        pwcToken.burn(amount);

        if (s.bond < minBond) {
            s.active = false;
        }

        emit SequencerSlashed(seq, amount, reason);
    }

    /// @notice Withdraw bond (deregisters sequencer)
    function withdraw() external {
        Sequencer storage s = sequencers[msg.sender];
        require(s.active, "Not active");

        uint256 amount = s.bond;
        s.bond = 0;
        s.active = false;

        pwcToken.transfer(msg.sender, amount);
        emit BondWithdrawn(msg.sender, amount);
    }

    function getCommittee() external view returns (address[] memory) {
        return currentCommittee;
    }

    function getSequencerCount() external view returns (uint256) {
        return sequencerList.length;
    }
}
