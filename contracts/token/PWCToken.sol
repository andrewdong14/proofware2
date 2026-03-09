// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title PWCToken — Proofware Credit
/// @notice ERC-20 token used for task rewards, sequencer bonds, and credit exchange.
///         Minting is restricted to authorised system contracts (task market, sequencer bond).
contract PWCToken is ERC20, Ownable {
    mapping(address => bool) public minters;

    event MinterUpdated(address indexed account, bool status);

    modifier onlyMinter() {
        require(minters[msg.sender], "PWC: caller is not a minter");
        _;
    }

    constructor(uint256 initialSupply) ERC20("Proofware Credit", "PWC") Ownable(msg.sender) {
        _mint(msg.sender, initialSupply);
    }

    function setMinter(address account, bool status) external onlyOwner {
        minters[account] = status;
        emit MinterUpdated(account, status);
    }

    function mint(address to, uint256 amount) external onlyMinter {
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}
