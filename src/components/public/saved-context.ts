import { createContext, useContext } from "react";
export const Context = createContext<{
  name: string;
  rename: (s: string) => void;
  ids: string[];
  busy: boolean;
  toggle: (id: string) => void;
}>({
  name: "",
  rename: () => {},
  ids: [],
  busy: true,
  toggle: () => {},
});
export const useSaved = () => useContext(Context);
