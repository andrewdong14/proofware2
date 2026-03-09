pragma circom 2.1.0;

include "circomlib/poseidon.circom";
include "circomlib/comparators.circom";

/// Quality Control Proof Circuit
/// Proves that a manufactured batch passed dimensional inspection:
/// all measurements fall within tolerance bounds, without revealing
/// the actual measurement values.
///
/// Public signals:
///   - batchId:    identifier for the production batch
///   - passFlag:   1 if all measurements within tolerance, 0 otherwise
///   - commitment: Poseidon hash of all measurements (for auditing)
///
/// Private witness:
///   - measurements[N_DIMS]:  actual measured dimensions
///   - lowerTol[N_DIMS]:      lower tolerance bound per dimension
///   - upperTol[N_DIMS]:      upper tolerance bound per dimension

template QualityControlProof(N_DIMS) {
    // Public inputs
    signal input batchId;
    signal input passFlag;
    signal input commitment;

    // Private witness
    signal input measurements[N_DIMS];
    signal input lowerTol[N_DIMS];
    signal input upperTol[N_DIMS];

    // Check each dimension is within tolerance
    component lbCheck[N_DIMS];
    component ubCheck[N_DIMS];
    signal withinBounds[N_DIMS];

    for (var i = 0; i < N_DIMS; i++) {
        lbCheck[i] = GreaterEqThan(32);
        lbCheck[i].in[0] <== measurements[i];
        lbCheck[i].in[1] <== lowerTol[i];

        ubCheck[i] = LessEqThan(32);
        ubCheck[i].in[0] <== measurements[i];
        ubCheck[i].in[1] <== upperTol[i];

        // Both must be 1
        withinBounds[i] <== lbCheck[i].out * ubCheck[i].out;
    }

    // Compute overall pass: product of all withinBounds (all must be 1)
    signal cumulative[N_DIMS];
    cumulative[0] <== withinBounds[0];
    for (var i = 1; i < N_DIMS; i++) {
        cumulative[i] <== cumulative[i-1] * withinBounds[i];
    }

    // passFlag must match computed result
    cumulative[N_DIMS - 1] === passFlag;

    // Verify measurement commitment
    component measHash = Poseidon(N_DIMS);
    for (var i = 0; i < N_DIMS; i++) {
        measHash.inputs[i] <== measurements[i];
    }
    measHash.out === commitment;
}

// Instantiate for 6 dimensional measurements (typical CNC part: length, width, height, hole dia, angle, surface)
component main {public [batchId, passFlag, commitment]} = QualityControlProof(6);
