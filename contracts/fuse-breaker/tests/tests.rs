use concordium_smart_contract_testing::*;
use fuse_breaker::*;

const OWNER: AccountAddress = AccountAddress([1u8; 32]);
const PROXY: AccountAddress = AccountAddress([2u8; 32]);
const ATTACKER: AccountAddress = AccountAddress([3u8; 32]);
const ACC_INITIAL_BALANCE: Amount = Amount::from_ccd(10_000);

fn setup_chain_and_contract() -> (Chain, ContractAddress) {
    let mut chain = Chain::new();
    chain.create_account(Account::new(OWNER, ACC_INITIAL_BALANCE));
    chain.create_account(Account::new(PROXY, ACC_INITIAL_BALANCE));
    chain.create_account(Account::new(ATTACKER, ACC_INITIAL_BALANCE));

    let module = module_load_v1("dist/module.wasm.v1").expect("module.wasm.v1 should load");
    let deployment = chain
        .module_deploy_v1(Signer::with_one_key(), OWNER, module)
        .expect("module deploy succeeds");

    let init = chain
        .contract_init(
            Signer::with_one_key(),
            OWNER,
            Energy::from(10_000),
            InitContractPayload {
                amount: Amount::zero(),
                mod_ref: deployment.module_reference,
                init_name: OwnedContractName::new_unchecked("init_fuse_breaker".into()),
                param: OwnedParameter::empty(),
            },
        )
        .expect("init_fuse_breaker succeeds");

    (chain, init.contract_address)
}

fn call_register(
    chain: &mut Chain,
    contract: ContractAddress,
    invoker: AccountAddress,
    fuse_id: [u8; 32],
    policy_hash: [u8; 32],
    amount: Amount,
) -> Result<ContractInvokeSuccess, ContractInvokeError> {
    let params = RegisterFuseParams {
        fuse_id,
        cis8004_token_id: "JyP9TtQC3HCNrTYR3sc2T".into(),
        policy_hash,
        proxy_account: PROXY,
    };
    chain.contract_update(
        Signer::with_one_key(),
        invoker,
        Address::Account(invoker),
        Energy::from(10_000),
        UpdateContractPayload {
            amount,
            address: contract,
            receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.register_fuse".into()),
            message: OwnedParameter::from_serial(&params).unwrap(),
        },
    )
}

fn query_is_active(chain: &Chain, contract: ContractAddress, fuse_id: [u8; 32]) -> bool {
    let res = chain
        .contract_invoke(
            OWNER,
            Address::Account(OWNER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.is_active".into()),
                message: OwnedParameter::from_serial(&FuseIdParam { fuse_id }).unwrap(),
            },
        )
        .expect("is_active view succeeds");
    res.parse_return_value().expect("parse bool")
}

fn query_state(
    chain: &Chain,
    contract: ContractAddress,
    fuse_id: [u8; 32],
) -> Option<FuseRecord> {
    let res = chain
        .contract_invoke(
            OWNER,
            Address::Account(OWNER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.get_fuse_state".into()),
                message: OwnedParameter::from_serial(&FuseIdParam { fuse_id }).unwrap(),
            },
        )
        .expect("get_fuse_state view succeeds");
    res.parse_return_value().expect("parse Option<FuseRecord>")
}

#[test]
fn register_trip_anchor_kill_reset_happy_path() {
    let (mut chain, contract) = setup_chain_and_contract();
    let fuse_id = [9u8; 32];
    let policy_hash = [11u8; 32];

    assert!(!query_is_active(&chain, contract, fuse_id));

    call_register(&mut chain, contract, OWNER, fuse_id, policy_hash, Amount::zero())
        .expect("register succeeds");
    assert!(query_is_active(&chain, contract, fuse_id));

    // Duplicate registration rejected
    let dup = call_register(&mut chain, contract, OWNER, fuse_id, policy_hash, Amount::zero())
        .expect_err("duplicate fuse_id rejected");
    assert_eq!(dup.return_value(), Some(to_bytes(&Error::FuseAlreadyExists).as_slice()));

    // Proxy anchors an Article 12 audit root while remaining active
    let root1 = [21u8; 32];
    chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked(
                    "fuse_breaker.anchor_audit_root".into(),
                ),
                message: OwnedParameter::from_serial(&AnchorAuditRootParams {
                    fuse_id,
                    audit_root: root1,
                    event_count: 2,
                })
                .unwrap(),
            },
        )
        .expect("proxy anchor_audit_root succeeds");
    assert!(query_is_active(&chain, contract, fuse_id));
    let rec = query_state(&chain, contract, fuse_id).unwrap();
    assert_eq!(rec.latest_audit_root, root1);
    assert_eq!(rec.event_count, 2);

    // Event count regression rejected
    let reg_err = chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked(
                    "fuse_breaker.anchor_audit_root".into(),
                ),
                message: OwnedParameter::from_serial(&AnchorAuditRootParams {
                    fuse_id,
                    audit_root: root1,
                    event_count: 1,
                })
                .unwrap(),
            },
        )
        .expect_err("event count regression rejected");
    assert_eq!(reg_err.return_value(), Some(to_bytes(&Error::EventCountRegression).as_slice()));

    // Proxy trips fuse on prompt-injection detection
    let trip_root = [33u8; 32];
    chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.trip_fuse".into()),
                message: OwnedParameter::from_serial(&TripFuseParams {
                    fuse_id,
                    reason_code: "COUNTERPARTY_UNVERIFIED".into(),
                    audit_root: trip_root,
                })
                .unwrap(),
            },
        )
        .expect("proxy trip_fuse succeeds");
    assert!(!query_is_active(&chain, contract, fuse_id));
    let tripped = query_state(&chain, contract, fuse_id).unwrap();
    assert_eq!(tripped.status, FuseStatus::Tripped);
    assert_eq!(tripped.last_trip_reason, "COUNTERPARTY_UNVERIFIED");
    assert_eq!(tripped.latest_audit_root, trip_root);

    // Owner kills fuse permanently until owner reset
    let kill_root = [44u8; 32];
    chain
        .contract_update(
            Signer::with_one_key(),
            OWNER,
            Address::Account(OWNER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.kill_fuse".into()),
                message: OwnedParameter::from_serial(&KillFuseParams {
                    fuse_id,
                    audit_root: kill_root,
                })
                .unwrap(),
            },
        )
        .expect("owner kill_fuse succeeds");
    assert!(!query_is_active(&chain, contract, fuse_id));
    let killed = query_state(&chain, contract, fuse_id).unwrap();
    assert_eq!(killed.status, FuseStatus::Killed);

    // Proxy cannot downgrade Killed to Tripped
    let killed_err = chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.trip_fuse".into()),
                message: OwnedParameter::from_serial(&TripFuseParams {
                    fuse_id,
                    reason_code: "OVERWRITE".into(),
                    audit_root: [55u8; 32],
                })
                .unwrap(),
            },
        )
        .expect_err("proxy cannot overwrite Killed state");
    assert_eq!(killed_err.return_value(), Some(to_bytes(&Error::FuseAlreadyKilled).as_slice()));

    // Owner resets fuse with rotated policy_hash
    let new_policy = [77u8; 32];
    let reset_root = [88u8; 32];
    chain
        .contract_update(
            Signer::with_one_key(),
            OWNER,
            Address::Account(OWNER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.reset_fuse".into()),
                message: OwnedParameter::from_serial(&ResetFuseParams {
                    fuse_id,
                    new_policy_hash: new_policy,
                    audit_root: reset_root,
                })
                .unwrap(),
            },
        )
        .expect("owner reset_fuse succeeds");
    assert!(query_is_active(&chain, contract, fuse_id));
    let reset = query_state(&chain, contract, fuse_id).unwrap();
    assert_eq!(reset.status, FuseStatus::Active);
    assert_eq!(reset.policy_hash, new_policy);
    assert_eq!(reset.last_trip_reason, "");
}

#[test]
fn unauthorized_callers_and_non_payable_rejected() {
    let (mut chain, contract) = setup_chain_and_contract();
    let fuse_id = [5u8; 32];
    let policy_hash = [6u8; 32];

    // Non-payable check: sending 1 CCD fails
    call_register(&mut chain, contract, OWNER, fuse_id, policy_hash, Amount::from_ccd(1))
        .expect_err("non-payable register_fuse rejects attached CCD");

    call_register(&mut chain, contract, OWNER, fuse_id, policy_hash, Amount::zero())
        .expect("register succeeds");

    // Proxy cannot call owner-only kill_fuse or reset_fuse
    let proxy_kill = chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.kill_fuse".into()),
                message: OwnedParameter::from_serial(&KillFuseParams {
                    fuse_id,
                    audit_root: [1u8; 32],
                })
                .unwrap(),
            },
        )
        .expect_err("proxy cannot kill_fuse");
    assert_eq!(
        proxy_kill.return_value(),
        Some(to_bytes(&Error::UnauthorizedOwnerOnly).as_slice())
    );

    let proxy_reset = chain
        .contract_update(
            Signer::with_one_key(),
            PROXY,
            Address::Account(PROXY),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.reset_fuse".into()),
                message: OwnedParameter::from_serial(&ResetFuseParams {
                    fuse_id,
                    new_policy_hash: [2u8; 32],
                    audit_root: [3u8; 32],
                })
                .unwrap(),
            },
        )
        .expect_err("proxy cannot reset_fuse");
    assert_eq!(
        proxy_reset.return_value(),
        Some(to_bytes(&Error::UnauthorizedOwnerOnly).as_slice())
    );

    // Random attacker cannot trip_fuse or anchor_audit_root
    let attacker_trip = chain
        .contract_update(
            Signer::with_one_key(),
            ATTACKER,
            Address::Account(ATTACKER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked("fuse_breaker.trip_fuse".into()),
                message: OwnedParameter::from_serial(&TripFuseParams {
                    fuse_id,
                    reason_code: "ATTACK".into(),
                    audit_root: [4u8; 32],
                })
                .unwrap(),
            },
        )
        .expect_err("attacker cannot trip_fuse");
    assert_eq!(
        attacker_trip.return_value(),
        Some(to_bytes(&Error::UnauthorizedOwnerOrProxy).as_slice())
    );

    let attacker_anchor = chain
        .contract_update(
            Signer::with_one_key(),
            ATTACKER,
            Address::Account(ATTACKER),
            Energy::from(10_000),
            UpdateContractPayload {
                amount: Amount::zero(),
                address: contract,
                receive_name: OwnedReceiveName::new_unchecked(
                    "fuse_breaker.anchor_audit_root".into(),
                ),
                message: OwnedParameter::from_serial(&AnchorAuditRootParams {
                    fuse_id,
                    audit_root: [4u8; 32],
                    event_count: 99,
                })
                .unwrap(),
            },
        )
        .expect_err("attacker cannot anchor_audit_root");
    assert_eq!(
        attacker_anchor.return_value(),
        Some(to_bytes(&Error::UnauthorizedOwnerOrProxy).as_slice())
    );
}
