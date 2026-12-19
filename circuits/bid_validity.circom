pragma circom 2.1.6;

// Tranche: bid validity, proven in the investor's browser.
//
// Proves that a sealed bid commitment opens to (price, qty, salt) for this bidder
// and round, that the hidden bid is valid and fully covered by its escrow, and that
// the two on-chain ciphertexts really encrypt that same opening to the settler and
// to the auditor (verifiable encryption), without revealing price or quantity.
//
// Encryption (per recipient with Baby Jubjub public key PK):
//   r random scalar, E = r * Base8, S = r * PK
//   ct = (E.x, E.y, price + K0, qty + K1, salt + K2)   with Ki = Poseidon(S.x, S.y, i)
// The recipient computes S = sk * E and subtracts the Ki.
//
// Public inputs are rebuilt by the contract from storage and the authenticated
// bidder; their order below is the order the verifier expects.

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/babyjub.circom";
include "circomlib/circuits/escalarmulfix.circom";
include "circomlib/circuits/escalarmulany.circom";

// Encrypts msg[3] to pk with the ephemeral scalar r, and constrains ct to the result.
template EncryptTo() {
    signal input pk[2];
    signal input r;
    signal input msg[3];
    signal input ct[5];

    var BASE8[2] = [
        5299619240641551281634865583518297030282874472190772894086521144482721001553,
        16950150798460657717958625567821834550301663161624707787222815936182638968203
    ];

    // pk must be a point on the curve (the contract stores it; this keeps a bad key from
    // silently producing undecryptable bids).
    component onCurve = BabyCheck();
    onCurve.x <== pk[0];
    onCurve.y <== pk[1];

    component rBits = Num2Bits(253);
    rBits.in <== r;

    component eph = EscalarMulFix(253, BASE8);
    component shared = EscalarMulAny(253);
    for (var i = 0; i < 253; i++) {
        eph.e[i] <== rBits.out[i];
        shared.e[i] <== rBits.out[i];
    }
    shared.p[0] <== pk[0];
    shared.p[1] <== pk[1];

    ct[0] === eph.out[0];
    ct[1] === eph.out[1];

    component k[3];
    for (var i = 0; i < 3; i++) {
        k[i] = Poseidon(3);
        k[i].inputs[0] <== shared.out[0];
        k[i].inputs[1] <== shared.out[1];
        k[i].inputs[2] <== i;
        ct[2 + i] === msg[i] + k[i].out;
    }
}

template BidValidity() {
    // ---- public (declaration order == public signal order)
    signal input commitment;
    signal input round_id;
    signal input addr_field;
    signal input escrow;
    signal input reserve;
    signal input supply;
    signal input settler_pk[2];
    signal input auditor_pk[2];
    signal input enc_settler[5];
    signal input enc_auditor[5];
    // ---- private
    signal input price;
    signal input qty;
    signal input salt;
    signal input r_settler;
    signal input r_auditor;

    // Range checks: every compared value must fit the comparator width.
    component rPrice = Num2Bits(40);   rPrice.in <== price;
    component rQty = Num2Bits(40);     rQty.in <== qty;
    component rReserve = Num2Bits(40); rReserve.in <== reserve;
    component rSupply = Num2Bits(40);  rSupply.in <== supply;
    component rEscrow = Num2Bits(81);  rEscrow.in <== escrow;

    // C = Poseidon(price, qty, salt, addr_field, round_id)
    component h = Poseidon(5);
    h.inputs[0] <== price;
    h.inputs[1] <== qty;
    h.inputs[2] <== salt;
    h.inputs[3] <== addr_field;
    h.inputs[4] <== round_id;
    h.out === commitment;

    // price >= reserve
    component priceOk = GreaterEqThan(40);
    priceOk.in[0] <== price;
    priceOk.in[1] <== reserve;
    priceOk.out === 1;

    // 1 <= qty <= supply
    component qtyPos = IsZero();
    qtyPos.in <== qty;
    qtyPos.out === 0;
    component qtyOk = LessEqThan(40);
    qtyOk.in[0] <== qty;
    qtyOk.in[1] <== supply;
    qtyOk.out === 1;

    // price * qty <= escrow  (product < 2^80)
    signal cost;
    cost <== price * qty;
    component covered = LessEqThan(81);
    covered.in[0] <== cost;
    covered.in[1] <== escrow;
    covered.out === 1;

    // The ciphertexts encrypt exactly (price, qty, salt).
    component encS = EncryptTo();
    component encA = EncryptTo();
    encS.pk <== settler_pk;   encS.r <== r_settler;
    encA.pk <== auditor_pk;   encA.r <== r_auditor;
    encS.msg[0] <== price;    encA.msg[0] <== price;
    encS.msg[1] <== qty;      encA.msg[1] <== qty;
    encS.msg[2] <== salt;     encA.msg[2] <== salt;
    encS.ct <== enc_settler;
    encA.ct <== enc_auditor;
}

component main {public [commitment, round_id, addr_field, escrow, reserve, supply, settler_pk, auditor_pk, enc_settler, enc_auditor]} = BidValidity();
