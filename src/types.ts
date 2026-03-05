import type { ThresholdConfig } from "./types.js";

/** Type of condition that triggers an alert */
export enum AlertCondition {
  /** Value exceeds upper threshold */
  Above = "above",
  /** Value drops below lower threshold */
  Below = "below",
  /** Rate of increase exceeds threshold */
  RateIncrease = "rate-increase",
  /** Rate of decrease exceeds threshold */
  RateDecrease = "rate-decrease",
}

/**
 * Configuration for a threshold condition to monitor
 * @remarks For rate-based conditions, `rateWindow` is required
 */
export type ThresholdConfig =
  | {
      /** Condition type for simple threshold checks */
      readonly condition: AlertCondition.Above | AlertCondition.Below;
      /** Threshold value to compare against */
      readonly threshold: number;
      /** Hysteresis band to prevent flapping */
      readonly hysteresis: number;
      /** Consecutive breaches needed before alert */
      readonly debounceCount: number;
      /** Minimum milliseconds between alerts */
      readonly cooldownMs: number;
    }
  | {
      /** Condition type for rate-of-change checks */
      readonly condition: AlertCondition.RateIncrease | AlertCondition.RateDecrease;
      /** Threshold rate (units/second) */
      readonly threshold: number;
      /** Hysteresis band for rate clearance */
      readonly hysteresis: number;
      /** Consecutive breaches needed */
      readonly debounceCount: number;
      /** Cooldown period in milliseconds */
      readonly cooldownMs: number;
      /** Measurement window in milliseconds */
      readonly rateWindow: number;
    };

/** Payload emitted when alert state changes */
export interface AlertEvent {
  /** Transition type: breach start or end */
  readonly type: "breach-start" | "breach-end";
  /** Time of state change detection */
  readonly timestamp: Date;
  /** Value that triggered the transition */
  readonly value: number;
  /** Threshold configuration responsible */
  readonly threshold: ThresholdConfig;
}

/** Internal tracking state for a single threshold */
export interface AlertState {
  /** Current breach status */
  readonly inBreach: boolean;
  /** Consecutive breach count */
  readonly breachCount: number;
  /** Last alert emission time */
  readonly lastAlertTime: Date | null;
  /** Timestamped values for rate calculations */
  readonly previousValues: readonly {
    readonly timestamp: Date;
    readonly value: number;
  }[];
}

/** Result from processing a new value */
export interface UpdateResult {
  /** Generated alert event if triggered */
  readonly alert: AlertEvent | null;
  /** Updated tracking state */
  readonly newState: AlertState;
}

/** Configuration for creating a threshold alerter instance */
export interface AlerterOptions {
  /** Threshold configurations to monitor */
  readonly thresholds: readonly ThresholdConfig[];
  /** Optional event callback handler */
  readonly callback?: AlertCallback;
}

/** Handler signature for alert events */
export type AlertCallback = (event: AlertEvent) => void;