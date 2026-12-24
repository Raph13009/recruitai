"use client";

import { useEffect, useRef } from "react";

/**
 * Brings the target of the link (#id) into view. For a page that arrives in several parts: the browser looks for the
 * target too early, or what loads above pushes it away. Put it in the last part that moves the target.
 */
export function ScrollToAnchor({ id }: { id: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || window.location.hash !== `#${id}`) return;
    done.current = true;
    document.getElementById(id)?.scrollIntoView();
  }, [id]);
  return null;
}
