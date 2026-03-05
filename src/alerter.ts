import { AlertCallback, AlertCondition, AlertEvent, AlertState, AlerterOptions, ThresholdConfig, UpdateResult } from "./types.js";

interface ThresholdState {
  readonly config: ThresholdConfig;
  state: AlertState;
}

export class Alerter {
  #thresholdStates: Map<string, ThresholdState>;
  #callback?: AlertCallback;

  constructor(options: AlerterOptions) {
    if (options.thresholds.length === 0) {
      throw new RangeError("At least one threshold configuration required");
    }

    this.#thresholdStates = new Map(
      options.thresholds.map(config => [
        config.id,
        {
          config,
          state: {
            inBreach: false,
            breachCount: 0,
            lastAlertTime: null,
            previousValues: [],
          },
        },
      ])
    );
    this.#callback = options.callback;
  }

  /** Process new value through all configured thresholds */
  feed(value: number, timestamp: Date = new Date()): UpdateResult {
    let alertEvent: AlertEvent | null = null;
    const newStates = new Map<string, ThresholdState>();

    for (const [id, { config, state }] of this.#thresholdStates) {
      const sample = { timestamp: new Date(timestamp), value };
      const newState = this.#processSample(config, state, sample);
      newStates.set(id, { config, state: newState });

      if (!alertEvent) {
        alertEvent = this.#detectAlert(config, state, newState, sample);
      }
    }

    this.#thresholdStates = newStates;
    const firstState = this.#thresholdStates.values().next().value?.state ?? null;
    return { alert: alertEvent, newState: firstState };
  }

  #processSample(config: ThresholdConfig, state: AlertState, sample: { timestamp: Date; value: number }): AlertState {
    const prevValues = this.#updatePreviousValues(config, state.previousValues, sample);
    const conditionMet = this.#checkCondition(config, state, sample.value, prevValues);
    const breachCount = conditionMet ? state.breachCount + 1 : 0;

    return {
      inBreach: conditionMet,
      breachCount,
      lastAlertTime: state.lastAlertTime,
      previousValues: prevValues,
    };
  }

  #updatePreviousValues(config: ThresholdConfig, prevValues: AlertState["previousValues"], sample: { timestamp: Date; value: number }): AlertState["previousValues"] {
    const updated = [...prevValues, sample];
    const windowMs = "rateWindow" in config ? config.rateWindow : 0;

    if (windowMs > 0) {
      const cutoff = sample.timestamp.getTime() - windowMs;
      return updated.filter(s => s.timestamp.getTime() >= cutoff);
    }
    return updated;
  }

  #checkCondition(config: ThresholdConfig, state: AlertState, value: number, prevValues: AlertState["previousValues"]): boolean {
    const hysteresis = config.hysteresis;
    const currentThreshold = config.threshold;

    switch (config.condition) {
      case AlertCondition.Above:
        return value > (state.inBreach ? currentThreshold - hysteresis : currentThreshold);
      case AlertCondition.Below:
        return value < (state.inBreach ? currentThreshold + hysteresis : currentThreshold);
      case AlertCondition.RateIncrease:
      case AlertCondition.RateDecrease:
        return this.#checkRateCondition(config, prevValues);
      default:
        throw new RangeError(`Invalid condition: ${config.condition satisfies never}`);
    }
  }

  #checkRateCondition(config: ThresholdConfig, samples: AlertState["previousValues"]): boolean {
    if (samples.length < 2) return false;

    const first = samples[0];
    const last = samples[samples.length - 1];
    const deltaTime = last.timestamp.getTime() - first.timestamp.getTime();
    if (deltaTime === 0) return false;

    const rate = ((last.value - first.value) / deltaTime) * 1000;
    return config.condition === AlertCondition.RateIncrease ?
      rate >= config.threshold :
      rate <= -config.threshold;
  }

  #detectAlert(config: ThresholdConfig, prevState: AlertState, newState: AlertState, sample: { timestamp: Date; value: number }): AlertEvent | null {
    if (this.#shouldTriggerAlert(config, prevState, newState)) {
      const eventType = newState.inBreach ? "breach-start" : "breach-end";
      const event: AlertEvent = {
        type: eventType,
        timestamp: sample.timestamp,
        value: sample.value,
        threshold: config,
      };

      newState.lastAlertTime = sample.timestamp;
      newState.breachCount = 0;
      this.#callback?.(event);
      return event;
    }
    return null;
  }

  #shouldTriggerAlert(config: ThresholdConfig, prevState: AlertState, newState: AlertState): boolean {
    if (!newState.inBreach && !prevState.inBreach) return false;

    const stateChanged = newState.inBreach !== prevState.inBreach;
    if (!stateChanged) return false;

    const requiredCount = config.debounceCount;
    if (newState.inBreach && newState.breachCount < requiredCount) return false;

    const cooldownMs = config.cooldownMs;
    const lastAlert = newState.lastAlertTime?.getTime() ?? 0;
    const now = newState.previousValues[newState.previousValues.length - 1]?.timestamp.getTime() ?? 0;
    return now - lastAlert >= cooldownMs;
  }
}