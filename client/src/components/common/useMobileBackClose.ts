"use client";

import { useEffect, useRef } from "react";

export function useMobileBackClose(active: boolean, onClose: () => void) {
  const owned = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!active) return;

    if (!owned.current) {
      window.history.pushState({ moviyModal: 1 }, "");
      owned.current = true;
    }

    function onPop() {
      if (!owned.current) return;
      owned.current = false;
      onCloseRef.current();
    }

    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [active]);

  useEffect(() => {
    if (active || !owned.current) return;
    owned.current = false;
    window.history.back();
  }, [active]);

  // A destination can replace the modal's history entry. Do not pop it after
  // navigation, otherwise closing the modal sends the user back from that page.
  return function takeHistoryEntry() {
    const hadEntry = owned.current;
    owned.current = false;
    return hadEntry;
  };
}
