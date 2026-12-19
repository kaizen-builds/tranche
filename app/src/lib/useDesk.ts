import { useEffect, useState } from "react";
import { checkDesk, loadSandbox, resetSandbox, type Sandbox } from "./sandbox.ts";

/**
 * The issuer desk saved in this browser, checked against the chain once per page. A desk that can't
 * work with the current contracts is cleared, and `notice` says why, so no page shows its stale values.
 */
export function useDesk() {
  const [sb, setSb] = useState<Sandbox | null>(loadSandbox);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const s = loadSandbox();
    if (!s) return;
    let live = true;
    void checkDesk(s).then((why) => {
      if (!live || !why) return;
      resetSandbox();
      setSb(null);
      setNotice(`Your saved desk was made with an earlier version of the site and ${why}, so it was cleared. Set up a new one; it usually takes 1 to 2 minutes on testnet.`);
    });
    return () => { live = false; };
  }, []);
  return { sb, setSb, notice };
}
