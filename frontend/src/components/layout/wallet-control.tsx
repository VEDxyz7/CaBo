"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { connectWallet, discoverWallets, requestSepoliaNetwork, type ConnectedWallet, type DiscoveredWallet } from "@/lib/web3/wallet";
import { Modal } from "../ui/modal";
import { Icon } from "../ui/icon";
interface WalletState { connected: ConnectedWallet | null; disconnect: () => void; open: () => void }
const Context = createContext<WalletState | null>(null);
export function shortAddress(address: string): string { return `${address.slice(0, 6)}…${address.slice(-4)}`; }
export function WalletSession({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState<ConnectedWallet | null>(null);
  const [opened, setOpened] = useState(false);
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const revision = useRef(0);
  const disconnect = useCallback(() => { revision.current++; setConnected(null); }, []);
  useEffect(() => {
    if (!connected) return;
    const provider = connected.eip1193Provider;
    const changed = () => { disconnect(); setMessage("Your account or network changed. Reconnect to verify Sepolia. Private views are not retained."); };
    provider.on?.("accountsChanged", changed);
    provider.on?.("chainChanged", changed);
    provider.on?.("disconnect", changed);
    return () => { provider.removeListener?.("accountsChanged", changed); provider.removeListener?.("chainChanged", changed); provider.removeListener?.("disconnect", changed); };
  }, [connected, disconnect]);
  const discover = async () => {
    setBusy(true); setMessage("");
    try { setWallets(await discoverWallets()); } catch { setMessage("Wallet discovery is unavailable in this browser."); } finally { setBusy(false); }
  };
  const open = () => { setOpened(true); void discover(); };
  const connect = async (wallet: DiscoveredWallet) => {
    const current = ++revision.current;
    setBusy(true); setMessage("");
    try { const result = await connectWallet(wallet); if (current === revision.current) { setConnected(result); setOpened(false); } }
    catch { setMessage("Connection was declined or the wallet is on another network. Switch to Sepolia and try again."); }
    finally { setBusy(false); }
  };
  const switchChain = async (wallet: DiscoveredWallet) => {
    setBusy(true);
    try { await requestSepoliaNetwork(wallet); setMessage("Sepolia selected. You can now connect this wallet."); } catch { setMessage("Network switch was not completed. Select Ethereum Sepolia in your wallet."); } finally { setBusy(false); }
  };
  return <Context.Provider value={{ connected, disconnect, open }}>
    {children}
    {opened && <Modal title={connected ? "Your connection" : "Connect wallet"} onClose={() => { revision.current++; setOpened(false); }}>
      <p className="muted">Connect an injected wallet on Ethereum Sepolia. Practice needs no wallet. Connecting never submits a game transaction.</p>
      {connected ? <div className="wallet-entry"><span>{shortAddress(connected.address)} · Sepolia</span><button className="button secondary" onClick={() => { disconnect(); setOpened(false); }}>Disconnect</button></div> : <div className="wallet-list">
        {wallets.map(wallet => <div className="wallet-entry" key={wallet.info.uuid}><div><strong>{wallet.info.name}</strong><small>Injected browser wallet</small></div><button className="button compact" disabled={busy} onClick={() => void connect(wallet)}>Connect</button><button className="text-button" disabled={busy} onClick={() => void switchChain(wallet)}>Switch network</button></div>)}
        {!wallets.length && !busy && <div className="empty-state"><Icon name="wallet" size={28}/><p>No injected wallet found.</p><small>Enable a browser wallet, then refresh discovery. You can explore every preview without one.</small></div>}
        <button className="button secondary" onClick={() => void discover()} disabled={busy}><Icon name="refresh"/>{busy ? "Looking for wallets…" : "Refresh wallets"}</button>
      </div>}
      {message && <p role="status" className="notice">{message}</p>}
      <div className="modal-footnote"><Icon name="lock"/> No seed phrases, private keys or token permissions requested.</div>
    </Modal>}
  </Context.Provider>;
}
export function useWalletSession(): WalletState {
  const session = useContext(Context);
  if (!session) throw new Error("WalletSession is required.");
  return session;
}
export function WalletControl() {
  const { connected, open } = useWalletSession();
  return <button className="button wallet-button secondary" onClick={open}><Icon name="wallet"/>{connected ? shortAddress(connected.address) : "Connect wallet"}</button>;
}
