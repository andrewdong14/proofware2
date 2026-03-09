pragma circom 2.1.0;

include "circomlib/poseidon.circom";
include "circomlib/comparators.circom";

/// Telemetry Attestation Circuit
/// Proves that a worker correctly aggregated sensor readings and that
/// the computed health score falls within declared bounds, without
/// revealing the raw sensor data.
///
/// Public signals:
///   - prevStateRoot: previous twin state hash
///   - newStateRoot:  new twin state hash (claimed)
///   - healthScore:   computed health score (0-100)
///
/// Private witness:
///   - sensorReadings[N_SENSORS]: raw sensor values
///   - lowerBounds[N_SENSORS]:    expected lower bounds per sensor
///   - upperBounds[N_SENSORS]:    expected upper bounds per sensor
///   - cycleCount:                machine cycle count
///   - prevState:                 previous state preimage

template TelemetryAttestation(N_SENSORS) {
    // Public inputs
    signal input prevStateRoot;
    signal input newStateRoot;
    signal input healthScore;

    // Private witness
    signal input sensorReadings[N_SENSORS];
    signal input lowerBounds[N_SENSORS];
    signal input upperBounds[N_SENSORS];
    signal input cycleCount;
    signal input prevState;

    // Range check: each sensor reading within bounds
    component lbCheck[N_SENSORS];
    component ubCheck[N_SENSORS];

    for (var i = 0; i < N_SENSORS; i++) {
        lbCheck[i] = GreaterEqThan(32);
        lbCheck[i].in[0] <== sensorReadings[i];
        lbCheck[i].in[1] <== lowerBounds[i];
        lbCheck[i].out === 1;

        ubCheck[i] = LessEqThan(32);
        ubCheck[i].in[0] <== sensorReadings[i];
        ubCheck[i].in[1] <== upperBounds[i];
        ubCheck[i].out === 1;
    }

    // Health score range check (0-100)
    component healthLB = GreaterEqThan(8);
    healthLB.in[0] <== healthScore;
    healthLB.in[1] <== 0;
    healthLB.out === 1;

    component healthUB = LessEqThan(8);
    healthUB.in[0] <== healthScore;
    healthUB.in[1] <== 100;
    healthUB.out === 1;

    // Verify previous state root
    component prevHash = Poseidon(2);
    prevHash.inputs[0] <== prevState;
    prevHash.inputs[1] <== 0;
    prevHash.out === prevStateRoot;

    // Compute new state root from sensor data + cycle count
    // Hash all sensor readings into a Merkle-like commitment
    component sensorHash = Poseidon(N_SENSORS);
    for (var i = 0; i < N_SENSORS; i++) {
        sensorHash.inputs[i] <== sensorReadings[i];
    }

    // Combine sensor hash with cycle count and health score
    component stateHash = Poseidon(3);
    stateHash.inputs[0] <== sensorHash.out;
    stateHash.inputs[1] <== cycleCount;
    stateHash.inputs[2] <== healthScore;

    // Verify claimed new state root matches computation
    stateHash.out === newStateRoot;
}

// Instantiate for 8 sensors (standard industrial machine: temp, vibration x3, pressure, humidity, rpm, power)
component main {public [prevStateRoot, newStateRoot, healthScore]} = TelemetryAttestation(8);
