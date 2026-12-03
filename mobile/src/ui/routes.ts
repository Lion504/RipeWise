import {
  createNavigationContainerRef,
  StackActions,
  type NavigatorScreenParams,
} from "@react-navigation/native";
import type { IdeaOrigin } from "../ideas/ragIdeas";
import type { Idea } from "../ideas/types";
import type { Photo, Produce, Scan } from "../types";

export type ScanRoutes = {
  Capture: undefined;
  Review: { photo: Photo; sample?: boolean };
  Result: { scan: Scan; photo?: Photo; sample?: boolean };
  Recipe: { idea: Idea; origin?: IdeaOrigin; note?: string };
};
export type HistoryRoutes = {
  HistoryHome: { deleted?: boolean; compareWith?: string } | undefined;
  SavedResult: { id: string };
  Compare: { first: string; second: string };
  Recipe: { idea: Idea; origin?: IdeaOrigin; note?: string };
};
export type TabRoutes = {
  Scan: NavigatorScreenParams<ScanRoutes> | undefined;
  History: NavigatorScreenParams<HistoryRoutes> | undefined;
  Facts: undefined;
};
export type RootRoutes = {
  Main: NavigatorScreenParams<TabRoutes> | undefined;
  Settings: undefined;
  Help: undefined;
  Guide:
    | { produce?: Produce; reference?: { id: string; version: string } }
    | undefined;
  About: undefined;
};

export const navigationRef = createNavigationContainerRef<RootRoutes>();
export const showHelp = () => navigationRef.navigate("Help");
export const showSettings = () => navigationRef.navigate("Settings");
export const showScan = () => {
  const main = navigationRef
    .getRootState()
    ?.routes.find((route) => route.name === "Main");
  const scan = main?.state?.routes.find((route) => route.name === "Scan");
  if (scan?.state?.key)
    navigationRef.dispatch({
      ...StackActions.popToTop(),
      target: scan.state.key,
    });
  navigationRef.navigate("Main", { screen: "Scan" });
};
