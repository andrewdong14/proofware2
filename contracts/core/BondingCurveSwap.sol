// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../token/PWCToken.sol";

/// @title BondingCurveSwap
/// @notice Bancor-style bonding curve for credit exchange between application credits.
///         Provides continuous liquidity and autonomous price discovery for
///         inter-factory and supply chain credit settlement.
contract BondingCurveSwap {
    PWCToken public immutable mainCredit;

    struct CreditAdaptor {
        string name;
        uint256 balance;        // reserve balance of main credit
        uint256 outstanding;    // outstanding supply of app credit
        uint256 weight;         // connector weight (basis points, 1-10000)
        address creator;
        bool active;
    }

    mapping(bytes32 => CreditAdaptor) public adaptors;
    mapping(bytes32 => mapping(address => uint256)) public appBalances;

    event AdaptorCreated(bytes32 indexed adaptorId, string name, uint256 weight);
    event CreditPurchased(bytes32 indexed adaptorId, address buyer, uint256 mainPaid, uint256 appReceived);
    event CreditSold(bytes32 indexed adaptorId, address seller, uint256 appPaid, uint256 mainReceived);

    constructor(address _mainCredit) {
        mainCredit = PWCToken(_mainCredit);
    }

    /// @notice Create a new credit adaptor (e.g., factory-specific credit)
    function createAdaptor(
        bytes32 adaptorId,
        string calldata name,
        uint256 initialBalance,
        uint256 initialSupply,
        uint256 weight
    ) external {
        require(!adaptors[adaptorId].active, "Adaptor exists");
        require(weight > 0 && weight <= 10000, "Invalid weight");
        require(initialBalance > 0 && initialSupply > 0, "Zero initial");

        mainCredit.transferFrom(msg.sender, address(this), initialBalance);

        adaptors[adaptorId] = CreditAdaptor({
            name: name,
            balance: initialBalance,
            outstanding: initialSupply,
            weight: weight,
            creator: msg.sender,
            active: true
        });

        appBalances[adaptorId][msg.sender] = initialSupply;

        emit AdaptorCreated(adaptorId, name, weight);
    }

    /// @notice Get current price of app credit in main credit units
    /// @dev P = balance / (outstanding * weight/10000)
    function getPrice(bytes32 adaptorId) public view returns (uint256) {
        CreditAdaptor memory a = adaptors[adaptorId];
        require(a.active, "Inactive adaptor");
        require(a.outstanding > 0, "Zero supply");
        // Price scaled by 1e18 for precision
        return (a.balance * 1e18 * 10000) / (a.outstanding * a.weight);
    }

    /// @notice Buy app credit with main credit
    /// @dev Uses Bancor formula: tokensIssued = outstanding * ((1 + paid/balance)^(w/10000) - 1)
    ///      Approximated linearly for gas efficiency: issued ≈ outstanding * paid * weight / (balance * 10000)
    function buyCredit(bytes32 adaptorId, uint256 mainAmount) external returns (uint256 appAmount) {
        CreditAdaptor storage a = adaptors[adaptorId];
        require(a.active, "Inactive adaptor");
        require(mainAmount > 0, "Zero amount");

        mainCredit.transferFrom(msg.sender, address(this), mainAmount);

        // Linear approximation of bonding curve
        appAmount = (a.outstanding * mainAmount * a.weight) / (a.balance * 10000);
        require(appAmount > 0, "Amount too small");

        a.balance += mainAmount;
        a.outstanding += appAmount;
        appBalances[adaptorId][msg.sender] += appAmount;

        emit CreditPurchased(adaptorId, msg.sender, mainAmount, appAmount);
    }

    /// @notice Sell app credit for main credit
    /// @dev Inverse: mainReturned ≈ balance * appAmount * 10000 / (outstanding * weight)
    function sellCredit(bytes32 adaptorId, uint256 appAmount) external returns (uint256 mainAmount) {
        CreditAdaptor storage a = adaptors[adaptorId];
        require(a.active, "Inactive adaptor");
        require(appAmount > 0, "Zero amount");
        require(appBalances[adaptorId][msg.sender] >= appAmount, "Insufficient balance");

        mainAmount = (a.balance * appAmount * 10000) / (a.outstanding * a.weight);
        require(mainAmount > 0, "Amount too small");
        require(mainAmount <= a.balance, "Insufficient reserve");

        a.balance -= mainAmount;
        a.outstanding -= appAmount;
        appBalances[adaptorId][msg.sender] -= appAmount;

        mainCredit.transfer(msg.sender, mainAmount);

        emit CreditSold(adaptorId, msg.sender, appAmount, mainAmount);
    }
}
