"use client";

import type { ReactElement } from "react";
import { AesLab, ImageLab, NonceLab, OtpLab, TamperLab } from "./CipherLabs";
import { EcdhToyLab, EcdsaLab, FieldLab, NonceLeakLab, P256Lab, RealLab, ScalarLab, X25519Lab } from "./CurveLabs";
import { AvalancheLab, CollisionLab, ExtendLab, KdfLab, MacPickLab, MineLab, PaddingLab, PreimageLab, RoundsLab } from "./HashLabs";
import { ClockLab, DhLab, DlogLab, InverseLab, ModexpLab } from "./ModLabs";
import { IssueLab, PickLab, RsaKeyLab, RsaPadLab } from "./PkiLabs";
import { DowngradeLab, HandshakeLab, HelloLab, HkdfLab, MitmLab, PfsLab, ScheduleLab } from "./TlsLabs";
import type { LabId } from "../../crypto-lab/missions";
import type { LabProps } from "./ui";

const LABS: Record<LabId, (p: LabProps) => ReactElement> = {
    mine: MineLab,
    rounds: RoundsLab,
    padding: PaddingLab,
    avalanche: AvalancheLab,
    collision: CollisionLab,
    preimage: PreimageLab,
    kdf: KdfLab,
    extend: ExtendLab,
    macpick: MacPickLab,
    otp: OtpLab,
    image: ImageLab,
    aes: AesLab,
    nonce: NonceLab,
    tamper: TamperLab,
    clock: ClockLab,
    modexp: ModexpLab,
    inverse: InverseLab,
    dlog: DlogLab,
    dh: DhLab,
    bigdh: ModexpLab,
    real: RealLab,
    field: FieldLab,
    scalar: ScalarLab,
    "ecdh-toy": EcdhToyLab,
    p256: P256Lab,
    ecdsa: EcdsaLab,
    "nonce-leak": NonceLeakLab,
    x25519: X25519Lab,
    "rsa-key": RsaKeyLab,
    "rsa-pad": RsaPadLab,
    issue: IssueLab,
    pick: PickLab,
    hkdf: HkdfLab,
    hello: HelloLab,
    schedule: ScheduleLab,
    handshake: HandshakeLab,
    mitm: MitmLab,
    downgrade: DowngradeLab,
    pfs: PfsLab,
};

/** The interactive panel for one mission. */
export default function Lab(props: LabProps) {
    const Component = LABS[props.mission.lab];
    return <Component {...props} />;
}
