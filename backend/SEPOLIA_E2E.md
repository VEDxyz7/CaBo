# Sepolia end-to-end evidence

Status: **PENDING**. Token configuration was verified read-only on Sepolia on 2026-12-09. No contracts were deployed and no transactions were sent.

Required before claim:

1. **Verified read-only:** cUSDTMock wrapper, underlying mock USDT, ERC-7984 support, decimals/rate and registry mapping. Exact results are in the G2 gate report.
2. **Pending:** deploy `CardSampler` and `CaboGame` to chain 11155111, only after separate authorization at the G5 gate.
3. **Pending:** distinct-wallet paid game, mint/shield/approve/fund, public decrypt/proof lifecycle, refunds/payouts.
4. **Pending:** live Sepolia sampler HCU and relayer/proof latency measurements.
5. Record transaction hashes, address, final ranks and refund outcome only after confirmed transactions.
