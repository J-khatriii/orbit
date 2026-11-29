import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { searchApi } from "./searchApi.js";

export const MIN_QUERY_LENGTH = 2;

// The value, but only after it has stopped changing for a moment.
export const useDebouncedValue = (value, delay = 250) => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);

  return debounced;
};

export const useSearch = (workspaceId, text) => {
  return useQuery({
    queryKey: ["workspaces", workspaceId, "search", text],
    queryFn: () => {
      return searchApi.search(workspaceId, text);
    },
    enabled: Boolean(workspaceId) && text.length >= MIN_QUERY_LENGTH,
    // Keep showing the last results while the next ones load, so the list doesn't flicker.
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
};
