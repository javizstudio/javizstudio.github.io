// Tests for Bitcoin Lab. The engines are checked against published vectors (RIPEMD-160, BIP 173, BIP 350, the genesis
// block, the whitepaper's table), against node:crypto, and against brute force. Then every mission is played.
// Run with: npm run test:bitcoin
import { createECDH, createHash, createPrivateKey, createPublicKey, createSign, createVerify } from "node:crypto";
import { fromHex, hex, seeded, utf8 } from "../crypto-lab/bytes";
import { sha256 } from "../crypto-lab/sha256";
import { add, mul, onCurve } from "../crypto-lab/ec";
import {
    BLOCKS_PER_ADJUSTMENT, COIN, GENESIS_COINBASE_HEX, GENESIS_HASH, GENESIS_HEADER, HALVING_INTERVAL, MAX_SUPPLY_SATS, MAX_TARGET, TARGET_TIMESPAN,
    adjustTarget, bitsToTarget, difficulty, expectedHashes, formatBtc, hashDisplay, headerHash, leadingZeroBits, meetsTarget, merkleLevels, merkleProof, merkleRoot, mine,
    serializeHeader, subsidy, supplyAt, targetToBits, toDisplay, toyBits, toyTarget, verifyMerkleProof, type Header,
} from "./chain";
import { BlockTree, bestBlock, catchUpProbability, catchUpProbabilityExact, channelPay, confirmationsNeeded, greedyBlock, heaviestChain, nodeViews, openChannel, simulateCatchUp, simulateDifficulty, validateBlock } from "./consensus";
import { base58CheckDecode, base58CheckEncode, base58Decode, base58Encode, bech32Decode, bech32Encode, hash160, p2pkhAddress, segwitDecode, segwitEncode, sha256d } from "./encoding";
import { KEY1_ADDRESS, WORLDS, missions, oneEditApart, rankFor } from "./missions";
import { ripemd160 } from "./ripemd160";
import { FEE_BLOCK_LIMIT, FEE_POOL, MERKLE_TXS, SCAM_ITEMS, SCENARIOS, SEED_SMUDGED_SLOT, SEED_WORDS, merkleLeaves, runScenario, seedFirstAddress, validationBlocks, VALIDATION_BITS } from "./scenes";
import { CURVE_ORDER, FIELD_PRIME, SECP256K1, compressPoint, publicKeyBytes, publicPoint, sigFromCompact, sigFromDer, sigToCompact, sigToDer, sign, uncompressPoint, verify } from "./secp256k1";
import { Ledger, OWNERS, coinbaseTx, lockOf, pay, runP2PKH, signTx, startingLedger, pubkeyOf, signDigestAs, sigHash } from "./utxo";
import { TOY_WORDS, childAddress, entropyToWords, seedFromWords, wordsToEntropy } from "./wallet";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const show = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? `0x${x.toString(16)}` : x));
const eq = (name: string, got: unknown, want: unknown) => {
    if (show(got) !== show(want)) fail(`${name}: got ${show(got)}, want ${show(want)}`);
};
const ok = (name: string, cond: boolean) => {
    if (!cond) fail(name);
};
const B = (s: string) => BigInt(s);
const nodeSha256 = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const nodeSha256d = (b: Uint8Array) => nodeSha256(nodeSha256(b));

// ---------- SHA-256 and SHA256d ----------
let hashChecks = 0;
{
    const rnd = seeded(7);
    for (let len = 0; len < 200; len += 7) {
        const m = Uint8Array.from({ length: len }, () => Math.floor(rnd() * 256));
        eq(`sha256d length ${len}`, hex(sha256d(m)), hex(nodeSha256d(m)));
        hashChecks++;
    }
    eq("sha256d of abc", hex(sha256d(utf8("abc"))), "4f8b42c22dd3729b519ba6f68d2da7cc5b2d606d05daed5ad5128cc03e6c6358");
    hashChecks++;
}

// ---------- the genesis block and block 1 ----------
eq("genesis header is 80 bytes", serializeHeader(GENESIS_HEADER).length, 80);
eq("genesis header hash", headerHash(GENESIS_HEADER), GENESIS_HASH);
eq("genesis header hash (node:crypto)", toDisplay(nodeSha256d(serializeHeader(GENESIS_HEADER))), "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f");
eq("genesis coinbase txid is the Merkle root", hashDisplay(fromHex(GENESIS_COINBASE_HEX)), GENESIS_HEADER.merkle);
eq("genesis serialised header", hex(serializeHeader(GENESIS_HEADER)), "0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d1dac2b7c");
const block1: Header = { version: 1, prev: GENESIS_HASH, merkle: "0e3e2357e806b6cdb1f70b54c3a3a17b6714ee1f0e68bebb44a74b1efd512098", time: 1231469665, bits: 0x1d00ffff, nonce: 2573394689 };
eq("block 1 hash", headerHash(block1), "00000000839a8e6886ab5951d76f411475428afc90947ee320161bbf18eb6048");
ok("genesis hash meets its own target", meetsTarget(GENESIS_HASH, bitsToTarget(GENESIS_HEADER.bits)));
ok("a changed nonce breaks the genesis proof of work", !meetsTarget(headerHash({ ...GENESIS_HEADER, nonce: GENESIS_HEADER.nonce + 1 }), bitsToTarget(GENESIS_HEADER.bits)));

// ---------- Merkle trees ----------
{
    // an independent implementation with node:crypto, written differently (recursive)
    const ref = (leaves: Uint8Array[]): Uint8Array => {
        if (leaves.length === 1) return leaves[0];
        const padded = leaves.length % 2 ? [...leaves, leaves[leaves.length - 1]] : leaves;
        const next: Uint8Array[] = [];
        for (let i = 0; i < padded.length; i += 2) next.push(nodeSha256d(Uint8Array.from([...padded[i], ...padded[i + 1]])));
        return ref(next);
    };
    const rnd = seeded(3);
    for (let n = 1; n <= 40; n++) {
        const leaves = Array.from({ length: n }, () => Uint8Array.from({ length: 32 }, () => Math.floor(rnd() * 256)));
        eq(`merkle root of ${n} leaves`, hex(merkleRoot(leaves)), hex(ref(leaves)));
        for (let i = 0; i < n; i++) {
            const proof = merkleProof(leaves, i);
            if (!verifyMerkleProof(leaves[i], proof, merkleRoot(leaves))) fail(`merkle proof n=${n} i=${i}`);
            if (n > 1 && proof.length !== Math.ceil(Math.log2(n))) fail(`proof length n=${n}: ${proof.length}`);
            if (n > 1) {
                const wrong = Uint8Array.from(leaves[i]);
                wrong[0] ^= 1;
                if (verifyMerkleProof(wrong, proof, merkleRoot(leaves))) fail(`a wrong leaf passed the proof n=${n} i=${i}`);
                const other = Uint8Array.from(proof[0].hash);
                other[5] ^= 8;
                if (verifyMerkleProof(leaves[i], [{ ...proof[0], hash: other }, ...proof.slice(1)], merkleRoot(leaves))) fail(`a changed proof hash passed n=${n} i=${i}`);
            }
        }
    }
    eq("merkle root of one leaf is the leaf", hex(merkleRoot([fromHex("ab".repeat(32))])), "ab".repeat(32));
    // the five-transaction example from the developer guide: ABCDEEEE
    const lv = merkleLevels(merkleLeaves());
    eq("five leaves give 4 levels (5, 3, 2, 1)", lv.map((l) => l.length), [5, 3, 2, 1]);
    eq("E is paired with itself", hex(lv[1][2]), hex(sha256d(Uint8Array.from([...lv[0][4], ...lv[0][4]]))));
    eq("EEEE is the hash of EE with itself", hex(lv[2][1]), hex(sha256d(Uint8Array.from([...lv[1][2], ...lv[1][2]]))));
    eq("proof for D is C, AB, EEEE", merkleProof(merkleLeaves(), 3).map((s) => hex(s.hash)), [hex(lv[0][2]), hex(lv[1][0]), hex(lv[2][1])]);
    ok("changing one transaction changes the root", hex(merkleRoot(merkleLeaves())) !== hex(merkleRoot(merkleLeaves(MERKLE_TXS.map((t, i) => (i === 2 ? t + "!" : t))))));
}

// ---------- RIPEMD-160 and HASH160 ----------
{
    const vectors: [string, string][] = [
        ["", "9c1185a5c5e9fc54612808977ee8f548b2258d31"],
        ["a", "0bdc9d2d256b3ee9daae347be6f4dc835a467ffe"],
        ["abc", "8eb208f7e05d987a9b044a8e98c6b087f15a0bfc"],
        ["message digest", "5d0689ef49d2fae572b881b123a85ffa21595f36"],
        ["abcdefghijklmnopqrstuvwxyz", "f71c27109c692c1b56bbdceb5b9d2865b3708dbc"],
        ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "12a053384a9c0c88e405a06c27dcf49ada62eb2b"],
        ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "b0e20b6e3116640286ed3a87a5713079b21f5189"],
        ["1234567890".repeat(8), "9b752e45573d4b39f4dbd3323cab82bf63326bfb"],
        ["a".repeat(1000000), "52783243c1697bdbe16d37f97f68f08325dc1528"],
    ];
    for (const [m, want] of vectors) eq(`RIPEMD-160 of ${JSON.stringify(m.slice(0, 20))} (${m.length} bytes)`, hex(ripemd160(utf8(m))), want);
    let nodeHasIt = true;
    try {
        createHash("ripemd160");
    } catch {
        nodeHasIt = false;
    }
    if (nodeHasIt) {
        const rnd = seeded(5);
        for (let len = 0; len < 300; len += 3) {
            const m = Uint8Array.from({ length: len }, () => Math.floor(rnd() * 256));
            eq(`RIPEMD-160 vs node, length ${len}`, hex(ripemd160(m)), createHash("ripemd160").update(m).digest("hex"));
        }
    }
    eq("HASH160 of the compressed public key of private key 1", hex(hash160(publicKeyBytes(B("1")))), "751e76e8199196d454941c45d1b3a323f1433bd6");
    eq("HASH160 is RIPEMD-160 of SHA-256", hex(hash160(utf8("hello"))), hex(ripemd160(nodeSha256(utf8("hello")))));
}

// ---------- Base58Check ----------
let base58Rejected = 0;
{
    eq("base58 of 0x00 0x00 0x01", base58Encode(Uint8Array.of(0, 0, 1)), "112");
    eq("base58 decode of 112", Array.from(base58Decode("112")!), [0, 0, 1]);
    eq("base58 of a short text (Bitcoin Wiki)", base58Encode(utf8("Hello World!")), "2NEpo7TZRRrLZSi2U");
    eq("base58 rejects a 0", base58Decode("10"), null);
    eq("address from the uncompressed key hash (Bitcoin Wiki)", base58CheckEncode(0, fromHex("010966776006953d5567439e5e39f86a0d273bee")), "16UwLL9Risc3QfPqBUvKofHmBQ7wMtjvM");
    eq("address of private key 1, compressed", p2pkhAddress(publicKeyBytes(B("1"))), "1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH");
    eq("KEY1_ADDRESS in the missions", KEY1_ADDRESS, p2pkhAddress(publicKeyBytes(B("1"))));
    const rnd = seeded(9);
    for (let i = 0; i < 60; i++) {
        const data = Uint8Array.from({ length: 20 }, () => Math.floor(rnd() * 256));
        const a = base58CheckEncode(i % 2 ? 5 : 0, data);
        const d = base58CheckDecode(a);
        if (!d.ok || hex(d.data) !== hex(data) || d.version !== (i % 2 ? 5 : 0)) fail(`base58check round trip ${a}`);
    }
    const ALPHA = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    const a = "16UwLL9Risc3QfPqBUvKofHmBQ7wMtjvM";
    ok("the valid address decodes", base58CheckDecode(a).ok);
    for (let i = 0; i < a.length; i++)
        for (const c of ALPHA) {
            if (c === a[i]) continue;
            const t = a.slice(0, i) + c + a.slice(i + 1);
            if (base58CheckDecode(t).ok) fail(`a typo at ${i} (${c}) was not caught`);
            else base58Rejected++;
        }
    for (let i = 0; i + 1 < a.length; i++) {
        if (a[i] === a[i + 1]) continue;
        const t = a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2);
        if (base58CheckDecode(t).ok) fail(`swapping ${i} and ${i + 1} was not caught`);
        else base58Rejected++;
    }
    for (const bad of ["", "1", "0OIl", a + "1", a.slice(1)]) {
        if (base58CheckDecode(bad).ok) fail(`bad input accepted: ${bad}`);
        else base58Rejected++;
    }
}

// ---------- Bech32 and Bech32m (BIP 173, BIP 350 vectors) ----------
let bechValid = 0;
let bechInvalid = 0;
{
    const validBech32 = ["A12UEL5L", "a12uel5l", "an83characterlonghumanreadablepartthatcontainsthenumber1andtheexcludedcharactersbio1tt5tgs", "abcdef1qpzry9x8gf2tvdw0s3jn54khce6mua7lmqqqxw", "11" + "q".repeat(82) + "c8247j", "split1checkupstagehandshakeupstreamerranterredcaperred2y9e3w", "?1ezyfcl"];
    for (const s of validBech32) {
        const d = bech32Decode(s);
        if (!d.ok || d.value.spec !== "bech32") fail(`BIP 173 valid string rejected: ${s}`);
        else {
            bechValid++;
            if (bech32Encode(d.value.hrp, d.value.data, "bech32") !== s.toLowerCase()) fail(`BIP 173 re-encode: ${s}`);
        }
    }
    const validM = ["A1LQFN3A", "a1lqfn3a", "an83characterlonghumanreadablepartthatcontainsthetheexcludedcharactersbioandnumber11sg7hg6", "abcdef1l7aum6echk45nj3s0wdvt2fg8x9yrzpqzd3ryx", "11" + "l".repeat(83) + "udsr8", "split1checkupstagehandshakeupstreamerranterredcaperredlc445v", "?1v759aa"];
    for (const s of validM) {
        const d = bech32Decode(s);
        if (!d.ok || d.value.spec !== "bech32m") fail(`BIP 350 valid string rejected: ${s}`);
        else {
            bechValid++;
            if (bech32Encode(d.value.hrp, d.value.data, "bech32m") !== s.toLowerCase()) fail(`BIP 350 re-encode: ${s}`);
        }
        const asBech32 = bech32Decode(s);
        if (asBech32.ok && asBech32.value.spec === "bech32") fail(`a Bech32m string was valid Bech32: ${s}`);
    }
    for (const s of validBech32) if (bech32Decode(s).ok && (bech32Decode(s) as { value: { spec: string } }).value.spec === "bech32m") fail(`Bech32 string also valid as Bech32m: ${s}`);
    const c = (n: number) => String.fromCharCode(n);
    const invalid173 = [c(0x20) + "1nwldj5", c(0x7f) + "1axkwrx", c(0x80) + "1eym55h", "an84characterslonghumanreadablepartthatcontainsthenumber1andtheexcludedcharactersbio1569pvx", "pzry9x0s0muk", "1pzry9x0s0muk", "x1b4n0q5v", "li1dgmt3", "de1lg7wt" + c(0xff), "A1G7SGD8", "10a06t8", "1qzzfhee"];
    const invalid350 = [c(0x20) + "1xj0phk", c(0x7f) + "1g6xzxy", c(0x80) + "1vctc34", "an84characterslonghumanreadablepartthatcontainsthetheexcludedcharactersbioandnumber11d6pts4", "qyrz8wqd2c9m", "1qyrz8wqd2c9m", "y1b0jsk6g", "lt1igcx5c0", "in1muywd", "mm1crxm3i", "au1s5cgom", "M1VUXWEZ", "16plkw9", "1p2gdwpf"];
    for (const s of [...invalid173, ...invalid350]) {
        if (bech32Decode(s).ok) fail(`invalid string accepted: ${JSON.stringify(s)}`);
        else bechInvalid++;
    }
    // valid segwit addresses and their scriptPubKeys (witness version byte as OP_n, then a push of the program)
    const spk = (v: number, prog: Uint8Array) => hex(Uint8Array.of(v === 0 ? 0 : 0x50 + v, prog.length, ...prog));
    const validSegwit: [string, string][] = [
        ["BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4", "0014751e76e8199196d454941c45d1b3a323f1433bd6"],
        ["tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7", "00201863143c14c5166804bd19203356da136c985678cd4d27a1b8c6329604903262"],
        ["bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y", "5128751e76e8199196d454941c45d1b3a323f1433bd6751e76e8199196d454941c45d1b3a323f1433bd6"],
        ["BC1SW50QGDZ25J", "6002751e"],
        ["bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs", "5210751e76e8199196d454941c45d1b3a323"],
        ["tb1qqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesrxh6hy", "0020000000c4a5cad46221b2a187905e5266362b99d5e91c6ce24d165dab93e86433"],
        ["tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c", "5120000000c4a5cad46221b2a187905e5266362b99d5e91c6ce24d165dab93e86433"],
        ["bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0", "512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"],
    ];
    for (const [addr, script] of validSegwit) {
        const d = segwitDecode(addr);
        if (!d.ok) fail(`valid segwit address rejected: ${addr} (${d.reason})`);
        else {
            bechValid++;
            eq(`scriptPubKey of ${addr}`, spk(d.version, d.program), script);
            eq(`re-encoding ${addr}`, segwitEncode(d.hrp, d.version, d.program), addr.toLowerCase());
        }
    }
    const invalidSegwit = [
        "tc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq5zuyut", "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd", "tb1z0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqglt7rf",
        "BC1S0XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ54WELL", "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh", "tb1q0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq24jc47",
        "bc1p38j9r5y49hruaue7wxjce0updqjuyyx0kh56v8s25huc6995vvpql3jow4", "BC130XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ7ZWS8R", "bc1pw5dgrnzv",
        "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v8n0nx0muaewav253zgeav", "BC1QR508D6QEJXTDG4Y5R3ZARVARYV98GJ9P", "tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47Zagq",
        "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v07qwwzcrf", "tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vpggkg4j", "bc1gmk9yu",
    ];
    for (const s of invalidSegwit) {
        if (segwitDecode(s).ok) fail(`invalid segwit address accepted: ${s}`);
        else bechInvalid++;
    }
    eq("bc1 address of private key 1", segwitEncode("bc", 0, hash160(publicKeyBytes(B("1")))), "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4");
    eq("taproot address of the x of G (BIP 350)", segwitEncode("bc", 1, fromHex("79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798")), "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0");
    // random single-character typos in a bech32 address are always caught (BCH code detects up to 4 errors)
    const addr = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
    const cs = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
    for (let i = 3; i < addr.length; i++)
        for (const ch of cs) {
            if (ch === addr[i]) continue;
            if (segwitDecode(addr.slice(0, i) + ch + addr.slice(i + 1)).ok) fail(`bech32 typo not caught at ${i}`);
            else bechInvalid++;
        }
}

// ---------- secp256k1 ----------
let curveChecks = 0;
{
    const C = SECP256K1;
    ok("G is on the curve", onCurve(C, C.G));
    ok("the field prime is 2^256 - 2^32 - 977", FIELD_PRIME === (B("1") << B("256")) - (B("1") << B("32")) - B("977"));
    eq("n times G is the point at infinity", mul(C, CURVE_ORDER, C.G), null);
    eq("(n - 1) G is -G", (mul(C, CURVE_ORDER - B("1"), C.G) as { x: bigint; y: bigint }).y, FIELD_PRIME - C.G!.y);
    const known: [number, string, string][] = [
        [1, "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798", "483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8"],
        [2, "c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5", "1ae168fea63dc339a3c58419466ceaeef7f632653266d0e1236431a950cfe52a"],
        [3, "f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9", "388f7b0f632de8140fe337e62a37f3566500a99934c2231b6cb9fd7584b8e672"],
        [4, "e493dbf1c10d80f3581e4904930b1404cc6c13900ee0758474fa94abe8c4cd13", "51ed993ea0d455b75642e2098ea51448d967ae33bfbdfe40cfe97bdc47739922"],
        [5, "2f8bde4d1a07209355b4a7250a5c5128e88b84bddc619ab7cba8d569b240efe4", "d8ac222636e5e3d6d4dba9dda6c9c426f788271bab0d6840dca87d3aa6ac62d6"],
        [6, "fff97bd5755eeea420453a14355235d382f6472f8568a18b2f057a1460297556", "ae12777aacfbb620f3be96017f45c560de80f0f6518fe4a03c870c36b075f297"],
        [7, "5cbdf0646e5db4eaa398f365f2ea7a0e3d419b7e0330e39ce92bddedcac4f9bc", "6aebca40ba255960a3178d6d861a54dba813d0b813fde7b5a5082628087264da"],
        [20, "4ce119c96e2fa357200b559b2f7dd5a5f02d5290aff74b03f3e471b273211c97", "12ba26dcb10ec1625da61fa10a844c676162948271d96967450288ee9233dc3a"],
    ];
    for (const [k, x, y] of known) {
        const P = publicPoint(BigInt(k))!;
        eq(`${k}·G x`, P.x.toString(16).padStart(64, "0"), x);
        eq(`${k}·G y`, P.y.toString(16).padStart(64, "0"), y);
        curveChecks += 2;
    }
    // small multiples by repeated addition (independent of double-and-add)
    let acc = C.G;
    for (let k = 2; k <= 40; k++) {
        acc = add(C, acc, C.G);
        const m = publicPoint(BigInt(k));
        if (!acc || !m || acc.x !== m.x || acc.y !== m.y) fail(`${k}·G by repeated addition differs`);
        if (!onCurve(C, m)) fail(`${k}·G is not on the curve`);
        curveChecks++;
    }
    // the public key in the Bitcoin Wiki's "Technical background of version 1 Bitcoin addresses"
    const wikiKey = B("0x18E14A7B6A307F426A94F8114701E7C8E774E7F9A47E2C2035DB29A206321725");
    const wp = publicPoint(wikiKey)!;
    const uncompressed = "04" + wp.x.toString(16).padStart(64, "0") + wp.y.toString(16).padStart(64, "0");
    eq("wiki public key", uncompressed, "0450863ad64a87ae8a2fe83c1af1a8403cb53f53e486d8511dad8a04887e5b23522cd470243453a299fa9e77237716103abc11a1df38855ed6f2ee187e9c582ba6");
    eq("wiki address", base58CheckEncode(0, hash160(fromHex(uncompressed))), "16UwLL9Risc3QfPqBUvKofHmBQ7wMtjvM");
    // against node:crypto
    const rnd = seeded(21);
    for (let i = 0; i < 12; i++) {
        const priv = Uint8Array.from({ length: 32 }, () => Math.floor(rnd() * 256));
        priv[0] &= 0x7f;
        const e = createECDH("secp256k1");
        e.setPrivateKey(priv);
        const mine = publicPoint(B("0x" + hex(priv)))!;
        eq(`public key ${i} vs node (compressed)`, hex(compressPoint(mine)), e.getPublicKey(null, "compressed").toString("hex"));
        eq(`public key ${i} vs node (uncompressed)`, "04" + mine.x.toString(16).padStart(64, "0") + mine.y.toString(16).padStart(64, "0"), e.getPublicKey(null, "uncompressed").toString("hex"));
        const back = uncompressPoint(compressPoint(mine));
        if (!back || back.x !== mine.x || back.y !== mine.y) fail(`decompression ${i}`);
        curveChecks += 3;
    }
    eq("decompress rejects x with no point on the curve", uncompressPoint(Uint8Array.of(2, ...new Uint8Array(31), 5)), null); // x = 5: 125+7 = 132 is not a square mod p
    eq("decompress rejects a bad prefix", uncompressPoint(Uint8Array.of(5, ...new Uint8Array(32))), null);
    for (const bad of [B("0"), CURVE_ORDER, CURVE_ORDER + B("1"), B("-1")]) {
        try {
            publicPoint(bad);
            fail(`private key ${bad} accepted`);
        } catch {
            curveChecks++;
        }
    }
}

// ---------- ECDSA ----------
let signChecks = 0;
let signRejects = 0;
{
    const rnd = seeded(33);
    const jwkOf = (d: Buffer) => {
        const e = createECDH("secp256k1");
        e.setPrivateKey(d);
        const pub = e.getPublicKey(null, "uncompressed");
        return { kty: "EC", crv: "secp256k1", d: d.toString("base64url"), x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") };
    };
    for (let i = 0; i < 8; i++) {
        const priv = Buffer.from(Uint8Array.from({ length: 32 }, () => Math.floor(rnd() * 256)));
        priv[0] &= 0x7f;
        const k = B("0x" + priv.toString("hex"));
        const pub = publicPoint(k);
        const msg = utf8(`message number ${i}`);
        const digest = sha256d(msg);
        const sig = sign(k, digest);
        ok(`signature ${i} verifies`, verify(pub, digest, sig));
        ok(`low s ${i}`, sig.s <= CURVE_ORDER / B("2"));
        // node verifies OUR signature. Node hashes once, so we give it the single SHA-256 and it hashes again: SHA256d.
        const nodePub = createPublicKey({ key: { kty: "EC", crv: "secp256k1", x: jwkOf(priv).x, y: jwkOf(priv).y }, format: "jwk" });
        const v = createVerify("SHA256");
        v.update(nodeSha256(msg));
        ok(`node verifies our signature ${i}`, v.verify(nodePub, Buffer.from(sigToDer(sig))));
        // we verify NODE's signature
        const nodePriv = createPrivateKey({ key: jwkOf(priv), format: "jwk" });
        const s = createSign("SHA256");
        s.update(nodeSha256(msg));
        const nodeSig = sigFromDer(new Uint8Array(s.sign(nodePriv)));
        ok(`we verify node's signature ${i}`, !!nodeSig && verify(pub, digest, nodeSig));
        // DER round trip
        const der = sigFromDer(sigToDer(sig));
        ok(`DER round trip ${i}`, !!der && der.r === sig.r && der.s === sig.s);
        const comp = sigFromCompact(sigToCompact(sig));
        ok(`compact round trip ${i}`, !!comp && comp.r === sig.r && comp.s === sig.s);
        // things that must NOT verify
        const bad: [string, boolean][] = [
            ["other message", verify(pub, sha256d(utf8(`message number ${i + 1}`)), sig)],
            ["other key", verify(publicPoint(k + B("1")), digest, sig)],
            ["r + 1", verify(pub, digest, { r: sig.r + B("1"), s: sig.s })],
            ["s + 1", verify(pub, digest, { r: sig.r, s: sig.s + B("1") })],
            ["swapped r and s", verify(pub, digest, { r: sig.s, s: sig.r })],
            ["zero r", verify(pub, digest, { r: B("0"), s: sig.s })],
            ["zero s", verify(pub, digest, { r: sig.r, s: B("0") })],
            ["r = n", verify(pub, digest, { r: CURVE_ORDER, s: sig.s })],
            ["s = n", verify(pub, digest, { r: sig.r, s: CURVE_ORDER })],
            ["no key", verify(null, digest, sig)],
        ];
        for (const [name, accepted] of bad) {
            if (accepted) fail(`signature ${i} accepted: ${name}`);
            else signRejects++;
        }
        signChecks += 6;
    }
}

// ---------- UTXO rules ----------
let utxoRejects = 0;
{
    const { ledger, aliceKeys } = startingLedger();
    eq("starting balances", [ledger.balance("alice"), ledger.balance("bob"), ledger.balance("carol")], [120000, 20000, 0]);
    // a good payment: 40,000 + 30,000 in, 65,000 + 4,500 out, fee 500
    const good = pay(ledger, "alice", "bob", 65000, 500, [aliceKeys[0], aliceKeys[1]]);
    const l1 = ledger.clone();
    const supplyBefore = [...l1.utxos.values()].reduce((s, o) => s + o.value, 0);
    const v = l1.apply(good);
    eq("a good payment is accepted with fee 500", v, { ok: true, fee: 500 });
    eq("balances after", [l1.balance("alice"), l1.balance("bob")], [54500, 85000]);
    eq("money is conserved apart from the fee", [...l1.utxos.values()].reduce((s, o) => s + o.value, 0), supplyBefore - 500);
    // the same transaction again: its inputs are now spent
    const again = l1.apply(good);
    ok("replaying a payment is a double spend", !again.ok && again.code === "double-spend");
    const cases: [string, ReturnType<typeof pay>, string][] = [
        ["overspend", pay(ledger, "alice", "bob", 50000, 0, [aliceKeys[0]]), "overspend"],
        ["overspend by one", pay(ledger, "alice", "bob", 40001, 0, [aliceKeys[0]]), "overspend"],
        ["no outputs", { ins: good.ins, outs: [] }, "no-outputs"],
        ["zero output", signTx({ ins: good.ins.map((i) => ({ ...i, pubkey: "", sig: "" })), outs: [{ value: 0, lock: lockOf("bob") }] }, ["alice"]), "bad-output"],
        ["negative output", signTx({ ins: good.ins.map((i) => ({ ...i, pubkey: "", sig: "" })), outs: [{ value: -5, lock: lockOf("bob") }] }, ["alice"]), "bad-output"],
        ["fractional output", signTx({ ins: good.ins.map((i) => ({ ...i, pubkey: "", sig: "" })), outs: [{ value: 10.5, lock: lockOf("bob") }] }, ["alice"]), "bad-output"],
        ["no inputs", { ins: [], outs: [{ value: 5, lock: lockOf("bob") }] }, "no-inputs"],
        ["unknown input", signTx({ ins: [{ txid: "00".repeat(32), vout: 0, pubkey: "", sig: "" }], outs: [{ value: 5, lock: lockOf("bob") }] }, ["alice"]), "missing-input"],
        ["output index too big", signTx({ ins: [{ txid: aliceKeys[0].split(":")[0], vout: 9, pubkey: "", sig: "" }], outs: [{ value: 5, lock: lockOf("bob") }] }, ["alice"]), "missing-input"],
        ["same input twice", signTx({ ins: [good.ins[0], good.ins[0]].map((i) => ({ ...i, pubkey: "", sig: "" })), outs: [{ value: 70000, lock: lockOf("bob") }] }, ["alice"]), "duplicate-input"],
        ["Mallory signs Alice's coin with Alice's public key", signTx({ ins: [{ txid: aliceKeys[0].split(":")[0], vout: 0, pubkey: "", sig: "" }], outs: [{ value: 40000, lock: lockOf("mallory") }] }, ["mallory"]), "wrong-key"],
        ["Bob spends Alice's coin", pay(ledger, "bob", "bob", 100, 0, [aliceKeys[0]]), "wrong-key"],
    ];
    for (const [name, tx, code] of cases) {
        const r = ledger.check(tx);
        if (r.ok || r.code !== code) fail(`${name}: got ${JSON.stringify(r)}, want ${code}`);
        else utxoRejects++;
    }
    // a bad signature: right public key, signature from another key
    const forged = { ...good, ins: good.ins.map((i) => ({ ...i, sig: signDigestAs("mallory", sigHash(good)), pubkey: pubkeyOf("alice") })) };
    const fr = ledger.check(forged);
    if (fr.ok || fr.code !== "bad-signature") fail(`forged signature: ${JSON.stringify(fr)}`);
    else utxoRejects++;
    // tampering after signing: change an output amount
    const tampered = { ...good, outs: [{ value: 66000, lock: lockOf("bob") }, good.outs[1]] };
    const tr = ledger.check(tampered);
    if (tr.ok || tr.code !== "bad-signature") fail(`tampered amount: ${JSON.stringify(tr)}`);
    else utxoRejects++;
    // redirect the change to Mallory after signing
    const redirected = { ...good, outs: [good.outs[0], { value: good.outs[1].value, lock: lockOf("mallory") }] };
    const rr = ledger.check(redirected);
    if (rr.ok || rr.code !== "bad-signature") fail(`redirected change: ${JSON.stringify(rr)}`);
    else utxoRejects++;
    // a double spend in a row
    const l2 = ledger.clone();
    l2.apply(pay(l2, "alice", "bob", 40000, 0, [aliceKeys[0]]));
    const ds = l2.check(pay(ledger, "alice", "carol", 39000, 1000, [aliceKeys[0]]));
    if (ds.ok || ds.code !== "double-spend") fail(`double spend: ${JSON.stringify(ds)}`);
    else utxoRejects++;
    // the scenarios used by the mission
    for (const s of SCENARIOS) {
        const r = runScenario(s.code);
        if (r.ok || r.code !== s.code) fail(`scenario ${s.code}: ${JSON.stringify(r)}`);
    }
    // fees, exactly
    for (const [a, f] of [[1000, 1], [30000, 500], [10, 0], [39999, 1]] as const) {
        const t = pay(ledger, "alice", "bob", a, f, [aliceKeys[0]]);
        const r = ledger.check(t);
        if (!r.ok || r.fee !== f) fail(`fee for amount ${a}: ${JSON.stringify(r)} want ${f}`);
    }
    ok("coinbase is accepted by the ledger", new Ledger().apply(coinbaseTx(1, 5000000000, "alice")).ok);
    // the script, step by step
    const digest = sha256d(utf8("x"));
    const bobSig = signDigestAs("bob", digest);
    ok("P2PKH: right key and signature", runP2PKH(lockOf("bob"), pubkeyOf("bob"), bobSig, digest).ok);
    ok("P2PKH: wrong key", !runP2PKH(lockOf("bob"), pubkeyOf("alice"), signDigestAs("alice", digest), digest).ok);
    ok("P2PKH: wrong signature", !runP2PKH(lockOf("bob"), pubkeyOf("bob"), signDigestAs("alice", digest), digest).ok);
    ok("P2PKH: garbage", !runP2PKH(lockOf("bob"), "zz", "nothing", digest).ok);
    eq("P2PKH runs five steps in order", runP2PKH(lockOf("bob"), pubkeyOf("bob"), bobSig, digest).steps.map((s) => s.op.split(" ")[0]), ["push", "OP_DUP", "OP_HASH160", "push", "OP_EQUALVERIFY", "OP_CHECKSIG"]);
    ok("all four owners have different locks", new Set(OWNERS.map(lockOf)).size === 4);
}

// ---------- proof of work ----------
let powSamples = 0;
{
    const base: Header = { version: 0x20000000, prev: GENESIS_HASH, merkle: "11".repeat(32), time: 1700000000, bits: 0, nonce: 0 };
    for (const bits of [4, 8, 12]) {
        const r = mine({ ...base, bits: toyBits(bits) }, toyTarget(bits));
        const h = hex(nodeSha256d(serializeHeader({ ...base, bits: toyBits(bits), nonce: r.nonce })).reverse());
        ok(`nonce found at ${bits} bits`, r.found);
        eq(`mined hash at ${bits} bits matches node:crypto`, r.hash, h);
        ok(`mined hash has at least ${bits} zero bits`, leadingZeroBits(h) >= bits);
        ok(`mined hash is below the target at ${bits} bits`, BigInt("0x" + h) <= toyTarget(bits));
        // every earlier nonce failed
        for (let n = 0; n < Math.min(r.nonce, 3000); n++) {
            if (meetsTarget(headerHash({ ...base, bits: toyBits(bits), nonce: n }), toyTarget(bits))) fail(`an earlier nonce ${n} also met the target`);
        }
    }
    // the expected number of tries doubles with every bit
    const mean = (bits: number, n: number) => {
        let total = 0;
        for (let i = 0; i < n; i++) total += mine({ ...base, merkle: hex(sha256(utf8(`h${bits}-${i}`))), bits: toyBits(bits) }, toyTarget(bits)).tries;
        powSamples += n;
        return total / n;
    };
    const m6 = mean(6, 400);
    const m10 = mean(10, 120);
    ok(`mean tries at 6 bits is near 64 (got ${m6.toFixed(1)})`, m6 > 64 * 0.75 && m6 < 64 * 1.25);
    ok(`mean tries at 10 bits is near 1024 (got ${m10.toFixed(0)})`, m10 > 1024 * 0.7 && m10 < 1024 * 1.3);
    ok(`16 times more tries for 4 more bits (ratio ${(m10 / m6).toFixed(1)})`, m10 / m6 > 11 && m10 / m6 < 22);
    eq("expected hashes at 12 bits", Math.round(expectedHashes(toyTarget(12))), 4096);
    eq("expected hashes at 20 bits", Math.round(expectedHashes(toyTarget(20))), 1048576);
    // targets and bits (Bitcoin Wiki: Target and Difficulty)
    eq("target of 0x1d00ffff", bitsToTarget(0x1d00ffff), B("0xffff") << B("208"));
    eq("target of 0x1b0404cb", bitsToTarget(0x1b0404cb).toString(16).padStart(64, "0"), "00000000000404cb000000000000000000000000000000000000000000000000");
    ok("difficulty of 0x1d00ffff is 1", difficulty(bitsToTarget(0x1d00ffff)) === 1);
    ok("difficulty of 0x1b0404cb is 16307.42 (Bitcoin Wiki)", Math.abs(difficulty(bitsToTarget(0x1b0404cb)) - 16307.420938) < 1e-4);
    for (const bits of [0x1d00ffff, 0x1b0404cb, 0x17038a6a, 0x1a05db8b, 0x207fffff, 0x1f00ffff]) eq(`bits round trip ${bits.toString(16)}`, targetToBits(bitsToTarget(bits)), bits);
    eq("sign bit handling in compact form", targetToBits(B("0x80")), 0x02008000);
    eq("compact of 0x7f", targetToBits(B("0x7f")), 0x017f0000);
    for (let b = 1; b <= 30; b++) {
        ok(`toy target ${b} is 2^(256-${b}) - 1 after compacting, not above it`, bitsToTarget(toyBits(b)) <= toyTarget(b) + B("1") && bitsToTarget(toyBits(b)) >= toyTarget(b) >> B("1"));
    }
    eq("leading zero bits of 0000f", leadingZeroBits("0000f" + "0".repeat(59)), 16);
    eq("leading zero bits of 0001", leadingZeroBits("0001" + "0".repeat(60)), 15);
    eq("leading zero bits of 8", leadingZeroBits("8" + "0".repeat(63)), 0);
}

// ---------- difficulty adjustment ----------
let adjustChecks = 0;
{
    const t0 = bitsToTarget(0x1b0404cb);
    eq("two weeks exactly: no change", adjustTarget(t0, TARGET_TIMESPAN), t0);
    eq("a week: target halves", adjustTarget(t0, TARGET_TIMESPAN / 2), t0 / B("2"));
    eq("four weeks: target doubles", adjustTarget(t0, TARGET_TIMESPAN * 2), t0 * B("2"));
    eq("one hour: clamped to a quarter of the target (x4 difficulty)", adjustTarget(t0, 3600), t0 / B("4"));
    eq("one day exactly at the clamp edge (3.5 days)", adjustTarget(t0, TARGET_TIMESPAN / 4), t0 / B("4"));
    eq("a year: clamped to four times the target", adjustTarget(t0, 365 * 86400), t0 * B("4"));
    eq("the easiest target cannot get easier", adjustTarget(MAX_TARGET, TARGET_TIMESPAN * 3), MAX_TARGET);
    eq("formula with BigInt", adjustTarget(t0, 1000000), (t0 * B("1000000")) / B(String(TARGET_TIMESPAN)));
    eq("2016 blocks of ten minutes is two weeks", BLOCKS_PER_ADJUSTMENT * 600, 1209600);
    adjustChecks += 8;
    // a hash-rate change returns to ten-minute blocks
    for (const m of [0.5, 0.8, 1.5, 2, 3, 4]) {
        const run = simulateDifficulty(5, { 1: m });
        const last = run[run.length - 1];
        ok(`block time returns to 10 minutes after hash rate x${m} (got ${last.avgBlockMinutes.toFixed(2)})`, Math.abs(last.avgBlockMinutes - 10) < 0.1);
        ok(`the first period after the change takes 10/${m} minutes per block`, Math.abs(run[1].avgBlockMinutes - 10 / m) < 0.1);
        adjustChecks += 2;
    }
    const big = simulateDifficulty(5, { 1: 10 });
    ok("x10 hash rate: the 4x limit makes the first catch-up step too small", big[2].avgBlockMinutes > 3.5 && big[2].avgBlockMinutes < 4.5);
    ok("x10 hash rate: the next period is back to ten minutes", Math.abs(big[3].avgBlockMinutes - 10) < 0.1);
    eq("a quiet network gives difficulty 1 at the start", simulateDifficulty(1, {})[0].difficulty, 1);
}

// ---------- halving and supply ----------
let supplyChecks = 0;
{
    eq("subsidy at 0", subsidy(0), 5000000000);
    eq("subsidy at 209,999", subsidy(209999), 5000000000);
    eq("subsidy at 210,000", subsidy(210000), 2500000000);
    eq("subsidy at 630,000", subsidy(630000), 625000000);
    eq("subsidy at 840,000", subsidy(840000), 312500000);
    eq("subsidy at 1,260,000 is below 1 BTC", subsidy(1260000), 78125000);
    eq("subsidy at 1,259,999 is 1.5625 BTC", subsidy(1259999), 156250000);
    // an independent calculation with BigInt shifts
    let total = B("0");
    for (let era = 0; era < 64; era++) total += (B("5000000000") >> BigInt(era)) * B(String(HALVING_INTERVAL));
    eq("total supply in satoshis (BigInt)", Number(total), 2099999997690000);
    eq("MAX_SUPPLY_SATS", MAX_SUPPLY_SATS, 2099999997690000);
    eq("total supply shown", formatBtc(MAX_SUPPLY_SATS), "20,999,999.9769");
    eq("supply at the first halving", supplyAt(209999), 10500000 * COIN);
    eq("supply after 210,000 blocks of the second era", supplyAt(419999), 15750000 * COIN);
    eq("supply at block 0 is one subsidy", supplyAt(0), 5000000000);
    // brute force for the first 700,000 blocks, summing one block at a time
    let sum = 0;
    for (let h = 0; h < 700000; h++) {
        sum += subsidy(h);
        if (h === 209999 || h === 210000 || h === 419999 || h === 699999) eq(`supplyAt(${h}) equals the one-by-one sum`, supplyAt(h), sum);
    }
    eq("the last block with a subsidy", (() => { let h = 0; while (subsidy(h + HALVING_INTERVAL) > 0) h += HALVING_INTERVAL; return h + HALVING_INTERVAL - 1; })(), 6929999);
    eq("number of eras with a reward", (() => { let n = 0; while (subsidy(n * HALVING_INTERVAL) > 0) n++; return n; })(), 33);
    ok("supply stays below 21 million BTC forever", MAX_SUPPLY_SATS < 21000000 * COIN);
    eq("formatBtc of 1 satoshi", formatBtc(1), "0.00000001");
    eq("formatBtc of 50 BTC", formatBtc(5000000000), "50");
    supplyChecks = 20;
}

// ---------- the attacker's catch-up probability (whitepaper section 11) ----------
let tableChecks = 0;
{
    const near = (name: string, got: number, want: number) => {
        if (Math.abs(got - want) > 5e-8) fail(`${name}: got ${got.toFixed(7)}, want ${want.toFixed(7)}`);
        tableChecks++;
    };
    const q01 = [1.0, 0.2045873, 0.0509779, 0.0131722, 0.0034552, 0.0009137, 0.0002428, 0.0000647, 0.0000173, 0.0000046, 0.0000012];
    q01.forEach((p, z) => near(`q=0.1 z=${z}`, catchUpProbability(0.1, z), p));
    const q03: [number, number][] = [[0, 1.0], [5, 0.1773523], [10, 0.0416605], [15, 0.0101008], [20, 0.0024804], [25, 0.0006132], [30, 0.0001522], [35, 0.0000379], [40, 0.0000095], [45, 0.0000024], [50, 0.0000006]];
    for (const [z, p] of q03) near(`q=0.3 z=${z}`, catchUpProbability(0.3, z), p);
    const small: [number, number][] = [[0.1, 5], [0.15, 8], [0.2, 11], [0.25, 15], [0.3, 24], [0.35, 41], [0.4, 89], [0.45, 340]];
    for (const [q, z] of small) {
        eq(`P < 0.1% needs z = ${z} at q = ${q}`, confirmationsNeeded(q, 0.001), z);
        tableChecks++;
    }
    eq("with half the power the attacker always wins", [catchUpProbability(0.5, 6), catchUpProbability(0.7, 100), confirmationsNeeded(0.5)], [1, 1, null]);
    // The whitepaper uses a Poisson approximation. The exact answer (negative binomial) is what a simulation converges to.
    let mcChecks = 0;
    for (const [q, z] of [[0.1, 1], [0.3, 2], [0.3, 6], [0.4, 3], [0.2, 4], [0.45, 5], [0.1, 3]] as const) {
        const trials = 80000;
        const sim = simulateCatchUp(q, z, trials, 11 + z);
        const exact = catchUpProbabilityExact(q, z);
        const sd = Math.sqrt((exact * (1 - exact)) / trials);
        if (Math.abs(sim - exact) > 4.5 * sd + 1e-4) fail(`simulation q=${q} z=${z}: ${sim.toFixed(4)} vs exact formula ${exact.toFixed(4)}`);
        // the whitepaper's number is close to the exact one, never wildly off
        const wp = catchUpProbability(q, z);
        if (Math.abs(wp - exact) > 0.05 + 0.3 * exact) fail(`whitepaper formula q=${q} z=${z}: ${wp.toFixed(4)} is far from exact ${exact.toFixed(4)}`);
        mcChecks += 2;
    }
    near("exact formula at z = 0", catchUpProbabilityExact(0.2, 0), 1);
    tableChecks += mcChecks;
    let prev = 1;
    for (let z = 1; z < 30; z++) {
        const p = catchUpProbability(0.25, z);
        if (!(p < prev)) fail(`probability does not fall at z=${z}`);
        prev = p;
    }
}

// ---------- block tree, heaviest chain, validation, channel, fees, nodes ----------
let consensusChecks = 0;
{
    const t = new BlockTree();
    const a = t.add(0, "A");
    const b = t.add(0, "B");
    eq("a tie goes to the first seen", t.tip().id, a.id);
    eq("a tie leaves no stale block that has less work", t.stale().filter((id) => t.blocks[id].cumWork < t.tip().cumWork), []);
    const c = t.add(b.id, "B");
    eq("the longer branch wins", t.tip().id, c.id);
    eq("main chain", t.mainChain(), [0, b.id, c.id]);
    eq("stale blocks", t.stale(), [a.id]);
    eq("fork heights", t.forkHeights(), [1]);
    t.add(a.id, "A");
    eq("a tie again after A extends", t.tip().id, c.id);
    t.add(a.id + 2, "A");
    eq("the tip moves when the other side grows", t.tip().height, 3);
    eq("heaviest chain by work, not blocks", heaviestChain([{ id: "X", blockWork: [1, 1, 1, 1, 1] }, { id: "Y", blockWork: [3, 3, 3] }]), "Y");
    eq("heaviest chain when blocks agree", heaviestChain([{ id: "X", blockWork: [5, 5] }, { id: "Y", blockWork: [3, 3] }]), "X");
    consensusChecks += 10;

    // node validation, with each single violation
    const { blocks, ledger, prev } = validationBlocks();
    const verdicts = Object.fromEntries(blocks.map((b) => [b.id, validateBlock(b.block, prev, ledger, VALIDATION_BITS).violations]));
    eq("block A is valid", verdicts.A, []);
    eq("block B: no proof of work", verdicts.B, ["proof-of-work"]);
    eq("block C: wrong Merkle root", verdicts.C, ["merkle-root"]);
    eq("block D: coinbase too big", verdicts.D, ["coinbase-too-big"]);
    eq("block E: contains a double spend", verdicts.E, ["bad-transaction"]);
    eq("block F: wrong parent", verdicts.F, ["prev-mismatch"]);
    eq("an empty block", validateBlock({ header: blocks[0].block.header, txs: [], height: 1 }, prev, ledger, VALIDATION_BITS).violations, ["empty-block"]);
    const noCb = { ...blocks[0].block, txs: [blocks[0].block.txs[1]] };
    ok("a block without a coinbase is rejected", validateBlock(noCb, prev, ledger, VALIDATION_BITS).violations.includes("no-coinbase"));
    consensusChecks += 8;

    // the fee market against brute force over all 2^10 subsets
    let bestFee = 0;
    for (let mask = 0; mask < 1 << FEE_POOL.length; mask++) {
        let size = 0;
        let fee = 0;
        FEE_POOL.forEach((tx, i) => {
            if (mask & (1 << i)) {
                size += tx.vbytes;
                fee += tx.fee;
            }
        });
        if (size <= FEE_BLOCK_LIMIT && fee > bestFee) bestFee = fee;
    }
    eq("knapsack equals brute force", bestBlock(FEE_POOL, FEE_BLOCK_LIMIT).fee, bestFee);
    eq("the fee-rate order also finds the best block here", greedyBlock(FEE_POOL, FEE_BLOCK_LIMIT).fee, bestFee);
    consensusChecks += 2;

    // a payment channel
    let ch = openChannel(50000, 50000);
    const steps: ["a" | "b", number][] = [["a", 5000], ["b", 2000], ["a", 3000]];
    for (const [who, amt] of steps) ch = channelPay(ch, who, amt)!;
    eq("channel balances", [ch.a, ch.b, ch.a + ch.b, ch.updates], [44000, 56000, 100000, 3]);
    eq("overdrawing a channel is refused", [channelPay(ch, "a", 44001), channelPay(ch, "a", 0), channelPay(ch, "b", -5), channelPay(ch, "a", 1.5)], [null, null, null, null]);
    consensusChecks += 2;

    // nodes without a rule can disagree; with a leader they cannot
    let disagree = 0;
    for (let seed = 1; seed <= 50; seed++) {
        const none = nodeViews(seed, 5, "none");
        if (new Set(none).size > 1) disagree++;
        if (new Set(nodeViews(seed, 5, "leader")).size !== 1) fail(`leader seed ${seed} still disagrees`);
    }
    ok(`without a rule the nodes often disagree (${disagree} of 50 runs)`, disagree > 25);
    consensusChecks += 2;
}

// ---------- wallet words ----------
let walletChecks = 0;
{
    eq("the toy word list has 64 words", TOY_WORDS.length, 64);
    eq("the toy word list has no duplicates", new Set(TOY_WORDS).size, 64);
    const rnd = seeded(77);
    for (let i = 0; i < 100; i++) {
        const e = Uint8Array.from({ length: 8 }, () => Math.floor(rnd() * 256));
        const words = entropyToWords(e);
        const back = wordsToEntropy(words);
        if (words.length !== 11 || !back.ok || hex(back.entropy) !== hex(e)) fail(`words round trip ${i}`);
        walletChecks++;
    }
    eq("wrong word count", wordsToEntropy(SEED_WORDS.slice(0, 10)), { ok: false, reason: "count" });
    eq("a word that is not in the list", wordsToEntropy(SEED_WORDS.map((w, i) => (i === 3 ? "bitcoin" : w))), { ok: false, reason: "unknown-word" });
    // with a 2-bit checksum, about 3 in 4 single-word mistakes are noticed. Count them exactly.
    let caught = 0;
    let total = 0;
    for (let i = 0; i < 11; i++)
        for (const w of TOY_WORDS) {
            if (w === SEED_WORDS[i]) continue;
            total++;
            if (!wordsToEntropy(SEED_WORDS.map((x, j) => (j === i ? w : x))).ok) caught++;
        }
    ok(`about 3 in 4 single-word mistakes break the checksum (${caught} of ${total})`, caught / total > 0.7 && caught / total < 0.8);
    // the smudged word: several candidates pass the checksum, exactly one gives the right wallet
    const seed = seedFromWords(SEED_WORDS);
    const candidates = TOY_WORDS.filter((w) => wordsToEntropy(SEED_WORDS.map((x, j) => (j === SEED_SMUDGED_SLOT ? w : x))).ok);
    const exact = candidates.filter((w) => childAddress(seedFromWords(SEED_WORDS.map((x, j) => (j === SEED_SMUDGED_SLOT ? w : x))), 0) === seedFirstAddress());
    ok(`the checksum leaves ${candidates.length} candidates for the smudged word`, candidates.length >= 2 && candidates.length < 64);
    eq("exactly one candidate gives the right address", exact, [SEED_WORDS[SEED_SMUDGED_SLOT]]);
    eq("the same words give the same keys", [childAddress(seed, 0), childAddress(seed, 1)], [childAddress(seedFromWords(SEED_WORDS), 0), childAddress(seedFromWords(SEED_WORDS), 1)]);
    ok("different child indexes give different addresses", childAddress(seed, 0) !== childAddress(seed, 1));
    ok("a passphrase gives a different wallet", childAddress(seedFromWords(SEED_WORDS, "x"), 0) !== childAddress(seed, 0));
    walletChecks += 6;
}

// ---------- the missions ----------
let wrongRejected = 0;
{
    const ids = new Set<string>();
    eq("number of missions", missions.length, 33);
    eq("every world has missions", WORLDS.map((_, w) => missions.some((m) => m.world === w)), WORLDS.map(() => true));
    ok("worlds are in order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world));
    ok("rank at the end", rankFor(missions.length, missions.length).title === "Bitcoin Expert");
    for (const m of missions) {
        if (ids.has(m.id)) fail(`duplicate mission id ${m.id}`);
        ids.add(m.id);
        for (const k of ["title", "story", "goal", "hint", "learned"] as const) if (!m[k] || m[k].trim().length < 8) fail(`${m.id}: ${k} is missing`);
        if (/—/.test(`${m.story} ${m.goal} ${m.hint} ${m.learned}`)) fail(`${m.id}: em dash in text`);
        const q = m.quiz;
        if (q.options.length !== 3 || new Set(q.options).size !== 3) fail(`${m.id}: quiz needs 3 different options`);
        if (!(q.answer >= 0 && q.answer < 3)) fail(`${m.id}: quiz answer out of range`);
        if (m.world < 0 || m.world >= WORLDS.length) fail(`${m.id}: bad world`);
        if (m.check(m.start) === null) fail(`${m.id}: already solved at the start`);
        const r = m.check(m.solution());
        if (r !== null) fail(`${m.id}: the solution fails: ${r}`);
        const w = m.wrong();
        if (w.length < 1) fail(`${m.id}: no wrong answers`);
        for (const a of w) {
            const res = m.check(a);
            if (res === null) fail(`${m.id}: a wrong answer passes: ${JSON.stringify(a).slice(0, 120)}`);
            else if (typeof res !== "string" || res.length < 5) fail(`${m.id}: the rejection has no message`);
            else wrongRejected++;
        }
        if (m.check({}) === null) fail(`${m.id}: an empty answer passes`);
    }
    // oneEditApart
    eq("one edit: change", oneEditApart("abc", "abd"), true);
    eq("one edit: insert", oneEditApart("abc", "abxc"), true);
    eq("one edit: delete", oneEditApart("abc", "ac"), true);
    eq("one edit: same", oneEditApart("abc", "abc"), false);
    eq("one edit: two changes", oneEditApart("abc", "xbz"), false);
    eq("one edit: length differs by 2", oneEditApart("abc", "a"), false);
    // scam list
    ok("the scam list has both kinds", SCAM_ITEMS.some((s) => s.scam) && SCAM_ITEMS.some((s) => !s.scam));
}

const total = wrongRejected;
if (total < 40) fail(`only ${total} wrong answers were tested, need at least 40`);

if (failed > 0) {
    console.log(`\n${failed} check${failed === 1 ? "" : "s"} failed`);
    process.exit(1);
}
console.log(
    `all good: genesis hash and block 1 reproduced from their 80-byte headers, ${hashChecks} SHA256d checks, RIPEMD-160 (9 official vectors), ${base58Rejected} bad Base58Check strings rejected, ${bechValid} valid and ${bechInvalid} invalid Bech32/Bech32m strings (BIP 173/350), ` +
        `${curveChecks} secp256k1 checks and ${signChecks} ECDSA signatures (node:crypto agrees, ${signRejects} forgeries rejected), ${utxoRejects} bad transactions rejected, ${powSamples} mined headers, ${adjustChecks} difficulty checks, supply ${formatBtc(MAX_SUPPLY_SATS)} BTC (${supplyChecks} checks), ` +
        `${tableChecks} whitepaper-table and simulation checks, ${consensusChecks} consensus checks, ${walletChecks} wallet checks, ${missions.length} missions in ${WORLDS.length} worlds solvable and unsolved at the start, ${wrongRejected} wrong answers rejected`,
);
