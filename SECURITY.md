# Security Policy

## Supported versions

Fuse is under active hackathon development and has not shipped a stable release line.
Security reports are welcome for the current development branch.

## Reporting a vulnerability

Please open a private security advisory on the
[Fuse repository](https://github.com/danielamodu/fuse) or contact the maintainer
directly through the repository's security contact channel.

Include reproduction steps, affected component (`contracts/fuse-breaker`,
`packages/fuse`, `apps/console`, `deploy`), and impact.

## Testnet software statement

The deployed Fuse stack currently runs against **Concordium Testnet** and uses **mock
identity attestation**. Nothing in the current deployment represents a mainnet custody or
identity guarantee.

- The fuse-breaker contract deployed today is a **testnet deployment**.
- The human identity behind a guard is a **mock / local test commitment** until the real
  Concordium Verify & Access attestation path is wired into production.
- Live settlement and sponsored transactions are on Testnet.

Any cryptographic or custody guarantee described for Testnet is scoped to that network.

## Production expectations

Before any mainnet use, the roadmap items in the README (KMS/HSM custody, contract audit,
mainnet deploy, real Verify & Access gate, etc.) must be completed.
