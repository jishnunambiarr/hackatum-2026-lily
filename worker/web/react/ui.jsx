import React, { useSyncExternalStore } from "react";
import { IconButton, Tooltip } from "@radix-ui/themes";
import { store } from "../store.js";
export const useAccount = () =>
  useSyncExternalStore(store.subscribe, store.get);
export function IconControl({ label, children, ...props }) {
  return (
    <Tooltip content={label}>
      <IconButton aria-label={label} variant="ghost" size="3" {...props}>
        {children}
      </IconButton>
    </Tooltip>
  );
}
export function Status({ children, ...props }) {
  return children ? (
    <p className="status" role="status" {...props}>
      {children}
    </p>
  ) : null;
}
