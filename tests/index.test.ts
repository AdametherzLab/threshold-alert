import { describe, it, expect, mock } from "bun:test";
import { Alerter, AlertCondition, type ThresholdConfig, type AlertEvent } from "../src/index.ts";

describe("Alerter", () => {
  const baseTime = 1716500000000;

  it("should trigger and resolve above threshold with hysteresis", () => {
    const config: ThresholdConfig = {
      id: "temp-high",
      condition: AlertCondition.Above,
      threshold: 90,
      hysteresis: 5,
      debounceCount: 1,
      cooldownMs: 0,
    };

    const alerter = new Alerter({
      thresholds: [config],
    });

    let result = alerter.feed(95, new Date(baseTime));
    expect(result.alert).not.toBeNull();
    expect(result.alert?.type).toBe("breach-start");

    result = alerter.feed(87, new Date(baseTime + 1000));
    expect(result.alert).toBeNull();

    result = alerter.feed(84, new Date(baseTime + 2000));
    expect(result.alert).not.toBeNull();
    expect(result.alert?.type).toBe("breach-end");
  });

  it("should debounce alerts until condition persists", () => {
    const config: ThresholdConfig = {
      id: "pressure-drop",
      condition: AlertCondition.Below,
      threshold: 30,
      hysteresis: 0,
      debounceCount: 1,
      cooldownMs: 0,
    };

    let currentTime = baseTime;
    const alerter = new Alerter({
      thresholds: [config],
    });

    let result = alerter.feed(25, new Date(currentTime));
    expect(result.alert).not.toBeNull();

    currentTime += 500;
    result = alerter.feed(28, new Date(currentTime));
    expect(result.alert).toBeNull();
  });

  it("should enforce cooldown period between triggers", () => {
    const config: ThresholdConfig = {
      id: "voltage-spike",
      condition: AlertCondition.Above,
      threshold: 240,
      hysteresis: 0,
      debounceCount: 1,
      cooldownMs: 3000,
    };

    const alerter = new Alerter({
      thresholds: [config],
    });

    let result = alerter.feed(250, new Date(baseTime));
    expect(result.alert).not.toBeNull();

    result = alerter.feed(242, new Date(baseTime + 1000));
    expect(result.alert).toBeNull();

    result = alerter.feed(239, new Date(baseTime + 4000));
    result = alerter.feed(241, new Date(baseTime + 4001));
    expect(result.alert).not.toBeNull();
  });

  it("should detect rate-of-change rise condition", () => {
    const config: ThresholdConfig = {
      id: "temp-rise",
      condition: AlertCondition.RateIncrease,
      threshold: 5,
      hysteresis: 0,
      debounceCount: 1,
      cooldownMs: 0,
      rateWindow: 2000,
    };

    const timestamps = [baseTime, baseTime + 1000, baseTime + 2000];
    const values = [20, 25, 31];

    const alerter = new Alerter({
      thresholds: [config],
    });

    alerter.feed(values[0], new Date(timestamps[0]));
    const secondResult = alerter.feed(values[1], new Date(timestamps[1]));
    expect(secondResult.alert).not.toBeNull();

    const thirdResult = alerter.feed(values[2], new Date(timestamps[2]));
    expect(thirdResult.alert).toBeNull();
  });

  it("should prevent re-triggering until hysteresis band exited", () => {
    const config: ThresholdConfig = {
      id: "level-low",
      condition: AlertCondition.Below,
      threshold: 50,
      hysteresis: 10,
      debounceCount: 1,
      cooldownMs: 0,
    };

    const alerter = new Alerter({
      thresholds: [config],
    });

    let result = alerter.feed(45, new Date(baseTime));
    expect(result.alert?.type).toBe("breach-start");

    result = alerter.feed(55, new Date(baseTime + 1000));
    expect(result.alert).toBeNull();

    result = alerter.feed(49, new Date(baseTime + 2000));
    expect(result.alert).toBeNull();

    result = alerter.feed(61, new Date(baseTime + 3000));
    expect(result.alert?.type).toBe("breach-end");
  });
});