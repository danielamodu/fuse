#![cfg_attr(not(test), no_std)]

use concordium_std::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, SchemaType)]
pub enum FuseStatus {
    Active,
    Tripped,
    Killed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct FuseRecord {
    pub owner: AccountAddress,
    pub proxy_account: AccountAddress,
    pub cis8004_token_id: String,
    pub status: FuseStatus,
    pub policy_hash: [u8; 32],
    pub latest_audit_root: [u8; 32],
    pub last_trip_reason: String,
    pub event_count: u64,
    pub updated_at: Timestamp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct RegisterFuseParams {
    pub fuse_id: [u8; 32],
    pub cis8004_token_id: String,
    pub policy_hash: [u8; 32],
    pub proxy_account: AccountAddress,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct TripFuseParams {
    pub fuse_id: [u8; 32],
    pub reason_code: String,
    pub audit_root: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct KillFuseParams {
    pub fuse_id: [u8; 32],
    pub audit_root: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct ResetFuseParams {
    pub fuse_id: [u8; 32],
    pub new_policy_hash: [u8; 32],
    pub audit_root: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct AnchorAuditRootParams {
    pub fuse_id: [u8; 32],
    pub audit_root: [u8; 32],
    pub event_count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub struct FuseIdParam {
    pub fuse_id: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, SchemaType)]
pub enum FuseEvent {
    Registered {
        fuse_id: [u8; 32],
        owner: AccountAddress,
        proxy_account: AccountAddress,
        cis8004_token_id: String,
        policy_hash: [u8; 32],
    },
    Tripped {
        fuse_id: [u8; 32],
        caller: AccountAddress,
        reason_code: String,
        audit_root: [u8; 32],
    },
    Killed {
        fuse_id: [u8; 32],
        owner: AccountAddress,
        audit_root: [u8; 32],
    },
    Reset {
        fuse_id: [u8; 32],
        owner: AccountAddress,
        new_policy_hash: [u8; 32],
        audit_root: [u8; 32],
    },
    AuditRootAnchored {
        fuse_id: [u8; 32],
        caller: AccountAddress,
        audit_root: [u8; 32],
        event_count: u64,
    },
}

#[derive(Debug, PartialEq, Eq, Reject, Serialize, SchemaType)]
pub enum Error {
    ParseParams,
    ContractSenderNotSupported,
    FuseAlreadyExists,
    FuseNotFound,
    UnauthorizedOwnerOnly,
    UnauthorizedOwnerOrProxy,
    FuseAlreadyKilled,
    InvalidTokenId,
    InvalidReasonCode,
    EventCountRegression,
    LogError,
}

impl From<ParseError> for Error {
    fn from(_: ParseError) -> Self {
        Error::ParseParams
    }
}

impl From<LogError> for Error {
    fn from(_: LogError) -> Self {
        Error::LogError
    }
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S = StateApi> {
    fuses: StateMap<[u8; 32], FuseRecord, S>,
}

fn require_account_sender(ctx: &ReceiveContext) -> Result<AccountAddress, Error> {
    match ctx.sender() {
        Address::Account(acc) => Ok(acc),
        Address::Contract(_) => Err(Error::ContractSenderNotSupported),
    }
}

#[init(contract = "fuse_breaker", event = "FuseEvent", error = "Error")]
fn init(_ctx: &InitContext, state_builder: &mut StateBuilder) -> InitResult<State> {
    Ok(State {
        fuses: state_builder.new_map(),
    })
}

#[receive(
    contract = "fuse_breaker",
    name = "register_fuse",
    parameter = "RegisterFuseParams",
    mutable,
    enable_logger,
    error = "Error"
)]
fn register_fuse(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), Error> {
    let owner = require_account_sender(ctx)?;
    let params: RegisterFuseParams = ctx.parameter_cursor().get()?;
    ensure!(
        !params.cis8004_token_id.is_empty() && params.cis8004_token_id.len() <= 128,
        Error::InvalidTokenId
    );

    let state = host.state_mut();
    ensure!(
        state.fuses.get(&params.fuse_id).is_none(),
        Error::FuseAlreadyExists
    );

    let record = FuseRecord {
        owner,
        proxy_account: params.proxy_account,
        cis8004_token_id: params.cis8004_token_id.clone(),
        status: FuseStatus::Active,
        policy_hash: params.policy_hash,
        latest_audit_root: [0u8; 32],
        last_trip_reason: String::new(),
        event_count: 1,
        updated_at: ctx.metadata().slot_time(),
    };

    let _ = state.fuses.insert(params.fuse_id, record);

    logger.log(&FuseEvent::Registered {
        fuse_id: params.fuse_id,
        owner,
        proxy_account: params.proxy_account,
        cis8004_token_id: params.cis8004_token_id,
        policy_hash: params.policy_hash,
    })?;

    Ok(())
}

#[receive(
    contract = "fuse_breaker",
    name = "trip_fuse",
    parameter = "TripFuseParams",
    mutable,
    enable_logger,
    error = "Error"
)]
fn trip_fuse(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), Error> {
    let caller = require_account_sender(ctx)?;
    let params: TripFuseParams = ctx.parameter_cursor().get()?;
    ensure!(
        !params.reason_code.is_empty() && params.reason_code.len() <= 128,
        Error::InvalidReasonCode
    );

    let now = ctx.metadata().slot_time();
    {
        let mut entry = host
            .state_mut()
            .fuses
            .get_mut(&params.fuse_id)
            .ok_or(Error::FuseNotFound)?;
        ensure!(
            caller == entry.owner || caller == entry.proxy_account,
            Error::UnauthorizedOwnerOrProxy
        );
        ensure!(entry.status != FuseStatus::Killed, Error::FuseAlreadyKilled);

        entry.status = FuseStatus::Tripped;
        entry.latest_audit_root = params.audit_root;
        entry.last_trip_reason = params.reason_code.clone();
        entry.event_count = entry.event_count.saturating_add(1);
        entry.updated_at = now;
    }

    logger.log(&FuseEvent::Tripped {
        fuse_id: params.fuse_id,
        caller,
        reason_code: params.reason_code,
        audit_root: params.audit_root,
    })?;

    Ok(())
}

#[receive(
    contract = "fuse_breaker",
    name = "kill_fuse",
    parameter = "KillFuseParams",
    mutable,
    enable_logger,
    error = "Error"
)]
fn kill_fuse(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), Error> {
    let caller = require_account_sender(ctx)?;
    let params: KillFuseParams = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time();

    {
        let mut entry = host
            .state_mut()
            .fuses
            .get_mut(&params.fuse_id)
            .ok_or(Error::FuseNotFound)?;
        ensure!(caller == entry.owner, Error::UnauthorizedOwnerOnly);

        entry.status = FuseStatus::Killed;
        entry.latest_audit_root = params.audit_root;
        entry.last_trip_reason = String::from("KILLED_BY_OWNER");
        entry.event_count = entry.event_count.saturating_add(1);
        entry.updated_at = now;
    }

    logger.log(&FuseEvent::Killed {
        fuse_id: params.fuse_id,
        owner: caller,
        audit_root: params.audit_root,
    })?;

    Ok(())
}

#[receive(
    contract = "fuse_breaker",
    name = "reset_fuse",
    parameter = "ResetFuseParams",
    mutable,
    enable_logger,
    error = "Error"
)]
fn reset_fuse(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), Error> {
    let caller = require_account_sender(ctx)?;
    let params: ResetFuseParams = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time();

    {
        let mut entry = host
            .state_mut()
            .fuses
            .get_mut(&params.fuse_id)
            .ok_or(Error::FuseNotFound)?;
        ensure!(caller == entry.owner, Error::UnauthorizedOwnerOnly);

        entry.status = FuseStatus::Active;
        entry.policy_hash = params.new_policy_hash;
        entry.latest_audit_root = params.audit_root;
        entry.last_trip_reason = String::new();
        entry.event_count = entry.event_count.saturating_add(1);
        entry.updated_at = now;
    }

    logger.log(&FuseEvent::Reset {
        fuse_id: params.fuse_id,
        owner: caller,
        new_policy_hash: params.new_policy_hash,
        audit_root: params.audit_root,
    })?;

    Ok(())
}

#[receive(
    contract = "fuse_breaker",
    name = "anchor_audit_root",
    parameter = "AnchorAuditRootParams",
    mutable,
    enable_logger,
    error = "Error"
)]
fn anchor_audit_root(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), Error> {
    let caller = require_account_sender(ctx)?;
    let params: AnchorAuditRootParams = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time();

    {
        let mut entry = host
            .state_mut()
            .fuses
            .get_mut(&params.fuse_id)
            .ok_or(Error::FuseNotFound)?;
        ensure!(
            caller == entry.owner || caller == entry.proxy_account,
            Error::UnauthorizedOwnerOrProxy
        );
        ensure!(
            params.event_count >= entry.event_count,
            Error::EventCountRegression
        );

        entry.latest_audit_root = params.audit_root;
        entry.event_count = params.event_count;
        entry.updated_at = now;
    }

    logger.log(&FuseEvent::AuditRootAnchored {
        fuse_id: params.fuse_id,
        caller,
        audit_root: params.audit_root,
        event_count: params.event_count,
    })?;

    Ok(())
}

#[receive(
    contract = "fuse_breaker",
    name = "get_fuse_state",
    parameter = "FuseIdParam",
    return_value = "Option<FuseRecord>",
    error = "Error"
)]
fn get_fuse_state(
    ctx: &ReceiveContext,
    host: &Host<State>,
) -> Result<Option<FuseRecord>, Error> {
    let params: FuseIdParam = ctx.parameter_cursor().get()?;
    Ok(host.state().fuses.get(&params.fuse_id).map(|r| r.clone()))
}

#[receive(
    contract = "fuse_breaker",
    name = "is_active",
    parameter = "FuseIdParam",
    return_value = "bool",
    error = "Error"
)]
fn is_active(ctx: &ReceiveContext, host: &Host<State>) -> Result<bool, Error> {
    let params: FuseIdParam = ctx.parameter_cursor().get()?;
    Ok(host
        .state()
        .fuses
        .get(&params.fuse_id)
        .map(|r| r.status == FuseStatus::Active)
        .unwrap_or(false))
}
