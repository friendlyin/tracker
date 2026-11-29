import { createFileRoute } from "@tanstack/react-router";
import { BLOCKS, type ScoreSettings } from "../../../shared/score/settings";
import { BLOCK_LABEL, useScoreSettings, useUpdateScoreSettings } from "../../features/score/api";
import { Row, SectionLabel } from "../../ui/Row";
import { Screen } from "../../ui/Screen";
import { Stepper } from "../../ui/Stepper";
import { Toggle } from "../../ui/Toggle";

export const Route = createFileRoute("/score/settings")({ component: ScoreSettingsScreen });

const pct = (v: number) => Math.round(v * 100);

function ScoreSettingsScreen() {
  const { data: s } = useScoreSettings();
  const update = useUpdateScoreSettings();
  const levels = (i: number, n: number, cur: ScoreSettings["levels"]) => {
    const next = [...cur] as ScoreSettings["levels"];
    next[i] = n;
    update.mutate({ levels: next });
  };

  return (
    <Screen tone="week" back="/score" title="Week">
      {s && (
        <>
          <SectionLabel>Weight</SectionLabel>
          {BLOCKS.map((b) => (
            <Row key={b}>
              <span className="min-w-0 flex-1 truncate text-[17px]">{BLOCK_LABEL[b]}</span>
              <div className="w-40">
                <Stepper
                  label={`${BLOCK_LABEL[b]} weight`}
                  step={0.5}
                  min={0}
                  max={3}
                  decimal
                  value={s.weights[b]}
                  onChange={(n) => n !== null && update.mutate({ weights: { [b]: n } })}
                />
              </div>
            </Row>
          ))}

          <SectionLabel>Calories over the target</SectionLabel>
          <div className="space-y-3">
            <Stepper
              label="On target up to"
              unit="% over: still on target"
              step={1}
              min={0}
              max={50}
              value={pct(s.kcalTolerance)}
              onChange={(n) => n !== null && update.mutate({ kcalTolerance: n / 100 })}
            />
            <Stepper
              label="Zero from"
              unit="% over: 0"
              step={5}
              min={1}
              max={100}
              value={pct(s.kcalZeroAt)}
              onChange={(n) => n !== null && update.mutate({ kcalZeroAt: n / 100 })}
            />
          </div>

          <SectionLabel>Protein and water</SectionLabel>
          <Stepper
            label="Zero at"
            unit="% of the target: 0"
            step={5}
            min={0}
            max={90}
            value={pct(s.floor)}
            onChange={(n) => n !== null && update.mutate({ floor: n / 100 })}
          />
          <Row>
            <span className="flex-1 text-[17px]">A day with nothing logged is 0</span>
            <Toggle
              checked={s.unloggedZero}
              onChange={(unloggedZero) => update.mutate({ unloggedZero })}
              label="A day with nothing logged is 0"
            />
          </Row>

          <SectionLabel>Levels from</SectionLabel>
          <div className="space-y-3">
            {s.levels.map((v, i) => (
              <Stepper
                // biome-ignore lint/suspicious/noArrayIndexKey: levels 2–5 in order
                key={i}
                label={`Level ${i + 2}`}
                unit={`level ${i + 2}`}
                step={50}
                min={0}
                max={1000}
                value={v}
                onChange={(n) => n !== null && levels(i, n, s.levels)}
              />
            ))}
          </div>
          {update.isError && (
            <div className="mt-2 text-[13px] text-warn">{update.error.message}</div>
          )}
        </>
      )}
    </Screen>
  );
}
