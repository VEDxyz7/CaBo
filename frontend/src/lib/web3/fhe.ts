import type { Handle } from "./contracts";
/** Version-specific Zama SDK calls belong in an injected client, never in UI or preview.
 * Public output is not authoritative until the receiving Solidity method verifies it.
 * No default client, fabricated proof, plaintext fallback or client-controlled pause. */
export interface DecryptionContext { chainId: 11155111; contract: string; gameId: bigint; viewer: string; requestId: bigint }
export interface PublicDisclosure { abiEncodedClearValues: Handle; decryptionProof: Handle }
export interface FheClientPort {
  publicDecrypt(handles: readonly Handle[]): Promise<PublicDisclosure>;
  privateDecrypt(context: DecryptionContext, handles: readonly Handle[]): Promise<ReadonlyMap<Handle, bigint>>;
}
export interface AuthorizedPrivateRequest { context: DecryptionContext; handles: readonly Handle[]; permittedHandles: ReadonlySet<Handle> }
export function createDecryptionGateway(client: FheClientPort) {
  return {
    async privateView(request: AuthorizedPrivateRequest) {
      // Local filter prevents accidental over-requesting; the relayer's on-chain ACL remains authority.
      if (!request.handles.every(handle => request.permittedHandles.has(handle))) throw new Error("This view includes an unauthorized handle.");
      const result = await client.privateDecrypt(request.context, request.handles);
      return new Map(request.handles.map(handle => {
        const value = result.get(handle);
        if (value === undefined || value < BigInt(0) || value >= BigInt(52)) throw new Error("Invalid private card result.");
        return [handle, value] as const;
      }));
    },
    publicDisclosure(handles: readonly Handle[]) {
      if (!handles.length) throw new Error("A public request needs confirmed handles.");
      return client.publicDecrypt(handles);
    },
  };
}
export function privateContextKey(context: DecryptionContext): string { return `${context.chainId}:${context.contract.toLowerCase()}:${context.gameId}:${context.viewer.toLowerCase()}:${context.requestId}`; }
