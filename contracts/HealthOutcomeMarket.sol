// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {ReceiverTemplate} from "./interfaces/ReceiverTemplate.sol";

/// @title HealthOutcomeMarket
/// @notice A binary prediction market of the form:
///         "Will <metric> exceed <threshold> by <resolutionDate>?"
///         resolved trustlessly by a Chainlink CRE workflow that reads
///         CDC (data.cdc.gov / Socrata) or WHO GHO data at resolution time.
///
/// @dev    Resolution is delivered by the CRE workflow through the Keystone
///         Forwarder, which calls onReport (implemented by ReceiverTemplate).
///         ReceiverTemplate enforces forwarder + optional workflow owner/name/id
///         validation; this contract only implements the business logic in
///         _processReport. Configure the expected workflow author/name after
///         deployment via setExpectedAuthor() / setExpectedWorkflowName().
contract HealthOutcomeMarket is ReceiverTemplate {
    // --------------------------------------------------------------------- //
    //                                Types                                   //
    // --------------------------------------------------------------------- //

    enum Outcome {
        Unresolved, // 0 - not yet settled
        Yes,        // 1 - observed value satisfied the condition
        No          // 2 - observed value did NOT satisfy the condition
    }

    /// @dev How the observed value is compared against `threshold`.
    enum Comparator {
        GreaterThan,        // observed >  threshold  => YES
        GreaterOrEqual,     // observed >= threshold  => YES
        LessThan,           // observed <  threshold  => YES
        LessOrEqual         // observed <= threshold  => YES
    }

    struct Market {
        // Human-readable question, e.g. "Will US measles cases exceed 300 by 2026-09-01?"
        string question;
        // The data source the CRE workflow must query. Free-form, interpreted
        // by the workflow. Example (CDC Socrata):
        //   "source=cdc;dataset=abcd-1234;select=sum(cases) as total;where=year='2026';valueField=total"
        // Example (WHO GHO):
        //   "source=who;indicator=WHOSIS_000001;filter=SpatialDim eq 'USA';valueField=NumericValue"
        string dataQuery;
        uint256 threshold;      // Y in "exceed Y"
        Comparator comparator;  // how observed is compared to threshold
        uint64 resolutionDate;  // Z - unix timestamp; resolution allowed at/after this
        Outcome outcome;        // settled result
        uint256 observedValue;  // value the workflow read at resolution time
        bool settled;
    }

    // --------------------------------------------------------------------- //
    //                                Storage                                 //
    // --------------------------------------------------------------------- //

    uint256 public marketCount;
    mapping(uint256 => Market) public markets;

    // --------------------------------------------------------------------- //
    //                                Events                                  //
    // --------------------------------------------------------------------- //

    /// @notice Emitted when a market is created.
    event MarketCreated(
        uint256 indexed marketId,
        string question,
        string dataQuery,
        uint256 threshold,
        Comparator comparator,
        uint64 resolutionDate
    );

    /// @notice Emitted when resolution is requested. The CRE workflow listens
    ///         for THIS event (EVM log trigger) and resolves the market.
    event ResolutionRequested(
        uint256 indexed marketId,
        string dataQuery,
        uint256 threshold,
        uint8 comparator
    );

    /// @notice Emitted when the CRE report settles the market.
    event MarketSettled(uint256 indexed marketId, Outcome outcome, uint256 observedValue);

    // --------------------------------------------------------------------- //
    //                                Errors                                  //
    // --------------------------------------------------------------------- //

    error MarketDoesNotExist(uint256 marketId);
    error AlreadySettled(uint256 marketId);
    error TooEarly(uint64 resolutionDate, uint256 nowTs);

    // --------------------------------------------------------------------- //
    //                              Constructor                               //
    // --------------------------------------------------------------------- //

    /// @param forwarderAddress The Chainlink Keystone Forwarder allowed to call onReport.
    /// @dev Configure expected workflow owner/name after deploy via the
    ///      ReceiverTemplate setters (setExpectedAuthor / setExpectedWorkflowName).
    constructor(address forwarderAddress) ReceiverTemplate(forwarderAddress) {}

    // --------------------------------------------------------------------- //
    //                          Market lifecycle                              //
    // --------------------------------------------------------------------- //

    /// @notice Create a new health-outcome market.
    function createMarket(
        string calldata question,
        string calldata dataQuery,
        uint256 threshold,
        Comparator comparator,
        uint64 resolutionDate
    ) external returns (uint256 marketId) {
        marketId = marketCount++;
        Market storage m = markets[marketId];
        m.question = question;
        m.dataQuery = dataQuery;
        m.threshold = threshold;
        m.comparator = comparator;
        m.resolutionDate = resolutionDate;
        m.outcome = Outcome.Unresolved;

        emit MarketCreated(marketId, question, dataQuery, threshold, comparator, resolutionDate);
    }

    /// @notice Anyone can trigger resolution once the resolution date has passed.
    ///         This emits the event the CRE workflow is subscribed to.
    function requestResolution(uint256 marketId) external {
        Market storage m = markets[marketId];
        if (m.resolutionDate == 0) revert MarketDoesNotExist(marketId);
        if (m.settled) revert AlreadySettled(marketId);
        if (block.timestamp < m.resolutionDate) revert TooEarly(m.resolutionDate, block.timestamp);

        emit ResolutionRequested(marketId, m.dataQuery, m.threshold, uint8(m.comparator));
    }

    // --------------------------------------------------------------------- //
    //                        CRE report handler                              //
    // --------------------------------------------------------------------- //

    /// @notice Called by ReceiverTemplate.onReport after the forwarder + workflow
    ///         identity checks pass. Decodes and settles the market.
    /// @param report ABI-encoded (uint256 marketId, uint8 outcome, uint256 observedValue).
    function _processReport(bytes calldata report) internal override {
        (uint256 marketId, uint8 outcome, uint256 observedValue) =
            abi.decode(report, (uint256, uint8, uint256));

        Market storage m = markets[marketId];
        if (m.resolutionDate == 0) revert MarketDoesNotExist(marketId);
        if (m.settled) revert AlreadySettled(marketId);

        m.outcome = Outcome(outcome);
        m.observedValue = observedValue;
        m.settled = true;

        emit MarketSettled(marketId, m.outcome, observedValue);
    }

    // --------------------------------------------------------------------- //
    //                               Views                                    //
    // --------------------------------------------------------------------- //

    function getMarket(uint256 marketId) external view returns (Market memory) {
        return markets[marketId];
    }
}
