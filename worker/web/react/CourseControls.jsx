import React, { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
export function useLoad(load, deps) {
  const [result, set] = useState({});
  useEffect(() => {
    let current = true;
    set({});
    Promise.resolve()
      .then(load)
      .then(
        (data) => current && set({ data }),
        (error) => current && set({ error: error.message }),
      );
    return () => {
      current = false;
    };
  }, deps);
  return result;
}
export function Resource({ href, icon: Icon, children }) {
  return (
    <a className="course-resource" href={href}>
      <Icon size={18} />
      <span>{children}</span>
      <ArrowUpRight size={16} />
    </a>
  );
}
