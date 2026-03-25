// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

/**
 * @title BitroveEscrow
 * @notice P2P marketplace escrow for Bitrove
 * Supports USDT, WETH, WBTC on Polygon
 * Buyer funds are held in escrow until buyer confirms receipt
 * Bitrove takes a small fee on release
 */
contract BitroveEscrow {

    // --- State ---
    address public bitrove;
    uint256 public feePercent; // basis points e.g. 200 = 2%

    // Supported tokens
    mapping(address => bool) public supportedTokens;
    address[] public tokenList;

    enum Status { FUNDED, COMPLETE, DISPUTED, REFUNDED }

    struct Trade {
        address buyer;
        address seller;
        address token;
        uint256 amount;
        uint256 createdAt;
        Status status;
    }

    mapping(bytes32 => Trade) public trades;

    // --- Events ---
    event TradeFunded(bytes32 indexed tradeId, address buyer, address seller, address token, uint256 amount);
    event TradeComplete(bytes32 indexed tradeId);
    event TradeDisputed(bytes32 indexed tradeId);
    event TradeRefunded(bytes32 indexed tradeId);
    event TokenAdded(address token);
    event TokenRemoved(address token);

    // --- Modifiers ---
    modifier onlyBitrove() {
        require(msg.sender == bitrove, "Only Bitrove");
        _;
    }

    // --- Constructor ---
    constructor(uint256 _feePercent) {
        bitrove = msg.sender;
        feePercent = _feePercent;
    }

    // --- Token Management ---
    function addToken(address token) external onlyBitrove {
        require(!supportedTokens[token], "Already supported");
        supportedTokens[token] = true;
        tokenList.push(token);
        emit TokenAdded(token);
    }

    function removeToken(address token) external onlyBitrove {
        require(supportedTokens[token], "Not supported");
        supportedTokens[token] = false;
        emit TokenRemoved(token);
    }

    // --- Fund Trade ---
    function fundTrade(
        bytes32 tradeId,
        address seller,
        address token,
        uint256 amount
    ) external {
        require(supportedTokens[token], "Token not supported");
        require(amount > 0, "Amount must be > 0");
        require(trades[tradeId].buyer == address(0), "Trade already exists");
        require(seller != address(0), "Invalid seller");
        require(seller != msg.sender, "Buyer cannot be seller");

        // Transfer tokens from buyer to this contract
        IERC20 erc20 = IERC20(token);
        require(
            erc20.allowance(msg.sender, address(this)) >= amount,
            "Insufficient allowance"
        );
        require(
            erc20.transferFrom(msg.sender, address(this), amount),
            "Transfer failed"
        );

        trades[tradeId] = Trade({
            buyer: msg.sender,
            seller: seller,
            token: token,
            amount: amount,
            createdAt: block.timestamp,
            status: Status.FUNDED
        });

        emit TradeFunded(tradeId, msg.sender, seller, token, amount);
    }

    // --- Confirm Receipt ---
    function confirmReceipt(bytes32 tradeId) external {
        Trade storage trade = trades[tradeId];
        require(msg.sender == trade.buyer, "Only buyer");
        require(trade.status == Status.FUNDED, "Not funded");

        trade.status = Status.COMPLETE;

        uint256 fee = (trade.amount * feePercent) / 10000;
        uint256 sellerAmount = trade.amount - fee;

        IERC20 erc20 = IERC20(trade.token);
        require(erc20.transfer(trade.seller, sellerAmount), "Seller transfer failed");
        require(erc20.transfer(bitrove, fee), "Fee transfer failed");

        emit TradeComplete(tradeId);
    }

    // --- Raise Dispute ---
    function raiseDispute(bytes32 tradeId) external {
        Trade storage trade = trades[tradeId];
        require(msg.sender == trade.buyer, "Only buyer");
        require(trade.status == Status.FUNDED, "Not funded");

        trade.status = Status.DISPUTED;
        emit TradeDisputed(tradeId);
    }

    // --- Resolve Dispute ---
    function resolveDispute(bytes32 tradeId, bool favourBuyer) external onlyBitrove {
        Trade storage trade = trades[tradeId];
        require(trade.status == Status.DISPUTED, "Not disputed");

        IERC20 erc20 = IERC20(trade.token);

        if (favourBuyer) {
            trade.status = Status.REFUNDED;
            require(erc20.transfer(trade.buyer, trade.amount), "Refund failed");
            emit TradeRefunded(tradeId);
        } else {
            trade.status = Status.COMPLETE;
            uint256 fee = (trade.amount * feePercent) / 10000;
            uint256 sellerAmount = trade.amount - fee;
            require(erc20.transfer(trade.seller, sellerAmount), "Seller transfer failed");
            require(erc20.transfer(bitrove, fee), "Fee transfer failed");
            emit TradeComplete(tradeId);
        }
    }

    // --- Auto Release after 7 days ---
    function autoRelease(bytes32 tradeId) external {
        Trade storage trade = trades[tradeId];
        require(trade.status == Status.FUNDED, "Not funded");
        require(block.timestamp >= trade.createdAt + 7 days, "Too early");

        trade.status = Status.COMPLETE;

        uint256 fee = (trade.amount * feePercent) / 10000;
        uint256 sellerAmount = trade.amount - fee;

        IERC20 erc20 = IERC20(trade.token);
        require(erc20.transfer(trade.seller, sellerAmount), "Seller transfer failed");
        require(erc20.transfer(bitrove, fee), "Fee transfer failed");

        emit TradeComplete(tradeId);
    }

    // --- View ---
    function getSupportedTokens() external view returns (address[] memory) {
        return tokenList;
    }

    function updateFee(uint256 _feePercent) external onlyBitrove {
        require(_feePercent <= 500, "Max 5%");
        feePercent = _feePercent;
    }

    function updateBitrove(address _bitrove) external onlyBitrove {
        require(_bitrove != address(0), "Invalid address");
        bitrove = _bitrove;
    }
}