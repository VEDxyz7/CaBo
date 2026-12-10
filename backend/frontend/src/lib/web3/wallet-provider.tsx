import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  connectWallet,
  createConnectedWallet,
  discoverWallets,
  requestSepoliaNetwork,
  assertSepoliaChainId,
} from "./wallet";
import type { ConnectedWallet, DiscoveredWallet } from "./wallet";

export interface CaboWalletContextValue {
  readonly wallets: readonly DiscoveredWallet[];
  readonly connectedWallet: ConnectedWallet | null;
  readonly isDiscovering: boolean;
  readonly error: Error | null;
  discover: () => Promise<void>;
  connect: (walletId: string) => Promise<void>;
  switchToSepolia: (walletId?: string) => Promise<void>;
  disconnect: () => void;
}

interface WalletProviderProps {
  readonly children: ReactNode;
  readonly discoveryTimeoutMs?: number;
}

const WalletContext = createContext<CaboWalletContextValue | null>(null);

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

export function WalletProvider({
  children,
  discoveryTimeoutMs = 300,
}: WalletProviderProps) {
  const [wallets, setWallets] = useState<readonly DiscoveredWallet[]>([]);
  const [connectedWallet, setConnectedWallet] = useState<ConnectedWallet | null>(null);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const connectedWalletUnavailable =
    connectedWallet !== null &&
    !wallets.some((wallet) => wallet.info.uuid === connectedWallet.info.uuid);
  const currentConnectedWallet = connectedWalletUnavailable ? null : connectedWallet;
  const unavailableWalletError = useMemo(
    () =>
      connectedWalletUnavailable
        ? new Error("The connected wallet is no longer available")
        : null,
    [connectedWalletUnavailable],
  );
  const currentError = error ?? unavailableWalletError;

  const discover = useCallback(async () => {
    setIsDiscovering(true);
    setError(null);
    try {
      setWallets(await discoverWallets(discoveryTimeoutMs));
    } catch (reason) {
      const nextError = toError(reason);
      setError(nextError);
      throw nextError;
    } finally {
      setIsDiscovering(false);
    }
  }, [discoveryTimeoutMs]);

  useEffect(() => {
    let active = true;
    discoverWallets(discoveryTimeoutMs)
      .then((found) => {
        if (active) setWallets(found);
      })
      .catch((reason: unknown) => {
        if (active) setError(toError(reason));
      });
    return () => {
      active = false;
    };
  }, [discoveryTimeoutMs]);

  const connect = useCallback(
    async (walletId: string) => {
      const selected = wallets.find((wallet) => wallet.info.uuid === walletId);
      if (selected === undefined) {
        const nextError = new Error("The selected wallet is no longer available");
        setError(nextError);
        throw nextError;
      }

      setError(null);
      try {
        setConnectedWallet(await connectWallet(selected));
      } catch (reason) {
        const nextError = toError(reason);
        setError(nextError);
        throw nextError;
      }
    },
    [wallets],
  );

  const switchToSepolia = useCallback(async (walletId?: string) => {
    const targetWalletId = walletId ?? currentConnectedWallet?.info.uuid;
    const selected = wallets.find((wallet) => wallet.info.uuid === targetWalletId);
    if (selected === undefined) {
      const nextError = new Error("Select an available wallet before switching networks");
      setError(nextError);
      throw nextError;
    }

    setError(null);
    try {
      await requestSepoliaNetwork(selected);
      const accounts: unknown = await selected.provider.request({ method: "eth_accounts" });
      if (Array.isArray(accounts) && typeof accounts[0] === "string") {
        setConnectedWallet(await createConnectedWallet(selected, accounts[0]));
      } else {
        setConnectedWallet(null);
      }
    } catch (reason) {
      const nextError = toError(reason);
      setError(nextError);
      throw nextError;
    }
  }, [currentConnectedWallet, wallets]);

  const disconnect = useCallback(() => {
    setConnectedWallet(null);
    setError(null);
  }, []);

  useEffect(() => {
    if (connectedWallet === null) return;
    const provider = connectedWallet.eip1193Provider;
    const selected = wallets.find(
      (wallet) => wallet.info.uuid === connectedWallet.info.uuid,
    );
    if (selected === undefined) return;

    const onAccountsChanged = (...args: unknown[]): void => {
      const value = args[0];
      if (!Array.isArray(value) || typeof value[0] !== "string") {
        setConnectedWallet(null);
        setError(new Error("The selected wallet disconnected its account"));
        return;
      }
      createConnectedWallet(selected, value[0])
        .then(setConnectedWallet)
        .catch((reason: unknown) => {
          setConnectedWallet(null);
          setError(toError(reason));
        });
    };

    const onChainChanged = (...args: unknown[]): void => {
      const value = args[0];
      if (typeof value !== "string") {
        setConnectedWallet(null);
        setError(new Error("The selected wallet returned an invalid chain ID"));
        return;
      }
      try {
        assertSepoliaChainId(value);
        setError(null);
      } catch (reason) {
        setConnectedWallet(null);
        setError(toError(reason));
      }
    };

    const subscribe = provider.on;
    const unsubscribe = provider.removeListener;
    if (typeof subscribe !== "function" || typeof unsubscribe !== "function") {
      return;
    }

    subscribe.call(provider, "accountsChanged", onAccountsChanged);
    subscribe.call(provider, "chainChanged", onChainChanged);
    return () => {
      unsubscribe.call(provider, "accountsChanged", onAccountsChanged);
      unsubscribe.call(provider, "chainChanged", onChainChanged);
    };
  }, [connectedWallet, wallets]);

  const value = useMemo(
    () => ({
      wallets,
      connectedWallet: currentConnectedWallet,
      isDiscovering,
      error: currentError,
      discover,
      connect,
      switchToSepolia,
      disconnect,
    }),
    [
      wallets,
      currentConnectedWallet,
      isDiscovering,
      currentError,
      discover,
      connect,
      switchToSepolia,
      disconnect,
    ],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useCaboWallet(): CaboWalletContextValue {
  const context = useContext(WalletContext);
  if (context === null) {
    throw new Error("useCaboWallet must be used within WalletProvider");
  }
  return context;
}
